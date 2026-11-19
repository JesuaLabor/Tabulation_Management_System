import React, { Component, Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  ChevronDown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  LogOut,
  Menu as MenuIcon,
  Monitor,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  Scale,
  Sun,
  SunDim,
  Trophy,
  X,
} from 'lucide-react';
import { adminAPI, adminAuth, API_BASE_URL } from '../services/api';
import { getEffectiveDivisions } from '../utils/divisionPresets';
import { readableTextOn, resolveAccent } from '../utils/color';
import {
  Button,
  ConfirmProvider,
  EmptyState,
  IconButton,
  Input,
  LiveDot,
  Menu,
  SkeletonList,
  ToastProvider,
  useConfirm,
  useToast,
} from '../components/ui';
import { useFocusTrap } from '../components/ui/useFocusTrap';
import { AdminContext } from '../components/admin/AdminContext';
import { DEFAULT_SECTION, NAV_GROUPS, computeSetupBadges, findNavItem, isLiveStatus } from '../components/admin/nav';
import '../styles/tokens.css';
import '../styles/theme-soft.css';
import './AdminPage.css';

const SECTIONS = {
  monitor: lazy(() => import('../components/admin/ChiefAdjudicator')),
  projector: lazy(() => import('../components/admin/ProjectorControl')),
  analytics: lazy(() => import('../components/admin/AnalyticsDashboard')),
  branding: lazy(() => import('../components/admin/BrandingManager')),
  cuts: lazy(() => import('../components/admin/CutManager')),
  rounds: lazy(() => import('../components/admin/RoundManager')),
  criteria: lazy(() => import('../components/admin/CriteriaManager')),
  contestants: lazy(() => import('../components/admin/ContestantManager')),
  judges: lazy(() => import('../components/admin/JudgeManager')),
  reports: lazy(() => import('../components/admin/Reports')),
  audit: lazy(() => import('../components/admin/AuditTrail')),
  awards: lazy(() => import('../components/admin/Awards')),
  backup: lazy(() => import('../components/admin/BackupRestore')),
};

const LIVE_EVENTS = ['scores_updated', 'round_status_changed', 'projector_updated', 'branding_updated', 'data_replaced'];

function readStorage(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // storage unavailable (private mode); preference just won't persist
  }
}

const SOFT_INK = '#1f2229';

function initialTheme() {
  const saved = readStorage('adminTheme');
  if (saved === 'light' || saved === 'dark' || saved === 'soft') return saved;
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

// Wide (banner-style) logos get a wide slot so they don't shrink to a dot inside a square.
function BrandMark({ branding, size = 36, allowWide = true }) {
  const logo = branding?.event_logo;
  const [wideLogo, setWideLogo] = useState(null);
  const isWide = allowWide && Boolean(logo) && wideLogo === logo;
  return (
    <span
      className={`adm-brandmark${isWide ? ' adm-brandmark--wide' : ''}`}
      style={isWide ? { height: size } : { width: size, height: size }}
      aria-hidden="true"
    >
      {logo ? (
        <img
          src={logo}
          alt=""
          onLoad={(event) => {
            const { naturalWidth, naturalHeight } = event.currentTarget;
            setWideLogo(naturalHeight > 0 && naturalWidth / naturalHeight > 1.6 ? logo : null);
          }}
        />
      ) : (
        <Trophy size={Math.round(size * 0.5)} />
      )}
    </span>
  );
}

class SectionErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    console.error('Admin section crashed:', error);
  }

  render() {
    if (this.state.failed) {
      return (
        <EmptyState
          title="This section failed to load"
          description="A network hiccup or an unexpected error stopped this page from rendering."
          action={<Button icon={RefreshCw} onClick={() => window.location.reload()}>Reload page</Button>}
        />
      );
    }
    return this.props.children;
  }
}

