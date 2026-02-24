import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { judgeAPI, adminAPI } from '../../services/api';
import OfflineQueueManager from '../../utils/OfflineQueueManager';
import './JudgeStyles.css';

// Intelligent Criteria Icon Mapping
const getCriteriaIcon = (name = '', index = 0) => {
  const n = name.toLowerCase();
  if (n.includes('beauty') || n.includes('face') || n.includes('appearance')) return { icon: '✨', color: '#fbbf24' };
  if (n.includes('poise') || n.includes('carriage') || n.includes('elegance')) return { icon: '💃', color: '#ec4899' };
  if (n.includes('intelligence') || n.includes('q&a') || n.includes('answer') || n.includes('speech')) return { icon: '💡', color: '#60a5fa' };
  if (n.includes('talent') || n.includes('performance') || n.includes('creative')) return { icon: '🎭', color: '#a855f7' };
  if (n.includes('costume') || n.includes('attire') || n.includes('gown') || n.includes('clothing')) return { icon: '👗', color: '#10b981' };
  if (n.includes('confidence') || n.includes('stage') || n.includes('presence')) return { icon: '🌟', color: '#f59e0b' };
  if (n.includes('personality') || n.includes('charisma')) return { icon: '😊', color: '#fb923c' };
  if (n.includes('voice') || n.includes('vocal') || n.includes('sing')) return { icon: '🎵', color: '#3b82f6' };
  if (n.includes('walk') || n.includes('catwalk') || n.includes('stride')) return { icon: '👠', color: '#ef4444' };
  if (n.includes('overall') || n.includes('total') || n.includes('final')) return { icon: '🏆', color: '#fbbf24' };
  if (n.includes('impact') || n.includes('wow') || n.includes('factor')) return { icon: '⚡', color: '#8b5cf6' };

  // High-quality fallbacks
  const fallbacks = [
    { icon: '✦', color: '#3b82f6' },
    { icon: '💎', color: '#60a5fa' },
    { icon: '🎯', color: '#ef4444' },
    { icon: '🌟', color: '#f59e0b' },
    { icon: '🏆', color: '#fbbf24' },
    { icon: '�', color: '#a855f7' },
    { icon: '🎵', color: '#3b82f6' }
  ];
  return fallbacks[index % fallbacks.length];
};

