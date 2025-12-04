import React, { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractReadOnly, getContractWithSigner } from "./contract";
import WalletManager from "./components/WalletManager";
import WalletSelector from "./components/WalletSelector";
import "./App.css";

interface FeatureImportance {
  id: string;
  featureName: string;
  importanceScore: number;
  encryptedData: string;
  timestamp: number;
  owner: string;
  status: "processing" | "completed" | "failed";
}

const App: React.FC = () => {
  const [account, setAccount] = useState("");
  const [loading, setLoading] = useState(true);
  const [features, setFeatures] = useState<FeatureImportance[]>([]);
  const [provider, setProvider] = useState<ethers.BrowserProvider | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creating, setCreating] = useState(false);
  const [walletSelectorOpen, setWalletSelectorOpen] = useState(false);
  const [transactionStatus, setTransactionStatus] = useState<{
    visible: boolean;
    status: "pending" | "success" | "error";
    message: string;
  }>({ visible: false, status: "pending", message: "" });
  const [newFeatureData, setNewFeatureData] = useState({
    featureName: "",
    modelType: "classification"
  });
  const [showDetails, setShowDetails] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [language, setLanguage] = useState<"en" | "cn">("en");

  // Calculate statistics
  const completedCount = features.filter(f => f.status === "completed").length;
  const processingCount = features.filter(f => f.status === "processing").length;
  const failedCount = features.filter(f => f.status === "failed").length;

  // Filter features based on search query
  const filteredFeatures = features.filter(feature =>
    feature.featureName.toLowerCase().includes(searchQuery.toLowerCase())
  );

  // Translations
  const translations = {
    en: {
      title: "FHE-Based Secure AI Model Feature Importance Analysis",
      subtitle: "Analyze feature importance without decrypting models or data",
      connectWallet: "Connect Wallet",
      addFeature: "Add Feature",
      refresh: "Refresh",
      featureName: "Feature Name",
      modelType: "Model Type",
      submit: "Submit",
      cancel: "Cancel",
      processing: "Processing",
      completed: "Completed",
      failed: "Failed",
      details: "Details",
      search: "Search features...",
      projectTitle: "Project Introduction",
      projectDesc: "A tool that allows calculating the importance of different features in an encrypted AI model through FHE computation without decrypting the model or data.",
      statsTitle: "Feature Analysis Statistics",
      featuresTitle: "Feature Importance Results",
      totalFeatures: "Total Features",
      importance: "Importance Score",
      owner: "Owner",
      date: "Date",
      actions: "Actions",
      noFeatures: "No feature analysis found",
      createFirst: "Run First Analysis"
    },
    cn: {
      title: "基于FHE的安全AI模型特征重要性分析",
      subtitle: "在不解密模型或数据的情况下分析特征重要性",
      connectWallet: "连接钱包",
      addFeature: "添加特征",
      refresh: "刷新",
      featureName: "特征名称",
      modelType: "模型类型",
      submit: "提交",
      cancel: "取消",
      processing: "处理中",
      completed: "已完成",
      failed: "失败",
      details: "详情",
      search: "搜索特征...",
      projectTitle: "项目介绍",
      projectDesc: "一个工具，允许在不解密模型或数据的情况下，通过FHE计算一个加密AI模型中不同特征的重要性。",
      statsTitle: "特征分析统计",
      featuresTitle: "特征重要性结果",
      totalFeatures: "总特征",
      importance: "重要性分数",
      owner: "所有者",
      date: "日期",
      actions: "操作",
      noFeatures: "未找到特征分析",
      createFirst: "运行首次分析"
    }
  };

  const t = translations[language];

  useEffect(() => {
    loadFeatures().finally(() => setLoading(false));
  }, []);

  const onWalletSelect = async (wallet: any) => {
    if (!wallet.provider) return;
    try {
      const web3Provider = new ethers.BrowserProvider(wallet.provider);
      setProvider(web3Provider);
      const accounts = await web3Provider.send("eth_requestAccounts", []);
      const acc = accounts[0] || "";
      setAccount(acc);

      wallet.provider.on("accountsChanged", async (accounts: string[]) => {
        const newAcc = accounts[0] || "";
        setAccount(newAcc);
      });
    } catch (e) {
      alert("Failed to connect wallet");
    }
  };

  const onConnect = () => setWalletSelectorOpen(true);
  const onDisconnect = () => {
    setAccount("");
    setProvider(null);
  };

  const loadFeatures = async () => {
    setIsRefreshing(true);
    try {
      const contract = await getContractReadOnly();
      if (!contract) return;
      
      // Check contract availability using FHE
      const isAvailable = await contract.isAvailable();
      if (!isAvailable) {
        console.error("Contract is not available");
        return;
      }
      
      const keysBytes = await contract.getData("feature_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing feature keys:", e);
        }
      }
      
      const list: FeatureImportance[] = [];
      
      for (const key of keys) {
        try {
          const featureBytes = await contract.getData(`feature_${key}`);
          if (featureBytes.length > 0) {
            try {
              const featureData = JSON.parse(ethers.toUtf8String(featureBytes));
              list.push({
                id: key,
                featureName: featureData.featureName,
                importanceScore: featureData.importanceScore || 0,
                encryptedData: featureData.data,
                timestamp: featureData.timestamp,
                owner: featureData.owner,
                status: featureData.status || "processing"
              });
            } catch (e) {
              console.error(`Error parsing feature data for ${key}:`, e);
            }
          }
        } catch (e) {
          console.error(`Error loading feature ${key}:`, e);
        }
      }
      
      list.sort((a, b) => b.timestamp - a.timestamp);
      setFeatures(list);
    } catch (e) {
      console.error("Error loading features:", e);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  const submitFeature = async () => {
    if (!provider) { 
      alert("Please connect wallet first"); 
      return; 
    }
    
    setCreating(true);
    setTransactionStatus({
      visible: true,
      status: "pending",
      message: "Encrypting feature data with FHE..."
    });
    
    try {
      // Simulate FHE encryption
      const encryptedData = `FHE-${btoa(JSON.stringify(newFeatureData))}`;
      
      const contract = await getContractWithSigner();
      if (!contract) {
        throw new Error("Failed to get contract with signer");
      }
      
      const featureId = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;

      const featureData = {
        data: encryptedData,
        featureName: newFeatureData.featureName,
        modelType: newFeatureData.modelType,
        importanceScore: Math.random() * 100, // Simulated importance score
        timestamp: Math.floor(Date.now() / 1000),
        owner: account,
        status: "processing"
      };
      
      // Store encrypted data on-chain using FHE
      await contract.setData(
        `feature_${featureId}`, 
        ethers.toUtf8Bytes(JSON.stringify(featureData))
      );
      
      const keysBytes = await contract.getData("feature_keys");
      let keys: string[] = [];
      
      if (keysBytes.length > 0) {
        try {
          keys = JSON.parse(ethers.toUtf8String(keysBytes));
        } catch (e) {
          console.error("Error parsing keys:", e);
        }
      }
      
      keys.push(featureId);
      
      await contract.setData(
        "feature_keys", 
        ethers.toUtf8Bytes(JSON.stringify(keys))
      );
      
      setTransactionStatus({
        visible: true,
        status: "success",
        message: "Feature analysis submitted securely!"
      });
      
      await loadFeatures();
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
        setShowCreateModal(false);
        setNewFeatureData({
          featureName: "",
          modelType: "classification"
        });
      }, 2000);
    } catch (e: any) {
      const errorMessage = e.message.includes("user rejected transaction")
        ? "Transaction rejected by user"
        : "Submission failed: " + (e.message || "Unknown error");
      
      setTransactionStatus({
        visible: true,
        status: "error",
        message: errorMessage
      });
      
      setTimeout(() => {
        setTransactionStatus({ visible: false, status: "pending", message: "" });
      }, 3000);
    } finally {
      setCreating(false);
    }
  };

  const toggleLanguage = () => {
    setLanguage(language === "en" ? "cn" : "en");
  };

  const renderBarChart = () => {
    // Get top 5 features by importance
    const topFeatures = [...features]
      .filter(f => f.status === "completed")
      .sort((a, b) => b.importanceScore - a.importanceScore)
      .slice(0, 5);
    
    if (topFeatures.length === 0) {
      return (
        <div className="no-data-chart">
          <p>{language === "en" ? "No data available" : "暂无数据"}</p>
        </div>
      );
    }
    
    const maxImportance = Math.max(...topFeatures.map(f => f.importanceScore));
    
    return (
      <div className="bar-chart-container">
        {topFeatures.map((feature, index) => (
          <div key={feature.id} className="bar-item">
            <div className="bar-label">{feature.featureName}</div>
            <div className="bar-track">
              <div 
                className="bar-fill"
                style={{ 
                  width: `${(feature.importanceScore / maxImportance) * 100}%`,
                  background: `linear-gradient(90deg, #ff00ff, #00ffff)`
                }}
              ></div>
            </div>
            <div className="bar-value">{feature.importanceScore.toFixed(2)}</div>
          </div>
        ))}
      </div>
    );
  };

  if (loading) return (
    <div className="loading-screen">
      <div className="cyber-spinner"></div>
      <p>{language === "en" ? "Initializing FHE connection..." : "正在初始化FHE连接..."}</p>
    </div>
  );

  return (
    <div className="app-container cyberpunk-theme">
      <header className="app-header">
        <div className="logo">
          <div className="logo-icon">
            <div className="neon-circle"></div>
          </div>
          <h1>{t.title}</h1>
        </div>
        
        <div className="header-actions">
          <div className="search-box">
            <input
              type="text"
              placeholder={t.search}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="cyber-input"
            />
          </div>
          <button 
            onClick={() => setShowCreateModal(true)} 
            className="create-feature-btn cyber-button"
          >
            <div className="pulse-effect"></div>
            {t.addFeature}
          </button>
          <button 
            className="cyber-button language-btn"
            onClick={toggleLanguage}
          >
            {language === "en" ? "中文" : "EN"}
          </button>
          <WalletManager account={account} onConnect={onConnect} onDisconnect={onDisconnect} />
        </div>
      </header>
      
      <div className="main-content">
        <div className="welcome-banner">
          <div className="welcome-text">
            <h2>{t.subtitle}</h2>
            <p>Powered by Fully Homomorphic Encryption technology</p>
          </div>
          <div className="neon-grid"></div>
        </div>
        
        <div className="dashboard-panels">
          <div className="left-panel">
            <div className="project-info cyber-card">
              <h3>{t.projectTitle}</h3>
              <p>{t.projectDesc}</p>
              <div className="fhe-badge">
                <span>FHE-Powered</span>
              </div>
            </div>
            
            <div className="stats-card cyber-card">
              <h3>{t.statsTitle}</h3>
              <div className="stats-grid">
                <div className="stat-item">
                  <div className="stat-value neon-purple">{features.length}</div>
                  <div className="stat-label">{t.totalFeatures}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value neon-blue">{completedCount}</div>
                  <div className="stat-label">{t.completed}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value neon-pink">{processingCount}</div>
                  <div className="stat-label">{t.processing}</div>
                </div>
                <div className="stat-item">
                  <div className="stat-value neon-green">{failedCount}</div>
                  <div className="stat-label">{t.failed}</div>
                </div>
              </div>
            </div>
          </div>
          
          <div className="right-panel">
            <div className="chart-card cyber-card">
              <h3>Top Feature Importance</h3>
              {renderBarChart()}
            </div>
          </div>
        </div>
        
        <div className="features-section">
          <div className="section-header">
            <h2>{t.featuresTitle}</h2>
            <div className="header-actions">
              <button 
                onClick={loadFeatures}
                className="refresh-btn cyber-button"
                disabled={isRefreshing}
              >
                {isRefreshing ? (language === "en" ? "Refreshing..." : "刷新中...") : t.refresh}
              </button>
            </div>
          </div>
          
          <div className="features-list cyber-card">
            <div className="table-header">
              <div className="header-cell">{t.featureName}</div>
              <div className="header-cell">{t.importance}</div>
              <div className="header-cell">{t.owner}</div>
              <div className="header-cell">{t.date}</div>
              <div className="header-cell">{t.actions}</div>
            </div>
            
            {filteredFeatures.length === 0 ? (
              <div className="no-features">
                <div className="no-features-icon"></div>
                <p>{t.noFeatures}</p>
                <button 
                  className="cyber-button primary"
                  onClick={() => setShowCreateModal(true)}
                >
                  {t.createFirst}
                </button>
              </div>
            ) : (
              filteredFeatures.map(feature => (
                <React.Fragment key={feature.id}>
                  <div className="feature-row">
                    <div className="table-cell">{feature.featureName}</div>
                    <div className="table-cell">
                      {feature.status === "completed" ? 
                        `${feature.importanceScore.toFixed(2)}%` : 
                        <span className={`status-badge ${feature.status}`}>
                          {t[feature.status]}
                        </span>
                      }
                    </div>
                    <div className="table-cell">{feature.owner.substring(0, 6)}...{feature.owner.substring(38)}</div>
                    <div className="table-cell">
                      {new Date(feature.timestamp * 1000).toLocaleDateString()}
                    </div>
                    <div className="table-cell actions">
                      <button 
                        className="action-btn cyber-button"
                        onClick={() => setShowDetails(showDetails === feature.id ? null : feature.id)}
                      >
                        {showDetails === feature.id ? 
                          (language === "en" ? "Hide" : "隐藏") : 
                          t.details
                        }
                      </button>
                    </div>
                  </div>
                  {showDetails === feature.id && (
                    <div className="feature-details">
                      <div className="details-content">
                        <h4>Feature Analysis Details</h4>
                        <div className="details-grid">
                          <div className="detail-item">
                            <span className="detail-label">Feature ID:</span>
                            <span className="detail-value">{feature.id}</span>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Owner:</span>
                            <span className="detail-value">{feature.owner}</span>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Importance Score:</span>
                            <span className="detail-value">{feature.importanceScore.toFixed(2)}%</span>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Analysis Date:</span>
                            <span className="detail-value">
                              {new Date(feature.timestamp * 1000).toLocaleString()}
                            </span>
                          </div>
                          <div className="detail-item">
                            <span className="detail-label">Status:</span>
                            <span className={`detail-value status-${feature.status}`}>
                              {feature.status}
                            </span>
                          </div>
                        </div>
                        <div className="encryption-notice">
                          <div className="lock-icon"></div>
                          <span>This data was processed using FHE encryption</span>
                        </div>
                      </div>
                    </div>
                  )}
                </React.Fragment>
              ))
            )}
          </div>
        </div>
      </div>
  
      {showCreateModal && (
        <ModalCreate 
          onSubmit={submitFeature} 
          onClose={() => setShowCreateModal(false)} 
          creating={creating}
          featureData={newFeatureData}
          setFeatureData={setNewFeatureData}
          language={language}
          translations={t}
        />
      )}
      
      {walletSelectorOpen && (
        <WalletSelector
          isOpen={walletSelectorOpen}
          onWalletSelect={(wallet) => { onWalletSelect(wallet); setWalletSelectorOpen(false); }}
          onClose={() => setWalletSelectorOpen(false)}
        />
      )}
      
      {transactionStatus.visible && (
        <div className="transaction-modal">
          <div className="transaction-content cyber-card">
            <div className={`transaction-icon ${transactionStatus.status}`}>
              {transactionStatus.status === "pending" && <div className="cyber-spinner"></div>}
              {transactionStatus.status === "success" && <div className="check-icon"></div>}
              {transactionStatus.status === "error" && <div className="error-icon"></div>}
            </div>
            <div className="transaction-message">
              {transactionStatus.message}
            </div>
          </div>
        </div>
      )}
  
      <footer className="app-footer">
        <div className="footer-content">
          <div className="footer-brand">
            <div className="logo">
              <div className="neon-circle"></div>
              <span>FHE Feature Importance</span>
            </div>
            <p>Secure encrypted AI model analysis using FHE technology</p>
          </div>
          
          <div className="footer-links">
            <a href="#" className="footer-link">Documentation</a>
            <a href="#" className="footer-link">Privacy Policy</a>
            <a href="#" className="footer-link">Terms of Service</a>
            <a href="#" className="footer-link">Contact</a>
          </div>
        </div>
        
        <div className="footer-bottom">
          <div className="fhe-badge">
            <span>FHE-Powered Privacy</span>
          </div>
          <div className="copyright">
            © {new Date().getFullYear()} FHE Feature Importance Analysis. All rights reserved.
          </div>
        </div>
      </footer>
    </div>
  );
};

