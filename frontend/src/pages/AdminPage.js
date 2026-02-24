import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminAPI } from '../services/api';
import CriteriaManager from '../components/admin/CriteriaManager';
import ContestantManager from '../components/admin/ContestantManager';
import JudgeManager from '../components/admin/JudgeManager';
import RoundManager from '../components/admin/RoundManager';
import CutManager from '../components/admin/CutManager';
import Reports from '../components/admin/Reports';
import AuditTrail from '../components/admin/AuditTrail';
import ChiefAdjudicator from '../components/admin/ChiefAdjudicator';
import BrandingManager from '../components/admin/BrandingManager';
import './AdminPage.css';

function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [activeSection, setActiveSection] = useState('contestants');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeBranding, setActiveBranding] = useState(null);
  const navigate = useNavigate();

  const applyBranding = (branding) => {
    if (!branding) return;
    const root = document.documentElement;

    // Apply Theme
    if (branding.theme) {
      document.body.setAttribute('data-theme', branding.theme);
    } else {
      document.body.setAttribute('data-theme', 'dark'); // Default
    }

    // Apply Font
    if (branding.font_family) {
      root.style.setProperty('--font-family', branding.font_family);
      document.body.style.fontFamily = branding.font_family;
    }
  };

  const refreshBranding = () => {
    adminAPI.getActiveBranding()
      .then(res => {
        setActiveBranding(res.data);
        applyBranding(res.data);
      })
      .catch(err => console.error('Error fetching branding:', err));
  };

  useEffect(() => {
    // Fetch active branding
    refreshBranding();

    // Listen for branding updates from other tabs
    let bc;
    if (window.BroadcastChannel) {
      bc = new BroadcastChannel('branding_updates');
      bc.onmessage = (event) => {
        if (event.data === 'refresh') refreshBranding();
      };
    }

    const savedKey = localStorage.getItem('adminKey');
    if (savedKey) {
      setAdminKey(savedKey);
      // Verify the saved key is still valid
      adminAPI.verifyAdminKey(savedKey)
        .then(() => {
          setAuthenticated(true);
        })
        .catch(() => {
          // Key is invalid, remove it
          localStorage.removeItem('adminKey');
          setAdminKey('');
        });
    }

    return () => {
      if (bc) bc.close();
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      // Verify the admin key with the backend
      await adminAPI.verifyAdminKey(adminKey);
      localStorage.setItem('adminKey', adminKey);
      setAuthenticated(true);

      // Refresh branding on login
      adminAPI.getActiveBranding()
        .then(res => setActiveBranding(res.data))
        .catch(err => console.error(err));
    } catch (err) {
      // Display user-friendly error message
      if (err.response && err.response.status === 401) {
        setError('Invalid admin key. Please check and try again.');
      } else if (err.response && err.response.status === 400) {
        setError('Admin key is required.');
      } else {
        setError('Unable to connect to server. Please try again later.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem('adminKey');
    setAuthenticated(false);
    setAdminKey('');
  };

  const menuItems = [
    { id: 'contestants', label: 'Contestants', icon: '👥' },
    { id: 'rounds', label: 'Rounds', icon: '🔄' },
    { id: 'cuts', label: 'Cuts / Top N', icon: '✂️' },
    { id: 'criteria', label: 'Criteria', icon: '📝' },
    { id: 'judges', label: 'Judges', icon: '⚖️' },
    { id: 'monitor', label: 'Monitor', icon: '📡' },
    { id: 'branding', label: 'Branding', icon: '🎨' },
    { id: 'reports', label: 'Reports', icon: '📊' },
    { id: 'audit', label: 'Audit Trail', icon: '🛡️' },
  ];

  if (!authenticated) {
    return (
      <div className="admin-login-page"> {/* Renamed class to avoid conflict if any */}
        <div className="login-container">
          <div className="brand-logo">🏆</div>
          <h2>Tabulate.io</h2>
          <p>Competition Manager</p>

          <form onSubmit={handleLogin} className="login-form">
            <div className="input-group">
              <input
                type="password"
                value={adminKey}
                onChange={(e) => setAdminKey(e.target.value)}
                placeholder="Enter Admin Access Key"
                required
              />
            </div>
            {error && <div className="error-message">{error}</div>}
            <button type="submit" className="btn-login" disabled={loading}>
              {loading ? 'Verifying...' : 'Access Dashboard'}
            </button>
          </form>

          <div className="login-footer">
            <span onClick={() => navigate('/judge')}>Go to Judge Portal →</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-page">
      {/* Sidebar Navigation */}
      <aside className="admin-sidebar">
        <div className="sidebar-header" onClick={() => setActiveSection('branding')} style={{ cursor: 'pointer' }}>
          <div className="logo-icon">
            {activeBranding?.event_logo ? (
              <img src={activeBranding.event_logo} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : '🏆'}
          </div>
          <div className="brand-info">
            <h1>{activeBranding?.event_name || 'Tabulate.io'}</h1>
            <span>{activeBranding?.is_active ? 'System Branding Active' : 'Competition Manager'}</span>
          </div>
        </div>

        <nav className="nav-links">
          {menuItems.map((item) => (
            <button
              key={item.id}
              className={`nav-link ${activeSection === item.id ? 'active' : ''}`}
              onClick={() => setActiveSection(item.id)}
            >
              <span className="nav-link-icon">{item.icon}</span>
              <span className="nav-link-text">{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-profile">
            <div className="avatar">A</div>
            <div className="user-info">
              <h4>Administrator</h4>
              <p>System Control</p>
            </div>
          </div>
          <button onClick={handleLogout} className="btn-logout">
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className="admin-main">
        <header className="content-header">
          <div className="content-title">
            <div className="header-breadcrumbs">Competition Setup &gt; {activeSection.charAt(0).toUpperCase() + activeSection.slice(1)}</div>
            <h2>{menuItems.find(i => i.id === activeSection)?.label}</h2>
          </div>
          <div className="header-actions">
            <div className="status-badge auto-save-badge">
              <span className="pulse-dot">●</span>
              <span>Changes auto-save locally</span>
            </div>
          </div>
        </header>

        <div className="admin-content-card">
          {/* Inject Dynamic Content */}
          {activeSection === 'contestants' && <ContestantManager />}
          {activeSection === 'judges' && <JudgeManager />}
          {activeSection === 'rounds' && <RoundManager />}
          {activeSection === 'cuts' && <CutManager />}
          {activeSection === 'criteria' && <CriteriaManager />}
          {activeSection === 'monitor' && <ChiefAdjudicator />}
          {activeSection === 'branding' && <BrandingManager onBrandingUpdate={() => {
            refreshBranding();
            // Broadcast to other tabs
            if (window.BroadcastChannel) {
              const bc = new BroadcastChannel('branding_updates');
              bc.postMessage('refresh');
              bc.close();
            }
          }} />}
          {activeSection === 'reports' && <Reports />}
          {activeSection === 'audit' && <AuditTrail />}
        </div>
      </main>
    </div>
  );
}

export default AdminPage;