function AdminLogin({ branding, onAuthenticated }) {
  const [key, setKey] = useState('');
  const [reveal, setReveal] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!key.trim()) {
      setError('Enter the admin access key.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await adminAuth.login(key.trim());
      onAuthenticated();
    } catch (err) {
      if (err.response?.status === 401) setError('That access key was not accepted. Check it and try again.');
      else if (err.response?.status === 429) setError(String(err.response.data || 'Too many failed attempts. Try again later.').trim());
      else if (err.response?.status === 400) setError('Enter the admin access key.');
      else setError('Unable to reach the server. Check that the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="adm-login">
      <main className="adm-login__card">
        <div className="adm-login__brand">
          <BrandMark branding={branding} size={52} />
          <div>
            <p className="adm-login__eyebrow">Admin console</p>
            <h1 className="adm-login__title">{branding?.event_name || 'ARIHU'}</h1>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="adm-login__form" noValidate>
          <div className={`ui-field${error ? ' has-error' : ''}`}>
            <label htmlFor="admin-access-key" className="ui-field__label">Admin access key</label>
            <div className="adm-login__key">
              <Input
                id="admin-access-key"
                type={reveal ? 'text' : 'password'}
                value={key}
                onChange={(e) => setKey(e.target.value)}
                autoComplete="current-password"
                autoFocus
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? 'admin-access-key-error' : undefined}
                prefix={<KeyRound size={15} />}
              />
              <IconButton
                icon={reveal ? EyeOff : Eye}
                label={reveal ? 'Hide key' : 'Show key'}
                variant="secondary"
                onClick={() => setReveal((v) => !v)}
              />
            </div>
            {error && <p id="admin-access-key-error" className="ui-field__error" role="alert">{error}</p>}
          </div>
          <Button type="submit" variant="primary" block loading={loading}>
            {loading ? 'Verifying…' : 'Sign in'}
          </Button>
        </form>
        <p className="adm-login__footer">
          Scoring as a judge? <Link to="/judge">Open the judge portal</Link>
        </p>
      </main>
    </div>
  );
}

function ProfileMenu({ theme, onThemeChange, onSignOut }) {
  return (
    <Menu
      label="Account"
      trigger={
        <button type="button" className="adm-profile">
          <span className="adm-profile__avatar" aria-hidden="true">A</span>
          <span className="adm-profile__name">Admin</span>
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      }
      items={[
        { id: 'projector', label: 'Open projector', icon: Monitor, onSelect: () => window.open('/projector', '_blank', 'noopener') },
        { id: 'judge', label: 'Open judge portal', icon: Scale, onSelect: () => window.open('/judge', '_blank', 'noopener') },
        { type: 'separator' },
        { type: 'label', label: 'Appearance' },
        { id: 'light', label: 'Light', icon: Sun, checked: theme === 'light', onSelect: () => onThemeChange('light') },
        { id: 'soft', label: 'Soft', icon: SunDim, checked: theme === 'soft', onSelect: () => onThemeChange('soft') },
        { id: 'dark', label: 'Dark', icon: Moon, checked: theme === 'dark', onSelect: () => onThemeChange('dark') },
        { type: 'separator' },
        { id: 'signout', label: 'Sign out', icon: LogOut, tone: 'danger', onSelect: onSignOut },
      ]}
    />
  );
}