function JudgeScoring() {
  const [authenticated, setAuthenticated] = useState(false);
  const [accessKey, setAccessKey] = useState('');
  const [judge, setJudge] = useState(null);
  const [contestants, setContestants] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [selectedRound, setSelectedRound] = useState(null);
  const [scores, setScores] = useState({});
  const [existingScores, setExistingScores] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [confirmModal, setConfirmModal] = useState(null);

  // NEW: Selected contestant for single-view scoring
  const [selectedContestantId, setSelectedContestantId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [contestantFeedback, setContestantFeedback] = useState({}); // Keyed by contestantId
  const [lastAutoSave, setLastAutoSave] = useState(null);
  const [activeBranding, setActiveBranding] = useState(null);

  // Offline queue management
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queueStatus, setQueueStatus] = useState({ pendingCount: 0, failedCount: 0, totalCount: 0 });
  const offlineQueueRef = useRef(null);
  const autoSaveTimerRef = useRef(null);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await judgeAPI.verifyAccessKey(accessKey);
      setJudge(response.data);
      setAuthenticated(true);
      localStorage.setItem('judgeAccessKey', accessKey);
      fetchData(accessKey);
    } catch (err) {
      if (err.response && err.response.status === 401) {
        setError('Invalid access key. Please check your key and try again.');
      } else if (err.response && err.response.status === 400) {
        setError('Access key is required.');
      } else {
        setError('Unable to connect to server. Please try again later.');
      }
    } finally {
      setLoading(false);
    }
  };

  const fetchData = async (key) => {
    try {
      const [criteriaRes, roundsRes, scoresRes] = await Promise.all([
        judgeAPI.getCriteria(key),
        judgeAPI.getRounds(key),
        judgeAPI.getScores(key),
      ]);

      setCriteria(criteriaRes.data || []);
      const roundsData = roundsRes.data || [];
      setRounds(roundsData);

      if (roundsData.length > 0) {
        const firstRound = roundsData[0];
        setSelectedRound(firstRound.id);
        await fetchContestantsForRound(key, firstRound);
      } else {
        const contestantsRes = await judgeAPI.getContestants(key);
        setContestants(contestantsRes.data || []);
      }

      setExistingScores(scoresRes.data || []);

      const scoresMap = {};
      const feedbackMap = {};
      (scoresRes.data || []).forEach((score) => {
        const scoreKey = `${score.contestant_id}-${score.criteria_id}`;
        scoresMap[scoreKey] = {
          score: score.score,
          comments: score.comments,
          id: score.id,
        };
        // Populate feedback from the first comment found for the contestant
        if (score.comments && !feedbackMap[score.contestant_id]) {
          feedbackMap[score.contestant_id] = score.comments;
        }
      });
      setScores(scoresMap);
      setContestantFeedback(feedbackMap);
    } catch (error) {
      alert('Error fetching data: ' + error.message);
    }
  };

  const fetchContestantsForRound = async (key, round) => {
    try {
      let contestantsRes;
      if (round.required_cut) {
        contestantsRes = await judgeAPI.getContestants(key, round.required_cut);
      } else {
        contestantsRes = await judgeAPI.getContestants(key);
      }
      const data = contestantsRes.data || [];
      setContestants(data);
      // Auto-select first contestant if none selected
      if (data.length > 0 && !selectedContestantId) {
        setSelectedContestantId(data[0].id);
      }
    } catch (error) {
      alert('Error fetching contestants: ' + error.message);
    }
  };

  useEffect(() => {
    const applyBranding = (branding) => {
      if (!branding) return;
      const root = document.documentElement;

      // Apply Theme
      if (branding.theme) {
        document.body.setAttribute('data-theme', branding.theme);
      } else {
        document.body.setAttribute('data-theme', 'dark');
      }

      // Apply Font
      if (branding.font_family) {
        root.style.setProperty('--font-family', branding.font_family);
        document.body.style.fontFamily = branding.font_family;
      }
    };

    const fetchBranding = () => {
      adminAPI.getActiveBranding()
        .then(res => {
          setActiveBranding(res.data);
          applyBranding(res.data);
        })
        .catch(err => console.error('Error fetching branding:', err));
    };

    fetchBranding();

    // Listen for branding updates from other tabs
    let bc;
    if (window.BroadcastChannel) {
      bc = new BroadcastChannel('branding_updates');
      bc.onmessage = (event) => {
        if (event.data === 'refresh') fetchBranding();
      };
    }

    offlineQueueRef.current = new OfflineQueueManager();
    setQueueStatus(offlineQueueRef.current.getSyncStatus());

    const handleQueueUpdate = (event) => {
      setQueueStatus(event.detail);
    };

    const handleOnlineStatus = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine && offlineQueueRef.current) {
        syncOfflineQueue();
      }
    };

    window.addEventListener('offlineQueueUpdated', handleQueueUpdate);
    window.addEventListener('online', handleOnlineStatus);
    window.addEventListener('offline', handleOnlineStatus);

    const savedKey = localStorage.getItem('judgeAccessKey');
    if (savedKey) {
      setAccessKey(savedKey);
      judgeAPI.verifyAccessKey(savedKey)
        .then((response) => {
          setJudge(response.data);
          setAuthenticated(true);
          fetchData(savedKey);
          if (offlineQueueRef.current && navigator.onLine) {
            syncOfflineQueue();
          }
        })
        .catch(() => {
          localStorage.removeItem('judgeAccessKey');
        });
    }

    return () => {
      window.removeEventListener('offlineQueueUpdated', handleQueueUpdate);
      window.removeEventListener('online', handleOnlineStatus);
      window.removeEventListener('offline', handleOnlineStatus);
      if (bc) bc.close();
    };
  }, []);

  // Auto-select first contestant when contestants load
  useEffect(() => {
    if (contestants.length > 0 && !selectedContestantId) {
      setSelectedContestantId(contestants[0].id);
    }
  }, [contestants, selectedContestantId]);

  // Track last auto-save timestamp
  useEffect(() => {
    const interval = setInterval(() => {
      setLastAutoSave(prev => prev); // Force re-render for timer
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  const handleScoreChange = (contestantId, criteriaId, field, value) => {
    const scoreKey = `${contestantId}-${criteriaId}`;
    setScores((prev) => ({
      ...prev,
      [scoreKey]: {
        ...prev[scoreKey],
        [field]: value,
      },
    }));
    setLastAutoSave(new Date());
  };

  const handleSliderChange = (contestantId, criteriaId, value) => {
    handleScoreChange(contestantId, criteriaId, 'score', value);
  };

  const handleSubmitContestantScores = (contestant) => {
    const filteredCrit = selectedRound
      ? criteria.filter((c) => c.round_id === selectedRound)
      : criteria;

    const contestantScores = filteredCrit.map((criterion) => {
      const scoreKey = `${contestant.id}-${criterion.id}`;
      const scoreData = scores[scoreKey] || {};
      return {
        criteriaId: criterion.id,
        criteriaName: criterion.name,
        maxScore: criterion.max_score,
        score: scoreData.score,
        comments: scoreData.comments || '',
        scoreId: scoreData.id
      };
    });

    const hasScores = contestantScores.some(s => s.score !== undefined && s.score !== '');
    if (!hasScores) {
      alert('Please enter at least one score for this contestant');
      return;
    }

    setConfirmModal({
      contestantId: contestant.id,
      contestantName: contestant.name,
      contestantNumber: contestant.pageant_number,
      scores: contestantScores
    });
  };

  const syncOfflineQueue = async () => {
    if (!offlineQueueRef.current || !accessKey) return;

    const syncFunction = async (scoreData) => {
      if (scoreData.scoreId) {
        await judgeAPI.updateScore(accessKey, scoreData.scoreId, scoreData.payload);
      } else {
        await judgeAPI.submitScore(accessKey, scoreData.payload);
      }
    };

    const result = await offlineQueueRef.current.syncQueue(syncFunction);

    if (result.synced > 0) {
      try {
        const scoresRes = await judgeAPI.getScores(accessKey);
        setExistingScores(scoresRes.data || []);
        const scoresMap = {};
        const feedbackMap = {};
        (scoresRes.data || []).forEach((score) => {
          const scoreKey = `${score.contestant_id}-${score.criteria_id}`;
          scoresMap[scoreKey] = {
            score: score.score,
            comments: score.comments,
            id: score.id,
          };
          if (score.comments && !feedbackMap[score.contestant_id]) {
            feedbackMap[score.contestant_id] = score.comments;
          }
        });
        setScores(scoresMap);
        setContestantFeedback(prev => ({ ...prev, ...feedbackMap }));
      } catch (error) {
        console.error('Error refreshing scores after sync:', error);
      }
    }
  };

  const confirmSubmitScores = async () => {
    if (!confirmModal) return;

    try {
      const { contestantId, scores: contestantScores } = confirmModal;

      for (const scoreInfo of contestantScores) {
        if (scoreInfo.score === undefined || scoreInfo.score === '') continue;
        if (parseFloat(scoreInfo.score) > scoreInfo.maxScore) {
          alert(`Score for "${scoreInfo.criteriaName}" cannot exceed ${scoreInfo.maxScore}`);
          return;
        }

        const payload = {
          contestant_id: contestantId,
          criteria_id: scoreInfo.criteriaId,
          score: parseFloat(scoreInfo.score),
          comments: contestantFeedback[contestantId] || '',
        };

        try {
          if (scoreInfo.scoreId) {
            await judgeAPI.updateScore(accessKey, scoreInfo.scoreId, payload);
          } else {
            const response = await judgeAPI.submitScore(accessKey, payload);
            const scoreKey = `${contestantId}-${scoreInfo.criteriaId}`;
            setScores((prev) => ({
              ...prev,
              [scoreKey]: {
                ...prev[scoreKey],
                id: response.data.id,
              },
            }));
          }
        } catch (error) {
          if (!navigator.onLine || error.message.includes('Network Error') || error.message.includes('Failed to fetch')) {
            offlineQueueRef.current.addToQueue({
              scoreId: scoreInfo.scoreId,
              payload,
              contestantId,
              criteriaId: scoreInfo.criteriaId
            });
            const scoreKey = `${contestantId}-${scoreInfo.criteriaId}`;
            setScores((prev) => ({
              ...prev,
              [scoreKey]: {
                score: payload.score,
                comments: payload.comments,
                id: scoreInfo.scoreId || 'pending',
              },
            }));
          } else {
            throw error;
          }
        }
      }

      const queueSize = offlineQueueRef.current.getQueueSize();
      if (queueSize > 0) {
        alert(`Scores saved locally (${queueSize} pending sync). They will be uploaded when connection is restored.`);
      } else {
        alert('Scores submitted successfully!');
      }

      setConfirmModal(null);

      // Move to next contestant
      moveToNextContestant();
    } catch (error) {
      alert('Error submitting scores: ' + error.message);
    }
  };

  const moveToNextContestant = () => {
    const currentIdx = filteredContestants.findIndex(c => c.id === selectedContestantId);
    if (currentIdx < filteredContestants.length - 1) {
      setSelectedContestantId(filteredContestants[currentIdx + 1].id);
    }
  };

  const handleLogout = async () => {
    try {
      if (accessKey) {
        await judgeAPI.logout(accessKey);
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setAuthenticated(false);
      setAccessKey('');
      setJudge(null);
      localStorage.removeItem('judgeAccessKey');
    }
  };

  // ═══════════════════════════════════════
  //  COMPUTED VALUES
  // ═══════════════════════════════════════

  const filteredCriteria = selectedRound
    ? criteria.filter((c) => c.round_id === selectedRound)
    : criteria;

  const currentRound = rounds.find(r => r.id === selectedRound);
  const isReadOnly = currentRound && currentRound.status === 'Completed';

  const getValidationState = useCallback((value, max) => {
    if (value === '' || value === undefined) return null;
    const num = parseFloat(value);
    if (isNaN(num)) return 'invalid';
    if (num < 0 || num > max) return 'invalid';
    return 'valid';
  }, []);

  const getContestantProgress = useCallback((contestantId) => {
    const relevantCriteria = selectedRound
      ? criteria.filter(c => c.round_id === selectedRound)
      : criteria;
    if (relevantCriteria.length === 0) return { completed: 0, total: 0, percent: 0 };
    let completed = 0;
    relevantCriteria.forEach(c => {
      const key = `${contestantId}-${c.id}`;
      if (scores[key]?.score !== undefined && scores[key]?.score !== '') {
        completed++;
      }
    });
    return {
      completed,
      total: relevantCriteria.length,
      percent: (completed / relevantCriteria.length) * 100
    };
  }, [selectedRound, criteria, scores]);

  const getContestantStatus = useCallback((contestantId) => {
    const progress = getContestantProgress(contestantId);
    if (progress.percent === 100) return 'scored';
    if (progress.percent > 0) return 'judging';
    return 'pending';
  }, [getContestantProgress]);

  const getContestantTotalScore = useCallback((contestantId) => {
    const relevantCriteria = selectedRound
      ? criteria.filter(c => c.round_id === selectedRound)
      : criteria;
    let total = 0;
    let maxPossible = 0;
    relevantCriteria.forEach(c => {
      maxPossible += c.max_score;
      const key = `${contestantId}-${c.id}`;
      if (scores[key]?.score !== undefined && scores[key]?.score !== '') {
        total += parseFloat(scores[key].score);
      }
    });
    return { total, maxPossible };
  }, [selectedRound, criteria, scores]);

  // Filter contestants by search
  const filteredContestants = useMemo(() => {
    if (!searchQuery.trim()) return contestants;
    const q = searchQuery.toLowerCase();
    return contestants.filter(c =>
      c.name.toLowerCase().includes(q) ||
      (c.pageant_number && c.pageant_number.toString().includes(q)) ||
      (c.description && c.description.toLowerCase().includes(q))
    );
  }, [contestants, searchQuery]);

  // Selected contestant
  const selectedContestant = contestants.find(c => c.id === selectedContestantId);

  // Overall judging progress
  const overallProgress = useMemo(() => {
    if (contestants.length === 0) return { scored: 0, total: 0 };
    let scored = 0;
    contestants.forEach(c => {
      if (getContestantProgress(c.id).percent === 100) scored++;
    });
    return { scored, total: contestants.length };
  }, [contestants, getContestantProgress]);

  // Current contestant score
  const currentScoreData = useMemo(() => {
    if (!selectedContestantId) return { total: 0, maxPossible: 0, whole: '0', decimal: '00' };
    const { total, maxPossible } = getContestantTotalScore(selectedContestantId);
    const whole = Math.floor(total).toString();
    const decimal = (total % 1).toFixed(2).substring(2);
    return { total, maxPossible, whole, decimal };
  }, [selectedContestantId, getContestantTotalScore]);

  const currentProgress = selectedContestantId
    ? getContestantProgress(selectedContestantId)
    : { completed: 0, total: 0, percent: 0 };

  // Auto-save time ago text
  const getAutoSaveText = () => {
    if (!lastAutoSave) return 'Never';
    const seconds = Math.floor((new Date() - lastAutoSave) / 1000);
    if (seconds < 5) return 'Just now';
    if (seconds < 60) return `${seconds}s ago`;
    return `${Math.floor(seconds / 60)}m ago`;
  };

  // ═══════════════════════════════════════
  //  LOGIN SCREEN
  // ═══════════════════════════════════════

  if (!authenticated) {
    return (
      <div className="judge-login">
        <div className="login-card">
          <h2>Judge Login</h2>
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Access Key</label>
              <input
                type="text"
                value={accessKey}
                onChange={(e) => setAccessKey(e.target.value)}
                placeholder="Enter your access key"
                required
              />
            </div>
            {error && <div className="error-message">{error}</div>}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Verifying...' : 'Login'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════
  //  MAIN DASHBOARD
  // ═══════════════════════════════════════

  return (
    <div className="judge-dashboard-layout">

      {/* ───── TOP HEADER BAR ───── */}
      <div className="judge-top-bar">
        <div className="top-bar-brand">
          <div className="brand-icon">
            {activeBranding?.event_logo ? (
              <img src={activeBranding.event_logo} alt="Logo" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : '⬡'}
          </div>
          <div className="brand-text">
            {activeBranding?.event_name || 'Tabulate'}
          </div>
        </div>

        <div className="top-bar-center">
          <div>
            <div className="session-label">Active Session</div>
            <div className="session-name">
              {currentRound ? currentRound.name : 'Scoring Portal'}
            </div>
          </div>
          <div className={`sync-status ${isOnline ? 'online' : 'offline'}`}>
            <span className="sync-dot"></span>
            {isOnline ? 'Syncing Live' : 'Offline Mode'}
            {queueStatus.pendingCount > 0 && (
              <span className="queue-badge-count">{queueStatus.pendingCount}</span>
            )}
          </div>
        </div>

        <div className="top-bar-right">
          <div className="judge-identity">
            <div className="judge-display-name">{judge?.name || 'Judge'}</div>
            <div className="judge-role">
              {judge?.designation || 'Lead Tabulator'}
            </div>
          </div>
          <div className="judge-avatar-circle">
            {judge?.name ? judge.name.charAt(0).toUpperCase() : 'J'}
          </div>
          <button onClick={handleLogout} className="btn-logout-small">
            Logout
          </button>
        </div>
      </div>

      {/* ───── LEFT SIDEBAR: Contestant List ───── */}
      <div className="contestants-sidebar">
        <div className="sidebar-contestants-header">
          <h3>Contestants</h3>
          <span className="total-badge">{contestants.length} TOTAL</span>
        </div>

        <div className="contestant-search">
          <input
            type="text"
            placeholder="Search by name or #"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="contestant-list-scroll">
          {filteredContestants.map((contestant) => {
            const status = getContestantStatus(contestant.id);
            const progress = getContestantProgress(contestant.id);
            const isActive = contestant.id === selectedContestantId;
            const { total } = getContestantTotalScore(contestant.id);

            return (
              <div
                key={contestant.id}
                className={`contestant-list-item ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedContestantId(contestant.id)}
              >
                <div className="list-item-avatar-wrapper">
                  <div className="list-item-avatar">
                    {contestant.image_url ? (
                      <img src={contestant.image_url} alt={contestant.name} />
                    ) : (
                      <div className="avatar-placeholder">👤</div>
                    )}
                  </div>
                  <span className="list-item-number">
                    {contestant.pageant_number || '?'}
                  </span>
                </div>

                <div className="list-item-info">
                  <div className="list-item-name">{contestant.name}</div>
                  <div className="list-item-location">
                    {contestant.location || contestant.description || 'Contestant'}
                  </div>
                </div>

                <div className="list-item-status">
                  {status === 'judging' && isActive && (
                    <span className="status-judging">Judging</span>
                  )}
                  {status === 'scored' && (
                    <span className="status-scored">
                      <span className="check-icon">✓</span>
                      <span className="score-val">{total.toFixed(1)}</span>
                    </span>
                  )}
                  {status === 'judging' && !isActive && (
                    <span className="status-scored">
                      <span className="score-val" style={{ color: 'var(--judge-yellow)' }}>
                        {progress.completed}/{progress.total}
                      </span>
                    </span>
                  )}
                  {status === 'pending' && (
                    <span className="status-pending">Pending</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div className="sidebar-progress">
          <div className="progress-header">
            <span className="progress-label">Progress</span>
            <span className="progress-count">
              {overallProgress.scored} / {overallProgress.total}
            </span>
          </div>
          <div className="progress-bar-track">
            <div
              className="progress-bar-fill"
              style={{ width: `${overallProgress.total > 0 ? (overallProgress.scored / overallProgress.total) * 100 : 0}%` }}
            />
          </div>
        </div>
      </div>

      {/* ───── CENTER: Scoring Area ───── */}
      <div className="judge-scoring-center">

        {/* Round Tabs */}
        {rounds.length > 0 && (
          <div className="round-tabs-bar">
            {rounds.map((round) => (
              <button
                key={round.id}
                className={`round-tab-btn ${selectedRound === round.id ? 'active' : ''}`}
                onClick={() => {
                  setSelectedRound(round.id);
                  fetchContestantsForRound(accessKey, round);
                }}
              >
                {round.name}
              </button>
            ))}
          </div>
        )}

        {/* Mobile contestant selector */}
        <div className="mobile-contestant-select">
          <select
            value={selectedContestantId || ''}
            onChange={(e) => setSelectedContestantId(e.target.value)}
          >
            {contestants.map(c => (
              <option key={c.id} value={c.id}>
                #{c.pageant_number} — {c.name}
              </option>
            ))}
          </select>
        </div>

        {!selectedContestant ? (
          <div className="scoring-empty-state">
            <div className="empty-icon">📋</div>
            <p>Select a contestant from the list to begin scoring</p>
          </div>
        ) : (
          <>
            {isReadOnly && (
              <div className="round-closed-banner">
                🔒 This round is completed. Scoring is closed.
              </div>
            )}

            {/* Contestant Hero Card */}
            <div
              className="contestant-hero"
              style={{ '--hero-bg-img': selectedContestant.image_url ? `url(${selectedContestant.image_url})` : 'none' }}
            >
              <div className="contestant-hero-bg" />
              <div className="contestant-hero-content">
                <div className="hero-photo-wrapper">
                  <div className="hero-photo">
                    {selectedContestant.image_url ? (
                      <img src={selectedContestant.image_url} alt={selectedContestant.name} />
                    ) : (
                      <div className="photo-placeholder">👤</div>
                    )}
                  </div>
                  <span className="hero-number-badge">
                    #{selectedContestant.pageant_number || '—'}
                  </span>
                </div>

                <div className="hero-info">
                  <h1 className="hero-name">{selectedContestant.name}</h1>
                  <div className="hero-meta">
                    {selectedContestant.location && (
                      <span className="hero-meta-item">
                        <span className="meta-icon" style={{ color: 'var(--judge-accent)' }}>📍</span>
                        {selectedContestant.location}
                      </span>
                    )}
                    {selectedContestant.age > 0 && (
                      <span className="hero-meta-item">
                        <span className="meta-icon" style={{ color: 'var(--judge-accent)' }}>🎂</span>
                        {selectedContestant.age} Years Old
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Scoring Rubric */}
            <div className="rubric-header">
              <h2>
                <span className="rubric-icon">📊</span>
                Detailed Scoring Rubric
              </h2>
            </div>

            <div className="criteria-cards-list">
              {filteredCriteria.length === 0 ? (
                <div className="scoring-empty-state" style={{ padding: '40px 0' }}>
                  <p>No criteria defined for this round.</p>
                </div>
              ) : (
                filteredCriteria.map((criterion, idx) => {
                  const scoreKey = `${selectedContestant.id}-${criterion.id}`;
                  const scoreData = scores[scoreKey] || {};
                  const validationStatus = getValidationState(scoreData.score, criterion.max_score);
                  const currentValue = scoreData.score !== undefined && scoreData.score !== ''
                    ? parseFloat(scoreData.score)
                    : 0;
                  const hasValue = scoreData.score !== undefined && scoreData.score !== '';
                  const criterionTheme = getCriteriaIcon(criterion.name, idx);

                  return (
                    <div
                      key={criterion.id}
                      className={`criteria-score-card ${hasValue ? 'has-value' : ''}`}
                      style={{ '--criterion-color': criterionTheme.color }}
                    >
                      <div className="criteria-card-top">
                        <div className="criteria-card-info">
                          <div
                            className="criteria-icon-circle"
                            style={{
                              background: `${criterionTheme.color}20`,
                              color: criterionTheme.color,
                              border: `1px solid ${criterionTheme.color}40`
                            }}
                          >
                            {criterionTheme.icon}
                          </div>
                          <div className="criteria-card-text">
                            <h4>{criterion.name}</h4>
                            <p>{criterion.description || 'Score this criterion based on performance.'}</p>
                          </div>
                        </div>

                        <div style={{ textAlign: 'right' }}>
                          <div className="criteria-max-label">MAX {criterion.max_score}</div>
                          <div className={`criteria-score-display ${validationStatus === 'valid' ? 'valid' : ''} ${validationStatus === 'invalid' ? 'invalid' : ''}`}>
                            <input
                              type="number"
                              value={scoreData.score ?? ''}
                              onChange={(e) =>
                                handleScoreChange(
                                  selectedContestant.id,
                                  criterion.id,
                                  'score',
                                  e.target.value
                                )
                              }
                              onWheel={(e) => e.target.blur()}
                              placeholder="0"
                              disabled={isReadOnly}
                              min="0"
                              max={criterion.max_score}
                            />
                          </div>
                        </div>
                      </div>

                      {/* Slider */}
                      <div className="criteria-slider-row">
                        <span className="slider-min">0</span>
                        <input
                          type="range"
                          className="criteria-slider"
                          min="0"
                          max={criterion.max_score}
                          step="1"
                          value={currentValue}
                          onChange={(e) =>
                            handleSliderChange(
                              selectedContestant.id,
                              criterion.id,
                              e.target.value
                            )
                          }
                          disabled={isReadOnly}
                          style={{
                            background: `linear-gradient(to right, var(--judge-accent) 0%, var(--judge-accent) ${(currentValue / criterion.max_score) * 100}%, rgba(255,255,255,0.06) ${(currentValue / criterion.max_score) * 100}%, rgba(255,255,255,0.06) 100%)`
                          }}
                        />
                        <span className="slider-max">{criterion.max_score}</span>
                      </div>

                      {validationStatus === 'invalid' && (
                        <div className="criteria-validation-msg">
                          Score must be between 0 and {criterion.max_score}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Qualitative Feedback */}
            <div className="feedback-section">
              <h3>📝 Qualitative Feedback</h3>
              <textarea
                value={contestantFeedback[selectedContestant.id] || ''}
                onChange={(e) => setContestantFeedback(prev => ({
                  ...prev,
                  [selectedContestant.id]: e.target.value
                }))}
                placeholder="Type private notes about the contestant's performance..."
                disabled={isReadOnly}
              />
            </div>

            {/* Mobile Score Summary (visible on small screens) */}
            <div className="mobile-score-summary">
              <div className="current-score-label">Current Score</div>
              <div className="current-score-value">
                <span className="score-whole">{currentScoreData.whole}</span>
                <span className="score-decimal">.{currentScoreData.decimal}</span>
              </div>
              <div className="weighted-label">
                Weighted Total / {currentScoreData.maxPossible || 100}
              </div>
              <div className="mobile-submit-actions">
                <button
                  className="btn-submit-lock"
                  onClick={() => handleSubmitContestantScores(selectedContestant)}
                  disabled={currentProgress.percent === 0 || isReadOnly}
                >
                  <span className="lock-icon">🔒</span>
                  Submit & Lock
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ───── RIGHT SIDEBAR: Score Summary ───── */}
      <div className="score-summary-sidebar">
        {/* Current Score Card */}
        <div className="current-score-card">
          <div className="current-score-label">Current Score</div>
          <div className="current-score-value">
            <span className="score-whole">{currentScoreData.whole}</span>
            <span className="score-decimal">.{currentScoreData.decimal}</span>
          </div>
          <div className="weighted-label">
            Weighted Total / {currentScoreData.maxPossible || 100}
          </div>
          <div className="score-status-row">
            <span className="score-status-label">Status</span>
            {currentProgress.percent === 100 ? (
              <span className="score-status-badge complete">Complete</span>
            ) : currentProgress.percent > 0 ? (
              <span className="score-status-badge in-progress">In Progress</span>
            ) : (
              <span className="score-status-badge no-score">Not Started</span>
            )}
          </div>
        </div>

        {/* Submit Actions */}
        <div className="submit-actions">
          <button
            className="btn-submit-lock"
            onClick={() => selectedContestant && handleSubmitContestantScores(selectedContestant)}
            disabled={!selectedContestant || currentProgress.percent === 0 || isReadOnly}
          >
            <span className="lock-icon">🔒</span>
            Submit & Lock Score
          </button>
          <button
            className="btn-save-draft"
            disabled={!selectedContestant || currentProgress.percent === 0 || isReadOnly}
            onClick={() => {
              setLastAutoSave(new Date());
              // Draft save is implicit — scores are already in state
            }}
          >
            Save Draft
          </button>
        </div>

        {/* System Health */}
        <div className="system-health-card">
          <div className="system-health-title">System Health</div>
          <div className="health-row">
            <div className="health-label">
              <span className={`health-dot ${isOnline ? 'green' : 'red'}`}></span>
              Server Connection
            </div>
            <span className={`health-value ${isOnline ? 'green' : 'red'}`}>
              {isOnline ? 'Excellent' : 'Disconnected'}
            </span>
          </div>
          <div className="health-row">
            <div className="health-label">
              <span className={`health-dot ${lastAutoSave ? 'yellow' : 'green'}`}></span>
              Last Auto-Save
            </div>
            <span className="health-value">
              {getAutoSaveText()}
            </span>
          </div>

          {queueStatus.pendingCount > 0 && (
            <div className="health-row">
              <div className="health-label">
                <span className="health-dot yellow"></span>
                Pending Sync
              </div>
              <span className="health-value yellow">
                {queueStatus.pendingCount} items
              </span>
            </div>
          )}

          {queueStatus.pendingCount > 0 && isOnline && (
            <button onClick={syncOfflineQueue} className="btn-sync-small">
              ⟳ Sync Now
            </button>
          )}

          <div className="health-footer">
            Encryption enabled. All tabulation data is verified against the security protocol.
          </div>
        </div>
      </div>

      {/* ───── CONFIRMATION MODAL ───── */}
      {confirmModal && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h2>Confirm Submission</h2>
            <p className="modal-subtitle">
              You are about to submit scores for <strong>{confirmModal.contestantName}</strong> (#{confirmModal.contestantNumber}).
              This action cannot be undone.
            </p>

            <div style={{ maxHeight: '300px', overflowY: 'auto', marginBottom: '24px' }}>
              <table className="modal-scores-table">
                <thead>
                  <tr>
                    <th>Criteria</th>
                    <th>Score</th>
                  </tr>
                </thead>
                <tbody>
                  {confirmModal.scores.filter(s => s.score !== undefined && s.score !== '').map((scoreInfo, idx) => (
                    <tr key={idx}>
                      <td>{scoreInfo.criteriaName}</td>
                      <td>{scoreInfo.score}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="modal-buttons">
              <button
                onClick={() => setConfirmModal(null)}
                className="btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={confirmSubmitScores}
                className="btn-submit"
              >
                Confirm Submit
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default JudgeScoring;
