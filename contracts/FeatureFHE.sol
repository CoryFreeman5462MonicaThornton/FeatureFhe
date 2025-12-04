// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { FHE, euint32, ebool } from "@fhevm/solidity/lib/FHE.sol";
import { SepoliaConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract FeatureFHE is SepoliaConfig {
    struct EncryptedModel {
        uint256 modelId;
        euint32[] encryptedWeights;    // Encrypted model weights
        euint32 encryptedBias;         // Encrypted model bias
        uint256 timestamp;
    }
    
    struct EncryptedFeature {
        uint256 featureId;
        euint32[] encryptedValues;     // Encrypted feature values
        euint32 encryptedImportance;   // Encrypted feature importance
    }
    
    struct DecryptedFeature {
        float[] values;
        float importance;
        bool isRevealed;
    }

    uint256 public modelCount;
    mapping(uint256 => EncryptedModel) public encryptedModels;
    mapping(uint256 => EncryptedFeature[]) public modelFeatures;
    mapping(uint256 => DecryptedFeature[]) public decryptedFeatures;
    
    mapping(uint256 => uint256) private requestToFeatureId;
    
    event ModelUploaded(uint256 indexed modelId, uint256 timestamp);
    event FeatureAdded(uint256 indexed modelId, uint256 featureId);
    event ImportanceCalculated(uint256 indexed modelId);
    event FeatureDecrypted(uint256 indexed featureId);
    
    modifier onlyModelOwner(uint256 modelId) {
        _;
    }
    
    function uploadEncryptedModel(
        euint32[] memory encryptedWeights,
        euint32 encryptedBias
    ) public {
        modelCount += 1;
        uint256 newId = modelCount;
        
        encryptedModels[newId] = EncryptedModel({
            modelId: newId,
            encryptedWeights: encryptedWeights,
            encryptedBias: encryptedBias,
            timestamp: block.timestamp
        });
        
        emit ModelUploaded(newId, block.timestamp);
    }
    
    function addEncryptedFeature(
        uint256 modelId,
        euint32[] memory encryptedValues
    ) public onlyModelOwner(modelId) {
        uint256 featureId = modelFeatures[modelId].length;
        
        modelFeatures[modelId].push(EncryptedFeature({
            featureId: featureId,
            encryptedValues: encryptedValues,
            encryptedImportance: FHE.asEuint32(0)
        }));
        
        decryptedFeatures[modelId].push(DecryptedFeature({
            values: new float[](0),
            importance: 0,
            isRevealed: false
        }));
        
        emit FeatureAdded(modelId, featureId);
    }
    
    function calculateFeatureImportance(
        uint256 modelId,
        uint256 featureIndex
    ) public onlyModelOwner(modelId) {
        EncryptedModel storage model = encryptedModels[modelId];
        EncryptedFeature storage feature = modelFeatures[modelId][featureIndex];
        
        euint32 importance = FHE.asEuint32(0);
        for (uint i = 0; i < feature.encryptedValues.length; i++) {
            euint32 weightedValue = FHE.mul(
                feature.encryptedValues[i],
                model.encryptedWeights[i]
            );
            importance = FHE.add(importance, weightedValue);
        }
        
        feature.encryptedImportance = FHE.add(importance, model.encryptedBias);
        
        emit ImportanceCalculated(modelId);
    }
    
    function requestFeatureDecryption(
        uint256 modelId,
        uint256 featureId
    ) public onlyModelOwner(modelId) {
        EncryptedFeature storage feature = modelFeatures[modelId][featureId];
        require(!decryptedFeatures[modelId][featureId].isRevealed, "Already decrypted");
        
        bytes32[] memory ciphertexts = new bytes32[](feature.encryptedValues.length + 1);
        for (uint i = 0; i < feature.encryptedValues.length; i++) {
            ciphertexts[i] = FHE.toBytes32(feature.encryptedValues[i]);
        }
        ciphertexts[feature.encryptedValues.length] = FHE.toBytes32(feature.encryptedImportance);
        
        uint256 reqId = FHE.requestDecryption(ciphertexts, this.decryptFeature.selector);
        requestToFeatureId[reqId] = featureId;
    }
    
    function decryptFeature(
        uint256 requestId,
        bytes memory cleartexts,
        bytes memory proof
    ) public {
        uint256 featureId = requestToFeatureId[requestId];
        require(featureId != 0, "Invalid request");
        
        uint256 modelId = findModelForFeature(featureId);
        DecryptedFeature storage dFeature = decryptedFeatures[modelId][featureId];
        require(!dFeature.isRevealed, "Already decrypted");
        
        FHE.checkSignatures(requestId, cleartexts, proof);
        
        float[] memory results = abi.decode(cleartexts, (float[]));
        
        dFeature.values = new float[](results.length - 1);
        for (uint i = 0; i < results.length - 1; i++) {
            dFeature.values[i] = results[i];
        }
        dFeature.importance = results[results.length - 1];
        dFeature.isRevealed = true;
        
        emit FeatureDecrypted(featureId);
    }
    
    function compareFeatureImportance(
        uint256 modelId,
        uint256 featureId1,
        uint256 featureId2
    ) public view returns (ebool) {
        EncryptedFeature storage f1 = modelFeatures[modelId][featureId1];
        EncryptedFeature storage f2 = modelFeatures[modelId][featureId2];
        
        return FHE.gt(f1.encryptedImportance, f2.encryptedImportance);
    }
    
    function findModelForFeature(uint256 featureId) private view returns (uint256) {
        for (uint i = 1; i <= modelCount; i++) {
            if (featureId < modelFeatures[i].length) {
                return i;
            }
        }
        revert("Feature not found");
    }
    
    function getTopFeatures(
        uint256 modelId,
        uint256 topN
    ) public view returns (uint256[] memory) {
        uint256[] memory topFeatures = new uint256[](topN);
        // In real implementation, would use FHE to compare encrypted importances
        return topFeatures;
    }
    
    function normalizeFeatureImportance(
        uint256 modelId
    ) public {
        // In real implementation, would calculate normalized importance scores
        // using FHE operations on encrypted importance values
    }
}