import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminAPI, adminAuth } from '../services/api';
import CriteriaManager from '../components/admin/CriteriaManager';
import ContestantManager from '../components/admin/ContestantManager';
import JudgeManager from '../components/admin/JudgeManager';
import RoundManager from '../components/admin/RoundManager';
import CutManager from '../components/admin/CutManager';
import Reports from '../components/admin/Reports';
import AuditTrail from '../components/admin/AuditTrail';
import ChiefAdjudicator from '../components/admin/ChiefAdjudicator';
import BrandingManager from '../components/admin/BrandingManager';
import AnalyticsDashboard from '../components/admin/AnalyticsDashboard';
import './AdminPage.css';

function AdminPage() {
  const [authenticated, setAuthenticated] = useState(false);
  const [adminKey, setAdminKey] = useState('');
  const [activeSection, setActiveSection] = useState('contestants');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeBranding, setActiveBranding] = useState(null);
  const [localTheme, setLocalTheme] = useState('dark');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [confirmModal, setConfirmModal] = useState(null);
  const navigate = useNavigate();

  const showToast = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const showConfirm = (title, message, onConfirm) => {
    setConfirmModal({ title, message, onConfirm });
  };

  useEffect(() => {
    const originalAlert = window.alert;
    window.alert = (msg) => {
      if (!msg) return;
      const lower = msg.toLowerCase();
      let type = 'info';
      if (lower.includes('failed') || lower.includes('error') || lower.includes('invalid')) {
        type = 'error';
      } else if (lower.includes('success') || lower.includes('copied')) {
        type = 'success';
      } else if (lower.includes('warning') || lower.includes('caution')) {
        type = 'warning';
      }
      showToast(msg, type);
    };

    return () => {
      window.alert = originalAlert;
    };
  }, []);

  const applyBranding = (branding) => {
    if (!branding) return;
    const root = document.documentElement;

    // Apply Theme (favor localTheme override, fallback to branding config)
    const savedTheme = localStorage.getItem('adminTheme');
    const finalTheme = savedTheme || branding.theme || 'dark';
    setLocalTheme(finalTheme);
    document.body.setAttribute('data-theme', finalTheme);

    // Apply Font
    if (branding.font_family) {
      root.style.setProperty('--font-family', branding.font_family);
      document.body.style.fontFamily = branding.font_family;
    }
  };

  const toggleTheme = () => {
    const newTheme = localTheme === 'light' ? 'dark' : 'light';
    setLocalTheme(newTheme);
    localStorage.setItem('adminTheme', newTheme);
    document.body.setAttribute('data-theme', newTheme);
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
    // Initial theme set from localStorage
    const savedTheme = localStorage.getItem('adminTheme') || 'dark';
    setLocalTheme(savedTheme);
    document.body.setAttribute('data-theme', savedTheme);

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

    if (adminAuth.isAuthenticated()) {
      setAuthenticated(true);
    }

    const handleSessionExpired = () => {
      setAuthenticated(false);
      setAdminKey('');
      showToast('Session expired. Please log in again.', 'warning');
    };
    window.addEventListener('session-expired', handleSessionExpired);

    return () => {
      if (bc) bc.close();
      window.removeEventListener('session-expired', handleSessionExpired);
    };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      await adminAuth.login(adminKey);
      setAuthenticated(true);
      adminAPI.getActiveBranding()
        .then(res => setActiveBranding(res.data))
        .catch(() => {});
    } catch (err) {
      if (err.response?.status === 401) {
        setError('Invalid admin key. Please check and try again.');
      } else if (err.response?.status === 400) {
        setError('Admin key is required.');
      } else {
        setError('Unable to connect to server. Please try again later.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    adminAuth.logout();
    setAuthenticated(false);
    setAdminKey('');
  };

  const menuItems = [
    { id: 'monitor', label: 'Dashboard Monitor', icon: '📡' },
    { id: 'analytics', label: 'Analytics', icon: '📈' },
    { id: 'reports', label: 'Reporting', icon: '📊' },
    { id: 'branding', label: 'Branding Manager', icon: '🎨' },
    { id: 'contestants', label: 'Contestants', icon: '👥' },
    { id: 'rounds', label: 'Rounds Setup', icon: '🔄' },
    { id: 'cuts', label: 'Cuts / Top N', icon: '✂️' },
    { id: 'criteria', label: 'Criteria Config', icon: '📝' },
    { id: 'judges', label: 'Judges Manager', icon: '⚖️' },
    { id: 'audit', label: 'Audit Trail', icon: '🛡️' },
  ];

  const menuGroups = [
    {
      title: 'Menu',
      items: [
        { id: 'monitor', label: 'Dashboard Monitor', icon: '📡' },
        { id: 'analytics', label: 'Analytics', icon: '📈' },
        { id: 'reports', label: 'Reporting', icon: '📊' },
        { id: 'branding', label: 'Branding Manager', icon: '🎨' },
      ]
    },
    {
      title: 'Management',
      items: [
        { id: 'contestants', label: 'Contestants', icon: '👥' },
        { id: 'rounds', label: 'Rounds Setup', icon: '🔄' },
        { id: 'cuts', label: 'Cuts / Top N', icon: '✂️' },
        { id: 'criteria', label: 'Criteria Config', icon: '📝' },
        { id: 'judges', label: 'Judges Manager', icon: '⚖️' },
      ]
    },
    {
      title: 'Security Logs',
      items: [
        { id: 'audit', label: 'Audit Trail', icon: '🛡️' }
      ]
    }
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
      {/* MOBILE OVERLAY */}
      <div
        className="mobile-overlay-shade"
        style={{ display: isSidebarOpen ? 'block' : 'none' }}
        onClick={() => setIsSidebarOpen(false)}
      />

      {/* Sidebar Navigation */}
      <aside className={`admin-sidebar ${isSidebarOpen ? 'show' : ''}`}>
        <button className="mobile-close-sidebar" onClick={() => setIsSidebarOpen(false)}>
          ✕
        </button>
        <div className="sidebar-header" onClick={() => { setActiveSection('branding'); setIsSidebarOpen(false); }} style={{ cursor: 'pointer' }}>
          <div className="logo-icon" style={activeBranding?.event_logo ? { background: 'transparent', boxShadow: 'none' } : {}}>
            {activeBranding?.event_logo ? (
              <img src={activeBranding.event_logo} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '12px' }} />
            ) : '🏆'}
          </div>
          <div className="brand-info">
            <h1>{activeBranding?.event_name || 'Tabulate.io'}</h1>
          </div>
        </div>

        <nav className="nav-links">
          {menuGroups.map((group) => (
            <div key={group.title} className="sidebar-menu-group">
              <span className="sidebar-group-title">{group.title}</span>
              <div className="sidebar-group-items">
                {group.items.map((item) => (
                  <button
                    key={item.id}
                    className={`nav-link ${activeSection === item.id ? 'active' : ''}`}
                    onClick={() => {
                      setActiveSection(item.id);
                      setIsSidebarOpen(false);
                    }}
                  >
                    <span className="nav-link-icon">{item.icon}</span>
                    <span className="nav-link-text">{item.label}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </nav>
      </aside>
 
      {/* Main Content Area */}
      <main className="admin-main">
        <header className="content-header">
          <button className="mobile-hamburger" onClick={() => setIsSidebarOpen(true)}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="3" y1="12" x2="21" y2="12"></line>
              <line x1="3" y1="6" x2="21" y2="6"></line>
              <line x1="3" y1="18" x2="21" y2="18"></line>
            </svg>
            <span>Nav</span>
          </button>
 
          <div className="content-title">
            <div className="header-breadcrumbs">Competition Setup &gt; {activeSection.charAt(0).toUpperCase() + activeSection.slice(1)}</div>
            <h2>{menuItems.find(i => i.id === activeSection)?.label}</h2>
          </div>
          <div className="header-actions">
            <div className="theme-toggle-container">
              <label className="neumorphic-switch">
                <input type="checkbox" checked={localTheme === 'dark'} onChange={toggleTheme} />
                <span className="neumorphic-slider">
                  <span className="mode-text left">DARK<br />MODE</span>
                  <span className="mode-text right">LIGHT<br />MODE</span>
                  <span className="knob">
                    <span className="knob-icon"></span>
                  </span>
                </span>
              </label>
            </div>

            <div className="admin-profile-card">
              <div className="avatar">A</div>
              <div className="user-details">
                <span className="user-name">Administrator</span>
                <span className="user-email">admin@tabulate.io</span>
              </div>
              <span className="chevron-down">▼</span>
              <div className="profile-dropdown">
                <button onClick={handleLogout} className="btn-logout-dropdown">
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </header>

        <div className="admin-content-card">
          {/* Inject Dynamic Content */}
          {activeSection === 'contestants' && <ContestantManager showConfirm={showConfirm} categoryMode={activeBranding?.category_mode || 'both'} activeBranding={activeBranding} />}
          {activeSection === 'judges' && <JudgeManager showConfirm={showConfirm} />}
          {activeSection === 'rounds' && <RoundManager showConfirm={showConfirm} />}
          {activeSection === 'cuts' && <CutManager showConfirm={showConfirm} categoryMode={activeBranding?.category_mode || 'both'} activeBranding={activeBranding} />}
          {activeSection === 'criteria' && <CriteriaManager showConfirm={showConfirm} />}
          {activeSection === 'monitor' && <ChiefAdjudicator showConfirm={showConfirm} categoryMode={activeBranding?.category_mode || 'both'} activeBranding={activeBranding} />}
          {activeSection === 'analytics' && <AnalyticsDashboard />}
          {activeSection === 'branding' && <BrandingManager showConfirm={showConfirm} onBrandingUpdate={() => {
            refreshBranding();
            // Broadcast to other tabs
            if (window.BroadcastChannel) {
              const bc = new BroadcastChannel('branding_updates');
              bc.postMessage('refresh');
              bc.close();
            }
          }} />}
          {activeSection === 'reports' && <Reports showConfirm={showConfirm} categoryMode={activeBranding?.category_mode || 'both'} activeBranding={activeBranding} />}
          {activeSection === 'audit' && <AuditTrail showConfirm={showConfirm} />}
        </div>
      </main>

      {/* ───── CUSTOM CONFIRMATION MODAL ───── */}
      {confirmModal && (
        <div className="modal-overlay" style={{ zIndex: 3000 }}>
          <div className="modal-content glass-panel" style={{ maxWidth: '420px', padding: '30px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '15px' }}>⚠️</div>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.4rem' }}>{confirmModal.title}</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '25px', fontSize: '0.95rem', lineHeight: '1.5' }}>
              {confirmModal.message}
            </p>
            <div style={{ display: 'flex', gap: '15px', justifyContent: 'center' }}>
              <button onClick={() => setConfirmModal(null)} className="btn-secondary" style={{ flex: 1 }}>
                Cancel
              </button>
              <button
                onClick={() => {
                  confirmModal.onConfirm();
                  setConfirmModal(null);
                }}
                className="btn-primary"
                style={{ flex: 1, background: '#ef4444', border: 'none', boxShadow: '0 4px 12px rgba(239, 68, 68, 0.2)' }}
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ───── IN-APP TOAST NOTIFICATION ───── */}
      {toast && (
        <div className={`admin-toast admin-toast--${toast.type}`}>
          <span className="toast-icon">
            {toast.type === 'success' && '✓'}
            {toast.type === 'error' && '✕'}
            {toast.type === 'warning' && '⚠'}
            {toast.type === 'info' && 'ℹ'}
          </span>
          <span className="toast-message">{toast.message}</span>
        </div>
      )}
    </div>
  );
}

export default AdminPage;