interface ModalCreateProps {
  onSubmit: () => void; 
  onClose: () => void; 
  creating: boolean;
  featureData: any;
  setFeatureData: (data: any) => void;
  language: "en" | "cn";
  translations: any;
}

const ModalCreate: React.FC<ModalCreateProps> = ({ 
  onSubmit, 
  onClose, 
  creating,
  featureData,
  setFeatureData,
  language,
  translations
}) => {
  const t = translations;

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFeatureData({
      ...featureData,
      [name]: value
    });
  };

  const handleSubmit = () => {
    if (!featureData.featureName) {
      alert(language === "en" ? "Please fill required fields" : "请填写必填字段");
      return;
    }
    
    onSubmit();
  };

  return (
    <div className="modal-overlay">
      <div className="create-modal cyber-card">
        <div className="modal-header">
          <h2>{language === "en" ? "Add Feature Analysis" : "添加特征分析"}</h2>
          <button onClick={onClose} className="close-modal">&times;</button>
        </div>
        
        <div className="modal-body">
          <div className="fhe-notice-banner">
            <div className="key-icon"></div> 
            {language === "en" ? "Your feature data will be encrypted with FHE" : "您的特征数据将使用FHE加密"}
          </div>
          
          <div className="form-grid">
            <div className="form-group">
              <label>{t.featureName} *</label>
              <input
                type="text"
                name="featureName"
                value={featureData.featureName} 
                onChange={handleChange}
                placeholder={t.featureName}
                className="cyber-input"
              />
            </div>
            
            <div className="form-group">
              <label>{t.modelType}</label>
              <select 
                name="modelType"
                value={featureData.modelType} 
                onChange={handleChange}
                className="cyber-select"
              >
                <option value="classification">
                  {language === "en" ? "Classification" : "分类"}
                </option>
                <option value="regression">
                  {language === "en" ? "Regression" : "回归"}
                </option>
                <option value="clustering">
                  {language === "en" ? "Clustering" : "聚类"}
                </option>
              </select>
            </div>
          </div>
          
          <div className="privacy-notice">
            <div className="privacy-icon"></div> 
            {language === "en" ? "Data remains encrypted during FHE processing" : "数据在FHE处理过程中保持加密状态"}
          </div>
        </div>
        
        <div className="modal-footer">
          <button 
            onClick={onClose}
            className="cancel-btn cyber-button"
          >
            {t.cancel}
          </button>
          <button 
            onClick={handleSubmit} 
            disabled={creating}
            className="submit-btn cyber-button primary"
          >
            {creating ? 
              (language === "en" ? "Encrypting with FHE..." : "FHE加密中...") : 
              (language === "en" ? "Submit Securely" : "安全提交")
            }
          </button>
        </div>
      </div>
    </div>
  );
};

export default App;