function Sidebar({ branding, section, badges, collapsed, mobileOpen, onNavigate, onCloseMobile, onToggleCollapsed }) {
  const ref = useRef(null);
  useFocusTrap(ref, mobileOpen, onCloseMobile);

  return (
    <aside
      ref={ref}
      className={`adm-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-open' : ''}`}
      aria-label="Admin navigation"
      tabIndex={-1}
    >
      <div className="adm-sidebar__brand">
        <BrandMark branding={branding} allowWide={!collapsed || mobileOpen} />
        <div className="adm-sidebar__brand-text">
          <span className="adm-sidebar__event" title={branding?.event_name || 'ARIHU'}>
            {branding?.event_name || 'ARIHU'}
          </span>
          <span className="adm-sidebar__product">Admin console</span>
        </div>
        <IconButton icon={X} label="Close navigation" className="adm-sidebar__close" onClick={onCloseMobile} />
      </div>

      <nav className="adm-nav">
        {NAV_GROUPS.map((group) => (
          <div key={group.id} className="adm-nav__group">
            <p className="adm-nav__group-label">{group.label}</p>
            <ul>
              {group.items.map((item) => {
                const Icon = item.icon;
                const badge = badges?.[item.id];
                const active = section === item.id;
                return (
                  <li key={item.id}>
                    <Link
                      to={`/admin/${item.id}`}
                      className={`adm-nav__link${active ? ' is-active' : ''}`}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      onClick={(event) => {
                        if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                        event.preventDefault();
                        onNavigate(item.id);
                      }}
                    >
                      <Icon size={18} aria-hidden="true" className="adm-nav__icon" />
                      <span className="adm-nav__label">{item.label}</span>
                      {badge && (
                        <span className={`adm-nav__badge adm-nav__badge--${badge.tone}`} title={badge.description}>
                          <span aria-hidden="true">{badge.label}</span>
                          <span className="ui-sr-only">{badge.description}</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="adm-sidebar__footer">
        <button type="button" className="adm-nav__link adm-sidebar__collapse" onClick={onToggleCollapsed}>
          {collapsed ? (
            <PanelLeftOpen size={18} aria-hidden="true" className="adm-nav__icon" />
          ) : (
            <PanelLeftClose size={18} aria-hidden="true" className="adm-nav__icon" />
          )}
          <span className="adm-nav__label">{collapsed ? 'Expand sidebar' : 'Collapse sidebar'}</span>
          {collapsed && <span className="ui-sr-only">Expand sidebar</span>}
        </button>
      </div>
    </aside>
  );
}

function LiveStatusPill({ liveStatus, liveRound }) {
  const label =
    liveStatus === 'live' ? 'Live updates on' : liveStatus === 'connecting' ? 'Connecting…' : 'Live updates offline';
  return (
    <div className="adm-status" title={label}>
      <LiveDot status={liveStatus} />
      <span className="adm-status__text">
        {liveRound ? (
          <>
            <span className="adm-status__eyebrow">Live round</span>
            <span className="adm-status__round">{liveRound.name}</span>
          </>
        ) : (
          <span className="adm-status__round adm-status__round--muted">No live round</span>
        )}
      </span>
      <span className="ui-sr-only">{label}</span>
    </div>
  );
}

function AdminWorkspace({ branding, theme, onThemeChange, notifyBrandingChanged, refreshBranding, onSignOut }) {
  const { section: sectionParam } = useParams();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const section = sectionParam || DEFAULT_SECTION;
  const nav = findNavItem(section);

  const [setup, setSetup] = useState({ loaded: false, contestants: [], judges: [], rounds: [], criteria: [], cuts: [] });
  const [liveStatus, setLiveStatus] = useState('connecting');
  const [leaveGuard, setLeaveGuard] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(() => readStorage('adminSidebarCollapsed') === '1');
  const subscribersRef = useRef(new Set());
  const setupRequestRef = useRef(0);
  // Bumped when a restore or "new event" replaces the data, so the open section reloads from scratch.
  const [dataVersion, setDataVersion] = useState(0);

  const refreshSetup = useCallback(async () => {
    const requestId = ++setupRequestRef.current;
    try {
      const [contestants, judges, rounds, criteria, cuts] = await Promise.all([
        adminAPI.getContestants(),
        adminAPI.getJudges(),
        adminAPI.getRounds(),
        adminAPI.getCriteria(),
        adminAPI.getCuts(),
      ]);
      if (requestId !== setupRequestRef.current) return;
      setSetup({
        loaded: true,
        contestants: contestants.data || [],
        judges: judges.data || [],
        rounds: rounds.data || [],
        criteria: criteria.data || [],
        cuts: cuts.data || [],
      });
    } catch (error) {
      console.error('Error loading setup status:', error);
    }
  }, []);

  useEffect(() => {
    refreshSetup();
  }, [refreshSetup]);

  useEffect(() => {
    const source = new EventSource(`${API_BASE_URL}/sse/stream`);
    source.onopen = () => setLiveStatus('live');
    source.onerror = () => setLiveStatus(source.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
    const listeners = LIVE_EVENTS.map((type) => {
      const listener = (event) => {
        let data = null;
        try {
          data = JSON.parse(event.data);
        } catch {
          data = event.data;
        }
        if (type === 'round_status_changed') refreshSetup();
        if (type === 'branding_updated') refreshBranding();
        if (type === 'data_replaced') {
          refreshSetup();
          refreshBranding();
          setDataVersion((version) => version + 1);
        }
        subscribersRef.current.forEach((fn) => fn(type, data));
      };
      source.addEventListener(type, listener);
      return [type, listener];
    });
    return () => {
      listeners.forEach(([type, listener]) => source.removeEventListener(type, listener));
      source.close();
    };
  }, [refreshSetup, refreshBranding]);

  const subscribeLive = useCallback((fn) => {
    subscribersRef.current.add(fn);
    return () => subscribersRef.current.delete(fn);
  }, []);

  const divisions = useMemo(() => getEffectiveDivisions(branding), [branding]);
  const badges = useMemo(
    () => (setup.loaded ? computeSetupBadges({ branding, ...setup }) : null),
    [branding, setup],
  );
  const liveRound = setup.rounds.find((round) => isLiveStatus(round.status));

  const sectionLabel = nav?.item.label;
  const eventName = branding?.event_name;
  useEffect(() => {
    if (!sectionLabel) return undefined;
    const previous = document.title;
    document.title = `${sectionLabel} · ${eventName || 'ARIHU'} admin`;
    return () => {
      document.title = previous;
    };
  }, [sectionLabel, eventName]);

  const handleNavigate = useCallback(
    async (target) => {
      if (target === section) {
        setMobileOpen(false);
        return;
      }
      if (leaveGuard) {
        const leave = await confirm({
          title: 'Leave without saving?',
          message: leaveGuard,
          confirmLabel: 'Leave page',
          cancelLabel: 'Stay',
          tone: 'danger',
        });
        if (!leave) return;
      }
      setMobileOpen(false);
      navigate(`/admin/${target}`);
    },
    [section, leaveGuard, confirm, navigate],
  );

  const toggleCollapsed = () => {
    setCollapsed((value) => {
      writeStorage('adminSidebarCollapsed', value ? '0' : '1');
      return !value;
    });
  };

  const contextValue = useMemo(
    () => ({
      branding,
      divisions,
      notifyBrandingChanged,
      setup,
      refreshSetup,
      liveStatus,
      subscribeLive,
      setLeaveGuard,
      theme,
    }),
    [branding, divisions, notifyBrandingChanged, setup, refreshSetup, liveStatus, subscribeLive, theme],
  );

  if (!sectionParam || !nav) return <Navigate to={`/admin/${DEFAULT_SECTION}`} replace />;

  const SectionComponent = SECTIONS[section];

  return (
    <AdminContext.Provider value={contextValue}>
      <div className={`adm-shell${collapsed ? ' is-collapsed' : ''}`}>
        <a href="#admin-content" className="adm-skip-link">Skip to content</a>

        {mobileOpen && <div className="adm-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

        <Sidebar
          branding={branding}
          section={section}
          badges={badges}
          collapsed={collapsed}
          mobileOpen={mobileOpen}
          onNavigate={handleNavigate}
          onCloseMobile={() => setMobileOpen(false)}
          onToggleCollapsed={toggleCollapsed}
        />

        <div className="adm-main">
          <header className="adm-topbar">
            <IconButton
              icon={MenuIcon}
              label="Open navigation"
              className="adm-topbar__menu"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
            />
            <nav aria-label="Breadcrumb" className="adm-breadcrumb">
              <ol>
                <li>{nav.group.label}</li>
                <li aria-current="page">{nav.item.label}</li>
              </ol>
            </nav>
            <div className="adm-topbar__actions">
              <LiveStatusPill liveStatus={liveStatus} liveRound={liveRound} />
              <Button
                as="a"
                href="/projector"
                target="_blank"
                rel="noreferrer"
                size="sm"
                variant="ghost"
                icon={Monitor}
                iconRight={ExternalLink}
                className="adm-topbar__link"
              >
                Projector
              </Button>
              <Button
                as="a"
                href="/judge"
                target="_blank"
                rel="noreferrer"
                size="sm"
                variant="ghost"
                icon={Scale}
                iconRight={ExternalLink}
                className="adm-topbar__link"
              >
                Judge portal
              </Button>
              <ProfileMenu theme={theme} onThemeChange={onThemeChange} onSignOut={onSignOut} />
            </div>
          </header>

          <main id="admin-content" className="adm-content" tabIndex={-1}>
            <SectionErrorBoundary key={`${section}-${dataVersion}`}>
              <Suspense fallback={<div className="adm-section-loading"><SkeletonList rows={6} height={56} /></div>}>
                <SectionComponent />
              </Suspense>
            </SectionErrorBoundary>
          </main>
        </div>
      </div>
    </AdminContext.Provider>
  );
}

function AdminApp({ branding, theme, onThemeChange, notifyBrandingChanged, refreshBranding }) {
  const [authenticated, setAuthenticated] = useState(() => adminAuth.isAuthenticated());
  const toast = useToast();

  // Keep the session alive while the console is open, even on a page that makes no requests.
  useEffect(() => {
    if (!authenticated) return undefined;
    const timer = setInterval(adminAuth.keepAlive, 60 * 1000);
    return () => clearInterval(timer);
  }, [authenticated]);

  useEffect(() => {
    const handleExpired = () => {
      setAuthenticated(false);
      toast.warning('Your session expired. Sign in again to continue.');
    };
    window.addEventListener('session-expired', handleExpired);
    return () => window.removeEventListener('session-expired', handleExpired);
  }, [toast]);

  const handleSignOut = () => {
    adminAuth.logout();
    setAuthenticated(false);
  };

  if (!authenticated) {
    return <AdminLogin branding={branding} onAuthenticated={() => setAuthenticated(true)} />;
  }

  return (
    <AdminWorkspace
      branding={branding}
      theme={theme}
      onThemeChange={onThemeChange}
      notifyBrandingChanged={notifyBrandingChanged}
      refreshBranding={refreshBranding}
      onSignOut={handleSignOut}
    />
  );
}

function AdminPage() {
  const [theme, setTheme] = useState(initialTheme);
  const [branding, setBranding] = useState(null);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-admin-theme', theme);
    return () => root.removeAttribute('data-admin-theme');
  }, [theme]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    // The Soft theme acts in ink and keeps the event colour for highlights; the others act in it.
    const brand = resolveAccent(branding?.primary_color, theme);
    const accent = theme === 'soft' ? SOFT_INK : brand;
    root.style.setProperty('--accent', accent);
    root.style.setProperty('--accent-contrast', readableTextOn(accent));
    root.style.setProperty('--brand', brand);
    return () => {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--accent-contrast');
      root.style.removeProperty('--brand');
    };
  }, [branding, theme]);

  const refreshBranding = useCallback(() => {
    adminAPI
      .getActiveBranding()
      .then((res) => setBranding(res.data || null))
      .catch((err) => console.error('Error fetching branding:', err));
  }, []);

  useEffect(() => {
    refreshBranding();
    if (!window.BroadcastChannel) return undefined;
    const channel = new BroadcastChannel('branding_updates');
    channel.onmessage = (event) => {
      if (event.data === 'refresh') refreshBranding();
    };
    return () => channel.close();
  }, [refreshBranding]);

  const notifyBrandingChanged = useCallback(() => {
    refreshBranding();
    if (window.BroadcastChannel) {
      const channel = new BroadcastChannel('branding_updates');
      channel.postMessage('refresh');
      channel.close();
    }
  }, [refreshBranding]);

  const handleThemeChange = useCallback((next) => {
    setTheme(next);
    writeStorage('adminTheme', next);
  }, []);

  return (
    <ToastProvider>
      <ConfirmProvider>
        <AdminApp
          branding={branding}
          theme={theme}
          onThemeChange={handleThemeChange}
          notifyBrandingChanged={notifyBrandingChanged}
          refreshBranding={refreshBranding}
        />
      </ConfirmProvider>
    </ToastProvider>
  );
}

export default AdminPage;
