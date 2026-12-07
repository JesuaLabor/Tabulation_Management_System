import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { judgeAPI, adminAPI, API_BASE_URL } from '../../services/api';
import OfflineQueueManager from '../../utils/OfflineQueueManager';
import { getEffectiveDivisions, getCategoryBadge } from '../../utils/divisionPresets';
import { acceptsContestant, contestDivisions } from '../../utils/roundAccess';
import PhotoViewer from './PhotoViewer';
import './JudgeStyles.css';

// Intelligent Criteria Icon Mapping
// The server explains refusals in plain text ("Scoring is locked for Q&A."); prefer that over the
// HTTP library's generic "Request failed with status code 409".
const serverMessage = (error, fallback) => {
  const data = error?.response?.data;
  if (typeof data === 'string' && data.trim()) return data.trim();
  return fallback || error?.message || 'Something went wrong.';
};

// What the poller compares between checks: a round's status and whether scoring is locked.
const roundSnapshot = (rounds) => {
  const snapshot = {};
  rounds.forEach((r) => { snapshot[r.id] = { name: r.name, status: r.status, locked: !!r.is_locked }; });
  return snapshot;
};

// Submission is tracked per round: a contestant fully scored in one round still needs scores in the next.
const submittedKey = (roundId, contestantId) => `${roundId}:${contestantId}`;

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


// Whether a contestant belongs to a division tab, matched by the division's name or id.
function inDivision(contestant, division, divisions) {
  const cat = (contestant.category || '').toLowerCase();
  const target = division.toLowerCase();
  return cat === target || divisions.some((d) => (d.id?.toLowerCase() === target || d.name?.toLowerCase() === target) && (cat === d.id?.toLowerCase() || cat === d.name?.toLowerCase()));
}

const TOUR = [
  { title: 'Pick the round', text: 'The cards at the top are your rounds. A red dot means the round is live and open for scoring.' },
  { title: 'Score each contestant', text: 'Choose a contestant on the left and give a score for every criterion. Decimals like 8.5 are fine.' },
  { title: 'Submit', text: 'Press Submit score. You can still change it while the round is live; it becomes final when the organizer completes the round.' },
];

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
  const [reviewOpen, setReviewOpen] = useState(false);
  const [tourStep, setTourStep] = useState(null);
  const [photoOpen, setPhotoOpen] = useState(false);

  // NEW: Selected contestant for single-view scoring
  const [selectedContestantId, setSelectedContestantId] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('All'); // 'All' | 'Pending' | 'Scored'
  const [divisionFilter, setDivisionFilter] = useState('All'); // 'All' | 'Male' | 'Female'
  const [switchConfirmModal, setSwitchConfirmModal] = useState(null); // { nextId, name }
  const [contestantFeedback, setContestantFeedback] = useState({}); // Keyed by contestantId
  const [lastAutoSave, setLastAutoSave] = useState(null);
  const [activeBranding, setActiveBranding] = useState(null);
  const [isWideBanner, setIsWideBanner] = useState(false);
  const [localTheme, setLocalTheme] = useState('dark');
  const [submittedIds, setSubmittedIds] = useState(new Set());
  const [isSidebarOpen, setIsSidebarOpen] = useState(false); // Mobile sidebar toggle
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false); // User profile dropdown
  const [showLogoutModal, setShowLogoutModal] = useState(false); // Logout confirmation modal
  const profileMenuRef = useRef(null);

  // Dynamic divisions
  const effectiveDivisions = useMemo(() => getEffectiveDivisions(activeBranding), [activeBranding]);

  // Close profile dropdown when clicking outside or pressing Escape
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target)) {
        setIsProfileMenuOpen(false);
      }
    };
    const handleEscape = (event) => {
      if (event.key === 'Escape') {
        setIsProfileMenuOpen(false);
        setShowLogoutModal(false);
      }
    };
    if (isProfileMenuOpen || showLogoutModal) {
      document.addEventListener('mousedown', handleClickOutside);
      document.addEventListener('keydown', handleEscape);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [isProfileMenuOpen, showLogoutModal]);

  // Synchronize division filter with active branding event division mode
  useEffect(() => {
    const divs = getEffectiveDivisions(activeBranding);
    if (divs.length === 1) {
      setDivisionFilter(divs[0].name);
    } else {
      setDivisionFilter('All');
    }
  }, [activeBranding]);

  // Auto-detect if event_logo is a wide horizontal banner (aspect ratio >= 1.8, e.g. 640x160)
  useEffect(() => {
    if (activeBranding?.event_logo) {
      const img = new Image();
      img.src = activeBranding.event_logo;
      const checkRatio = () => {
        if (img.naturalWidth && img.naturalHeight) {
          setIsWideBanner((img.naturalWidth / img.naturalHeight) >= 1.8);
        }
      };
      if (img.complete && img.naturalWidth) {
        checkRatio();
      } else {
        img.onload = checkRatio;
      }
    } else {
      setIsWideBanner(false);
    }
  }, [activeBranding?.event_logo]);

  // In-app toast notification (replaces browser alert())
  const [toast, setToast] = useState(null); // { message, type: 'success'|'warning'|'error'|'draft'|'info', title, id }
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message, type = 'success', title = null) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, type, title, id: Date.now() });
    toastTimerRef.current = setTimeout(() => setToast(null), 3600);
  }, []);

  // Offline queue management
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queueStatus, setQueueStatus] = useState({ pendingCount: 0, failedCount: 0, totalCount: 0 });
  const offlineQueueRef = useRef(null);
  const autoSaveTimerRef = useRef(null);

  // Real-time round status polling
  const roundStatusRef = useRef({}); // { [roundId]: { status, locked } } — last known round states
  const pollIntervalRef = useRef(null);
  const accessKeyRef = useRef('');  // stable ref so polling closure always has the latest key

  // Mouse swipe / drag-to-scroll for timeline cards
  const timelineCardsRef = useRef(null);
  const isDraggingRoundsRef = useRef(false);
  const startXRoundsRef = useRef(0);
  const scrollLeftRoundsRef = useRef(0);
  const hasDraggedRoundsRef = useRef(false);
  const [isDraggingRounds, setIsDraggingRounds] = useState(false);

  useEffect(() => {
    const container = timelineCardsRef.current;
    if (!container) return;

    const handleMouseDown = (e) => {
      if (e.button !== 0) return;
      isDraggingRoundsRef.current = true;
      hasDraggedRoundsRef.current = false;
      startXRoundsRef.current = e.pageX - container.offsetLeft;
      scrollLeftRoundsRef.current = container.scrollLeft;
      setIsDraggingRounds(true);
    };

    const handleMouseMove = (e) => {
      if (!isDraggingRoundsRef.current) return;
      e.preventDefault();
      const x = e.pageX - container.offsetLeft;
      const walk = (x - startXRoundsRef.current) * 1.2;
      if (Math.abs(walk) > 4) {
        hasDraggedRoundsRef.current = true;
      }
      container.scrollLeft = scrollLeftRoundsRef.current - walk;
    };

    const handleMouseUp = () => {
      if (isDraggingRoundsRef.current) {
        isDraggingRoundsRef.current = false;
        setIsDraggingRounds(false);
        setTimeout(() => {
          hasDraggedRoundsRef.current = false;
        }, 50);
      }
    };

    const handleWheel = (e) => {
      if (e.deltaY !== 0 && Math.abs(e.deltaX) < Math.abs(e.deltaY)) {
        e.preventDefault();
        container.scrollLeft += e.deltaY;
      }
    };

    container.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    container.addEventListener('wheel', handleWheel, { passive: false });

    return () => {
      container.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      container.removeEventListener('wheel', handleWheel);
    };
  }, [authenticated, rounds]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    try {
      const response = await judgeAPI.verifyAccessKey(accessKey);
      setJudge(response.data);
      setAuthenticated(true);
      accessKeyRef.current = accessKey;
      localStorage.setItem('judgeAccessKey', accessKey);
      fetchData(accessKey);
    } catch (err) {
      const status = err.response?.status;
      if (status === 401) {
        setError('Invalid access key. Please check your key and try again.');
      } else if (status === 400) {
        setError('Access key is required.');
      } else if (status === 403 || status === 429) {
        // Pending or declined accounts, and too many wrong keys: the server says which.
        setError(serverMessage(err));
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
        // Stay on the judge's round across refreshes; otherwise open on the first Live round.
        setSelectedRound((current) =>
          roundsData.some((r) => r.id === current)
            ? current
            : (roundsData.find((r) => r.status === 'Live') || roundsData[0]).id,
        );
        await fetchContestantsForRound(key);
      } else {
        const contestantsRes = await judgeAPI.getContestants(key);
        setContestants(contestantsRes.data || []);
      }

      setExistingScores(scoresRes.data || []);

      const scoresMap = {};
      const feedbackMap = {};
      const alreadySubmitted = new Set();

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

      // A contestant is submitted in a round once every criterion of that round has a saved score.
      const allCriteria = criteriaRes.data || [];
      const scoredContestantIds = new Set((scoresRes.data || []).map((s) => s.contestant_id));
      roundsData.forEach((round) => {
        const roundCriteria = allCriteria.filter((c) => c.round_id === round.id);
        if (roundCriteria.length === 0) return;
        scoredContestantIds.forEach((contestantId) => {
          if (roundCriteria.every((c) => scoresMap[`${contestantId}-${c.id}`]?.score !== undefined)) {
            alreadySubmitted.add(submittedKey(round.id, contestantId));
          }
        });
      });

      setScores(scoresMap);
      setContestantFeedback(feedbackMap);
      setSubmittedIds(alreadySubmitted);

      // Seed the round status ref so the first poll doesn't fire false positives
      roundStatusRef.current = roundSnapshot(roundsData);
    } catch (error) {
      showToast('Error fetching data: ' + error.message, 'error');
    }
  };

  // Judges get every Active contestant; a cut takes effect when the organizer sets the others to
  // Eliminated or Withdrawn.
  const fetchContestantsForRound = async (key) => {
    try {
      const contestantsRes = await judgeAPI.getContestants(key);
      const data = contestantsRes.data || [];
      setContestants(data);
      // Auto-select first contestant if none selected
      if (data.length > 0 && !selectedContestantId) {
        setSelectedContestantId(data[0].id);
      }
    } catch (error) {
      showToast('Error fetching contestants: ' + error.message, 'error');
    }
  };

  // Signs the judge out when the server no longer accepts their key (the organizer issued a new
  // one, or declined them). Polling with a rejected key would also count as failed sign-ins.
  const endSession = useCallback((message) => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current);
      pollIntervalRef.current = null;
    }
    accessKeyRef.current = '';
    setAuthenticated(false);
    setAccessKey('');
    setJudge(null);
    localStorage.removeItem('judgeAccessKey');
    setError(message);
  }, []);

  // ─── Real-time round status poller (every 3 s after login) ─────────────────
  //  Handles ALL status transitions: Upcoming → Live → Completed, rounds that open or close for
  //  this judge, and scoring being locked or unlocked.
  const pollRoundStatus = useCallback(async () => {
    const key = accessKeyRef.current;
    if (!key) return;
    // Scores saved while the server was unreachable are retried here too: the browser only fires
    // `online` when the device itself reconnects, not when the server comes back.
    if (navigator.onLine && offlineQueueRef.current?.getQueueSize() > 0) {
      syncOfflineQueue();
    }
    try {
      const res = await judgeAPI.getRounds(key);
      const freshRounds = res.data || [];

      const prev = roundStatusRef.current;
      const next = roundSnapshot(freshRounds);
      const messages = [];

      Object.entries(next).forEach(([id, round]) => {
        const before = prev[id];
        if (!before) {
          // Upcoming rounds aren't sent to judges, so a round that just opened shows up as new.
          if (round.status === 'Live') messages.push([`🔴 LIVE — Round "${round.name}" is now open for scoring.`, 'success']);
          else messages.push([`Round "${round.name}" is now available.`, 'success']);
          return;
        }
        if (before.status !== round.status) {
          switch (round.status) {
            case 'Live':
              messages.push([`🔴 LIVE — Round "${round.name}" is now in progress!`, 'success']);
              break;
            case 'Completed':
              messages.push([`🏁 COMPLETED — Round "${round.name}" has ended. Scores are locked.`, 'warning']);
              break;
            default:
              messages.push([`🔄 Round "${round.name}" status changed to ${round.status}.`, 'success']);
          }
        } else if (before.locked !== round.locked) {
          messages.push(round.locked
            ? [`🔒 Scoring for "${round.name}" has been locked by the organizer.`, 'warning']
            : [`🔓 Scoring for "${round.name}" is open again.`, 'success']);
        }
      });
      Object.entries(prev).forEach(([id, round]) => {
        if (!next[id]) messages.push([`Round "${round.name}" is no longer available.`, 'warning']);
      });

      roundStatusRef.current = next;

      if (messages.length === 0) return; // nothing changed — bail out silently

      // Always update the timeline cards immediately so the UI reflects new statuses
      setRounds(freshRounds);
      messages.forEach(([text, type]) => showToast(text, type));

      // Full data refresh so criteria, contestants, and scores stay in sync
      await fetchData(key);
    } catch (error) {
      const status = error?.response?.status;
      if (status === 401) {
        endSession('Your access key was changed by the organizer. Sign in with your new key.');
      } else if (status === 403) {
        endSession(serverMessage(error, 'Your access has been removed by the organizer.'));
      }
      // Anything else is a network blip, which should not disrupt the judge.
    }
  }, [showToast, endSession]); // fetchData is defined in outer scope and stable via closure

  useEffect(() => {
    const applyBranding = (branding) => {
      if (!branding) return;
      const root = document.documentElement;

      // Apply Theme
      if (branding.theme) {
        document.body.setAttribute('data-theme', branding.theme);
        setLocalTheme(branding.theme);
      } else {
        document.body.setAttribute('data-theme', 'dark');
        setLocalTheme('dark');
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

    // Live updates from the server: branding changes on every device, and round changes arrive
    // without waiting for the next poll. The browser reconnects on its own after a drop.
    let liveEvents;
    if (window.EventSource) {
      liveEvents = new EventSource(`${API_BASE_URL}/sse/stream`);
      liveEvents.addEventListener('branding_updated', fetchBranding);
      liveEvents.addEventListener('round_status_changed', () => pollRef.current());
      liveEvents.addEventListener('data_replaced', () => {
        fetchBranding();
        if (accessKeyRef.current) fetchData(accessKeyRef.current);
        pollRef.current();
      });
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

    // QR sign-in links carry the key in the fragment (/judge#key=…), which browsers never send to
    // the server, so it stays out of server and proxy logs. Links made before that used ?key=…, so
    // that still works. Either way the key is stripped from the address bar so it doesn't linger.
    const fragment = new URLSearchParams(window.location.hash.replace(/^#/, ''));
    const urlKey = fragment.get('key') || new URLSearchParams(window.location.search).get('key');
    if (urlKey) {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('key');
      fragment.delete('key');
      const rest = fragment.toString();
      window.history.replaceState(window.history.state, '', cleanUrl.pathname + cleanUrl.search + (rest ? `#${rest}` : ''));
    }
    const savedKey = urlKey || localStorage.getItem('judgeAccessKey');
    if (savedKey) {
      setAccessKey(savedKey);
      accessKeyRef.current = savedKey;
      judgeAPI.verifyAccessKey(savedKey)
        .then((response) => {
          if (urlKey) localStorage.setItem('judgeAccessKey', urlKey);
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
      if (liveEvents) liveEvents.close();
    };
  }, []);

  // The live-update listener is set up once, so it calls the poller through a ref.
  const pollRef = useRef(pollRoundStatus);
  useEffect(() => {
    pollRef.current = pollRoundStatus;
  }, [pollRoundStatus]);

  // ─── Start/stop the round-status poller whenever auth state changes ─────────
  useEffect(() => {
    if (!authenticated) {
      // Clear the poll if the judge logs out
      if (pollIntervalRef.current) {
        clearInterval(pollIntervalRef.current);
        pollIntervalRef.current = null;
      }
      return;
    }
    // Start polling every 3 seconds
    pollIntervalRef.current = setInterval(pollRoundStatus, 3000);
    return () => {
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
    };
  }, [authenticated, pollRoundStatus]);

  // Keep accessKeyRef in sync with accessKey state
  useEffect(() => {
    accessKeyRef.current = accessKey;
  }, [accessKey]);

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

  const toggleTheme = () => {
    const newTheme = localTheme === 'light' ? 'dark' : 'light';
    setLocalTheme(newTheme);
    document.body.setAttribute('data-theme', newTheme);
  };

  const handleScoreChange = (contestantId, criteriaId, field, value) => {
    const scoreKey = `${contestantId}-${criteriaId}`;
    setScores((prev) => ({
      ...prev,
      [scoreKey]: {
        ...prev[scoreKey],
        [field]: value,
      },
    }));
    // Remove from submitted when edited
    setSubmittedIds(prev => {
      const newSet = new Set(prev);
      newSet.delete(submittedKey(selectedRound, contestantId));
      return newSet;
    });
    setLastAutoSave(new Date());
  };

  const handleSliderChange = (contestantId, criteriaId, value) => {
    handleScoreChange(contestantId, criteriaId, 'score', value);
  };

  const handleSaveDraft = () => {
    if (!selectedContestant || isReadOnly) return;
    setLastAutoSave(new Date());

    const num = selectedContestant.pageant_number || selectedContestant.id;
    const contestantLabel = num
      ? `#${String(num).padStart(2, '0')} ${selectedContestant.name}`
      : selectedContestant.name || 'Candidate';

    showToast(`Draft scores for ${contestantLabel} saved securely.`, 'draft', 'Draft Saved');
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

    const missing = contestantScores.filter(s => s.score === undefined || s.score === '').map(s => s.criteriaName);
    if (missing.length > 0) {
      showToast(`Score every criterion before submitting. Missing: ${missing.join(', ')}.`, 'warning');
      return;
    }

    setConfirmModal({
      contestantId: contestant.id,
      contestantName: contestant.name,
      contestantNumber: contestant.pageant_number,
      scores: contestantScores
    });
  };

  // Also runs from listeners and the poller set up on mount, so it reads the key from the ref:
  // the `accessKey` state in those closures is the empty value from the first render.
  const syncOfflineQueue = async () => {
    const key = accessKeyRef.current;
    if (!offlineQueueRef.current || !key) return;

    const syncFunction = async (scoreData) => {
      // Each saved score goes up under the judge who entered it, even if someone else is signed in now.
      const scoreKey = scoreData.accessKey || key;
      if (scoreData.scoreId) {
        await judgeAPI.updateScore(scoreKey, scoreData.scoreId, scoreData.payload);
      } else {
        await judgeAPI.submitScore(scoreKey, scoreData.payload);
      }
    };

    const result = await offlineQueueRef.current.syncQueue(syncFunction);

    if (result.synced > 0) {
      showToast(`${result.synced} saved score${result.synced === 1 ? '' : 's'} uploaded.`, 'success', 'Back Online');
      try {
        const scoresRes = await judgeAPI.getScores(key);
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
          showToast(`Score for "${scoreInfo.criteriaName}" cannot exceed ${scoreInfo.maxScore}`, 'error');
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
              criteriaId: scoreInfo.criteriaId,
              accessKey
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
        showToast(`Scores saved locally (${queueSize} pending sync). Will upload when back online.`, 'warning');
      } else {
        showToast('Scores submitted successfully! ✓', 'success');
      }

      // Mark as submitted
      setSubmittedIds(prev => new Set(prev).add(submittedKey(selectedRound, contestantId)));

      setConfirmModal(null);

      // Move to next contestant
      moveToNextContestant();
    } catch (error) {
      showToast('Scores not saved: ' + serverMessage(error), 'error');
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
  const isRoundLocked = Boolean(currentRound?.is_locked);
  const isReadOnly = Boolean(currentRound && (currentRound.status === 'Completed' || isRoundLocked));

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
    // If progress is complete AND (it was submitted OR the whole round is completed), show as Scored
    if (progress.percent === 100 && (submittedIds.has(submittedKey(selectedRound, contestantId)) || isReadOnly)) return 'scored';
    if (progress.percent > 0) return 'judging';
    return 'pending';
  }, [getContestantProgress, submittedIds, selectedRound, isReadOnly]);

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

  const contests = useMemo(() => contestDivisions(rounds), [rounds]);
  const roundContestants = useMemo(
    () => (currentRound ? contestants.filter((c) => acceptsContestant(currentRound, c, contests)) : contestants),
    [contestants, currentRound, contests],
  );

  // Filter contestants by division, search & status
  const filteredContestants = useMemo(() => {
    let list = roundContestants;
    if (effectiveDivisions.length === 1) {
      const singleDiv = effectiveDivisions[0];
      const sName = singleDiv.name.toLowerCase();
      const sId = (singleDiv.id || '').toLowerCase();
      list = list.filter(c => {
        const cat = (c.category || '').toLowerCase();
        return cat === sName || cat === sId || !c.category;
      });
    } else if (divisionFilter !== 'All') {
      const target = divisionFilter.toLowerCase();
      list = list.filter(c => {
        const cat = (c.category || '').toLowerCase();
        return cat === target || effectiveDivisions.some(d => (d.id?.toLowerCase() === target || d.name?.toLowerCase() === target) && (cat === d.id?.toLowerCase() || cat === d.name?.toLowerCase()));
      });
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(c =>
        c.name.toLowerCase().includes(q) ||
        (c.pageant_number && c.pageant_number.toString().includes(q)) ||
        (c.description && c.description.toLowerCase().includes(q))
      );
    }

    if (statusFilter !== 'All') {
      list = list.filter(c => {
        const status = getContestantStatus(c.id);
        if (statusFilter === 'Scored') {
          return status === 'scored';
        } else if (statusFilter === 'Pending') {
          return status === 'pending' || status === 'judging';
        }
        return true;
      });
    }

    return list;
  }, [roundContestants, currentRound, searchQuery, statusFilter, divisionFilter, effectiveDivisions, getContestantStatus]);

  // Keep selected contestant in sync with filtered list
  useEffect(() => {
    if (filteredContestants.length > 0) {
      const exists = filteredContestants.some(c => c.id === selectedContestantId);
      if (!exists) {
        setSelectedContestantId(filteredContestants[0].id);
      }
    } else {
      setSelectedContestantId(null);
    }
  }, [filteredContestants, selectedContestantId]);

  // Selected contestant
  const selectedContestant = contestants.find(c => c.id === selectedContestantId);

  // First sign-in on this device: a three-step walkthrough.
  // The photo viewer belongs to one contestant: close it when the judge moves to another.
  useEffect(() => setPhotoOpen(false), [selectedContestantId]);

  useEffect(() => {
    if (!authenticated) return;
    try {
      if (!localStorage.getItem('judgeTourSeen')) setTourStep(0);
    } catch {
      // storage blocked: skip the walkthrough
    }
  }, [authenticated]);
  const finishTour = () => {
    setTourStep(null);
    try {
      localStorage.setItem('judgeTourSeen', '1');
    } catch {
      // storage blocked: it shows again next time
    }
  };

  // Keep the screen on while signed in; the browser drops the lock when the tab is hidden.
  useEffect(() => {
    if (!authenticated || !navigator.wakeLock) return undefined;
    let lock = null;
    let released = false;
    const request = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (released) lock.release();
      } catch {
        // not allowed (battery saver, no HTTPS): the screen just follows the device setting
      }
    };
    request();
    document.addEventListener('visibilitychange', request);
    return () => {
      released = true;
      document.removeEventListener('visibilitychange', request);
      lock?.release().catch(() => {});
    };
  }, [authenticated]);
  // The round bar follows the division tab: "All" shows every round, a division shows the rounds
  // that have at least one contestant of that division entered.
  const roundsForDivision = useCallback(
    (division) => {
      if (division === 'All' || effectiveDivisions.length <= 1) return rounds;
      const members = contestants.filter((c) => inDivision(c, division, effectiveDivisions));
      const own = rounds.filter((r) => members.some((c) => acceptsContestant(r, c, contests)));
      return own.length ? own : rounds;
    },
    [rounds, contestants, contests, effectiveDivisions],
  );
  const visibleRounds = useMemo(() => roundsForDivision(divisionFilter), [roundsForDivision, divisionFilter]);

  // The round that choosing a division shows: the current one if that division is in it, otherwise
  // the division's first live round (the first one if none is live).
  const roundForDivision = useCallback(
    (division) => {
      const shown = roundsForDivision(division);
      if (!shown.length || shown.some((r) => r.id === selectedRound)) return currentRound;
      return shown.find((r) => r.status === 'Live') || shown[0];
    },
    [roundsForDivision, selectedRound, currentRound],
  );

  // The count on each division chip is what choosing it would list, so it doesn't drop to 0 just
  // because another division's round is open. "All" is the current round, like the list below.
  const divisionCounts = useMemo(() => {
    const out = { All: roundContestants.length };
    effectiveDivisions.forEach((d) => {
      const round = roundForDivision(d.name);
      out[d.name] = round
        ? contestants.filter((c) => acceptsContestant(round, c, contests) && inDivision(c, d.name, effectiveDivisions)).length
        : 0;
    });
    return out;
  }, [roundContestants, contestants, contests, effectiveDivisions, roundForDivision]);

  // "My scores" rows: the tab's division only, or on "All" one group per division, since
  // contestant numbers restart in each division.
  const reviewGroups = useMemo(() => {
    const byNumber = (list) => [...list].sort((a, b) => (Number(a.pageant_number) || 0) - (Number(b.pageant_number) || 0));
    if (effectiveDivisions.length <= 1) return [{ name: 'All', rows: byNumber(roundContestants) }];
    if (divisionFilter !== 'All') {
      return [{ name: divisionFilter, rows: byNumber(roundContestants.filter((c) => inDivision(c, divisionFilter, effectiveDivisions))) }];
    }
    const groups = effectiveDivisions.map((d) => ({
      name: d.name,
      heading: true,
      rows: byNumber(roundContestants.filter((c) => inDivision(c, d.name, effectiveDivisions))),
    }));
    const other = roundContestants.filter((c) => !effectiveDivisions.some((d) => inDivision(c, d.name, effectiveDivisions)));
    groups.push({ name: 'Other', heading: true, rows: byNumber(other) });
    return groups.filter((g) => g.rows.length > 0);
  }, [roundContestants, divisionFilter, effectiveDivisions]);

  // Saved scores per round: a contestant counts once every criterion of the round has been sent.
  const roundProgress = useMemo(() => {
    const out = {};
    rounds.forEach((round) => {
      const crit = criteria.filter((c) => c.round_id === round.id);
      // Counted within the division tab, so the card matches the list beside it.
      const entrants = contestants.filter(
        (c) =>
          acceptsContestant(round, c, contests) &&
          (divisionFilter === 'All' || effectiveDivisions.length <= 1 || inDivision(c, divisionFilter, effectiveDivisions)),
      );
      const done = crit.length
        ? entrants.filter((c) => crit.every((k) => scores[`${c.id}-${k.id}`]?.id)).length
        : 0;
      out[round.id] = { done, total: crit.length ? entrants.length : 0 };
    });
    return out;
  }, [rounds, criteria, contestants, contests, scores, divisionFilter, effectiveDivisions]);

  // Contestant navigation computations
  const currentIdx = filteredContestants.findIndex(c => c.id === selectedContestantId);
  const isFirstContestant = currentIdx <= 0;
  const isLastContestant = currentIdx === -1 || currentIdx >= filteredContestants.length - 1;

  const handleDivisionChange = (newDivision) => {
    setDivisionFilter(newDivision);
    const target = roundForDivision(newDivision);
    if (target && target.id !== selectedRound) {
      setSelectedRound(target.id);
      fetchContestantsForRound(accessKey);
    }
  };

  const changeContestantSafely = (nextId) => {
    if (nextId === selectedContestantId) return;

    if (selectedContestantId) {
      const progress = getContestantProgress(selectedContestantId);
      const isSubmitted = submittedIds.has(submittedKey(selectedRound, selectedContestantId));

      if (progress.percent > 0 && !isSubmitted && !isReadOnly) {
        const nextContestant = contestants.find(c => c.id === nextId);
        setSwitchConfirmModal({
          nextId,
          name: nextContestant ? nextContestant.name : 'Next Candidate'
        });
        return;
      }
    }

    setSelectedContestantId(nextId);
  };

  const handlePrevContestant = () => {
    if (!isFirstContestant) {
      changeContestantSafely(filteredContestants[currentIdx - 1].id);
    }
  };

  const handleNextContestant = () => {
    if (!isLastContestant) {
      changeContestantSafely(filteredContestants[currentIdx + 1].id);
    }
  };

  // Overall judging progress (scoped to active category mode)
  const overallProgress = useMemo(() => {
    let pool = roundContestants;
    if (effectiveDivisions.length === 1) {
      const singleDiv = effectiveDivisions[0];
      const sName = singleDiv.name.toLowerCase();
      const sId = (singleDiv.id || '').toLowerCase();
      pool = pool.filter(c => {
        const cat = (c.category || '').toLowerCase();
        return cat === sName || cat === sId || !c.category;
      });
    }
    if (pool.length === 0) return { scored: 0, total: 0 };
    let scored = 0;
    pool.forEach(c => {
      if (getContestantProgress(c.id).percent === 100) scored++;
    });
    return { scored, total: pool.length };
  }, [roundContestants, currentRound, effectiveDivisions, getContestantProgress]);

  // Live counts for status tabs (respecting active division & mode)
  const statusCounts = useMemo(() => {
    let pool = roundContestants;
    if (effectiveDivisions.length === 1) {
      const singleDiv = effectiveDivisions[0];
      const sName = singleDiv.name.toLowerCase();
      const sId = (singleDiv.id || '').toLowerCase();
      pool = pool.filter(c => {
        const cat = (c.category || '').toLowerCase();
        return cat === sName || cat === sId || !c.category;
      });
    } else if (divisionFilter !== 'All') {
      const target = divisionFilter.toLowerCase();
      pool = pool.filter(c => {
        const cat = (c.category || '').toLowerCase();
        return cat === target || effectiveDivisions.some(d => (d.id?.toLowerCase() === target || d.name?.toLowerCase() === target) && (cat === d.id?.toLowerCase() || cat === d.name?.toLowerCase()));
      });
    }
    let scored = 0;
    pool.forEach(c => {
      if (getContestantStatus(c.id) === 'scored') scored++;
    });
    return {
      total: pool.length,
      scored,
      pending: pool.length - scored
    };
  }, [roundContestants, currentRound, divisionFilter, effectiveDivisions, getContestantStatus]);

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
        <div className="login-particles">
          {[...Array(20)].map((_, i) => (
            <div key={i} className="particle" />
          ))}
        </div>

        <div className="login-card">
          <div className="login-logo-container">
            {activeBranding?.event_logo ? (
              <img src={activeBranding.event_logo} alt="Event Logo" className="login-brand-img" />
            ) : (
              <span className="brand-icon-big">M</span>
            )}
          </div>
          <h2>Judge Portal</h2>
          <p className="login-subtitle">Secure Tabulation Access</p>

          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Access Key</label>
              <div className="input-icon-wrapper">
                <span className="input-faded-icon">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3m-3-3l2.5-2.5" />
                  </svg>
                </span>
                <input
                  type="text"
                  value={accessKey}
                  onChange={(e) => setAccessKey(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
            </div>
            {error && <div className="error-message">{error}</div>}
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Authenticating...' : 'Enter Dashboard'}
            </button>
          </form>

          <div className="login-footer">
            {/* Only claim what is true: encryption depends on how the event is served. */}
            {window.location.protocol === 'https:' && (
              <>
                <span className="secure-badge">🔒 Encrypted connection</span>
                <br />
              </>
            )}
            Powered by <strong>ARIHU Tabulation Solutions</strong>
          </div>
        </div>
      </div>
    );
  }

  // ═══════════════════════════════════════
  //  MAIN DASHBOARD
  // ═══════════════════════════════════════

  return (
    <>
      <div className={`layout-grid ${isSidebarOpen ? 'sidebar-open' : ''}`}>
        {/* MOBILE OVERLAY */}
        <div
          className="mobile-overlay-shade"
          onClick={() => setIsSidebarOpen(false)}
        />

        {/* ───── LEFT COLUMN ───── */}
        <div className={`col-left ${isSidebarOpen ? 'show' : ''}`}>
          {/* MOBILE CLOSE BUTTON */}
          <button className="mobile-close-sidebar" onClick={() => setIsSidebarOpen(false)}>
            ✕
          </button>
          {/* BRAND IDENTITY BLOCK */}
          <div className={`brand-card ${isWideBanner ? 'is-banner-mode' : ''}`}>
            {isWideBanner && activeBranding?.event_logo ? (
              <div className="brand-full-banner">
                <img
                  src={activeBranding.event_logo}
                  alt={activeBranding.event_name || 'Event Banner'}
                  className="brand-banner-img"
                />
              </div>
            ) : (
              <>
                {/* The Logo Box */}
                <div className="brand-logo-frame">
                  {activeBranding?.event_logo ? (
                    <img
                      src={activeBranding.event_logo}
                      alt={activeBranding.event_name || 'Event Logo'}
                      className="brand-logo-img"
                    />
                  ) : (
                    <div className="brand-logo-fallback">👑</div>
                  )}
                </div>

                {/* The Two Lines (Event Name & Subtitle) */}
                <div className="brand-text-lockup">
                  <h2 className="brand-event-name" title={activeBranding?.event_name || 'MISS UNIVERSE'}>
                    {activeBranding?.event_name || 'MISS UNIVERSE'}
                  </h2>
                  <p className="brand-event-subtitle">
                    {activeBranding?.projector_subtitle || 'Official Pageant Tabulation'}
                  </p>
                </div>
              </>
            )}
          </div>

          {/* CONTESTANTS PANEL */}
          <div className="contestants-panel">
            <div className="contestants-header">
              <h3>Contestants</h3>
              <span className="total-badge">
                {overallProgress.scored} / {overallProgress.total} Scored
              </span>
            </div>
            <button type="button" className="my-scores-btn" onClick={() => setReviewOpen(true)} disabled={!currentRound}>
              My scores for this round
            </button>

            <div className="contestant-search">
              <span className="search-icon">⚲</span>
              <input
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
            </div>

            {/* DIVISION CHIPS: wrap to as many lines as there are divisions */}
            {effectiveDivisions.length > 1 && (
              <div className="division-filter">
                <span className="division-filter-label" id="division-filter-label">Division</span>
                <div className="division-filter-tabs" role="radiogroup" aria-labelledby="division-filter-label">
                  {[{ name: 'All', key: 'All', all: true }, ...effectiveDivisions].map((div) => {
                    const isActive = div.all
                      ? divisionFilter === 'All'
                      : divisionFilter.toLowerCase() === div.name.toLowerCase() || divisionFilter.toLowerCase() === (div.id || '').toLowerCase();
                    const count = divisionCounts[div.all ? 'All' : div.name] || 0;
                    return (
                      <button
                        key={div.key || div.id || div.name}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        title={div.name}
                        className={`division-filter-tab ${isActive ? 'active' : ''} ${count === 0 ? 'is-empty' : ''}`}
                        onClick={() => handleDivisionChange(div.name)}
                      >
                        {!div.all && (
                          <span className="division-chip-icon" aria-hidden="true" style={div.color ? { '--chip-color': div.color } : undefined}>
                            {div.icon || '●'}
                          </span>
                        )}
                        <span className="division-chip-label">{div.name}</span>
                        <span className="status-tab-count">{count}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* STATUS WORKFLOW FILTER TABS */}
            <div className="status-filter-tabs">
              <button
                className={`status-filter-tab ${statusFilter === 'All' ? 'active' : ''}`}
                onClick={() => setStatusFilter('All')}
              >
                <span>All</span>
                <span className="status-tab-count">{statusCounts.total}</span>
              </button>
              <button
                className={`status-filter-tab pending ${statusFilter === 'Pending' ? 'active' : ''}`}
                onClick={() => setStatusFilter('Pending')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="status-tab-icon">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
                <span>Pending</span>
                <span className="status-tab-count pending-count">{statusCounts.pending}</span>
              </button>
              <button
                className={`status-filter-tab scored ${statusFilter === 'Scored' ? 'active' : ''}`}
                onClick={() => setStatusFilter('Scored')}
              >
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="status-tab-icon">
                  <polyline points="20 6 9 17 4 12" />
                </svg>
                <span>Scored</span>
                <span className="status-tab-count scored-count">{statusCounts.scored}</span>
              </button>
            </div>

            <div className="contestants-grid">
              {filteredContestants.map((contestant) => {
                const status = getContestantStatus(contestant.id);
                const isActive = contestant.id === selectedContestantId;
                const formattedNum = contestant.pageant_number
                  ? `#${String(contestant.pageant_number).padStart(2, '0')}`
                  : '?';

                return (
                  <div
                    key={contestant.id}
                    className={`contestant-card ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      changeContestantSafely(contestant.id);
                      if (window.innerWidth <= 1024) {
                        setIsSidebarOpen(false);
                      }
                    }}
                  >
                    <div className="c-card-avatar">
                      <span className="c-card-badge">{formattedNum}</span>
                      {contestant.image_url ? (
                        <img src={contestant.image_url} alt={contestant.name} />
                      ) : (
                        <div className="c-placeholder">
                          {getCategoryBadge(contestant.category, effectiveDivisions).icon || '👤'}
                        </div>
                      )}
                    </div>
                    <div className="c-card-content">
                      <div className="c-card-top-row">
                        <div className="c-card-name" title={contestant.name}>{contestant.name}</div>
                        {status === 'scored' ? (
                          <span className="c-status-pill scored">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="20 6 9 17 4 12" />
                            </svg>
                            <span>Scored</span>
                          </span>
                        ) : (
                          <span className="c-status-pill pending">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <circle cx="12" cy="12" r="10" />
                              <polyline points="12 6 12 12 16 14" />
                            </svg>
                            <span>Pending</span>
                          </span>
                        )}
                      </div>
                      {effectiveDivisions.length > 1 && contestant.category && (() => {
                        const badge = getCategoryBadge(contestant.category, effectiveDivisions);
                        return (
                          <div className="c-card-gender-row">
                            <span
                              className="c-card-gender-pill"
                              style={{
                                borderColor: badge.color || '#3b82f6',
                                color: badge.color || '#3b82f6',
                                background: `${badge.color || '#3b82f6'}18`
                              }}
                            >
                              <span>{badge.icon}</span>
                              <span>{badge.name}</span>
                            </span>
                          </div>
                        );
                      })()}
                      <div className="c-card-location">{contestant.location || 'Manila'}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ───── MAIN AREA ───── */}
        <div className="col-main">
          {/* TOP HEADER */}
          <div className="top-header">
            <button className="mobile-hamburger" onClick={() => setIsSidebarOpen(true)}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="3" y1="12" x2="21" y2="12"></line>
                <line x1="3" y1="6" x2="21" y2="6"></line>
                <line x1="3" y1="18" x2="21" y2="18"></line>
              </svg>
              <span>Contestants</span>
            </button>
            <div className="timeline-section">
              <div className="timeline-title-row">
                <div className="t-label">ACTIVE SESSION</div>
                <div className="t-name-row">
                  <div className="t-name">{currentRound ? currentRound.name : 'Scoring Session'}</div>
                  <div className={`sync-live ${isOnline ? 'online' : 'offline'}`}>
                    <span className="sync-dot"></span>
                    {isOnline ? 'Live' : 'Offline'}
                    {queueStatus.totalCount > 0 && <span className="queue-count">({queueStatus.totalCount})</span>}
                  </div>
                </div>
              </div>

            </div>

            <div className="profile-section">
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

              {/* User Profile Card & Dropdown Menu (Image 2 Design) */}
              <div className="user-profile-menu-container" ref={profileMenuRef}>
                <button
                  type="button"
                  className={`user-profile-card-btn ${isProfileMenuOpen ? 'active' : ''}`}
                  onClick={() => setIsProfileMenuOpen(prev => !prev)}
                  aria-expanded={isProfileMenuOpen}
                  aria-haspopup="true"
                  title="Account details and options"
                >
                  <div className="upc-avatar">
                    {judge?.avatar_url || judge?.image_url ? (
                      <img src={judge.avatar_url || judge.image_url} alt={judge.name} />
                    ) : (
                      <span className="upc-initial">{judge?.name ? judge.name.charAt(0).toUpperCase() : 'J'}</span>
                    )}
                  </div>

                  <div className="upc-details">
                    <span className="upc-name">{judge?.name || 'Judge'}</span>
                    <span className="upc-subtitle">
                      {judge?.role || judge?.title || judge?.designation || 'Judge'}
                    </span>
                  </div>

                  <div className="upc-chevron">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="7 15 12 20 17 15" />
                      <polyline points="7 9 12 4 17 9" />
                    </svg>
                  </div>
                </button>

                {isProfileMenuOpen && (
                  <div className="user-profile-dropdown" role="menu">
                    <div className="upd-header">
                      <div className="upd-avatar">
                        {judge?.avatar_url || judge?.image_url ? (
                          <img src={judge.avatar_url || judge.image_url} alt={judge.name} />
                        ) : (
                          <span>{judge?.name ? judge.name.charAt(0).toUpperCase() : 'J'}</span>
                        )}
                      </div>
                      <div className="upd-info">
                        <div className="upd-name">{judge?.name || 'Judge'}</div>
                        <div className="upd-role-badge">{judge?.role || judge?.designation || 'Official Adjudicator'}</div>
                      </div>
                    </div>

                    <div className="upd-divider"></div>

                    <button
                      type="button"
                      className="upd-logout-btn"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        setShowLogoutModal(true);
                      }}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                        <polyline points="16 17 21 12 16 7" />
                        <line x1="21" y1="12" x2="9" y2="12" />
                      </svg>
                      <span>Sign Out</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ROUND NAVIGATION - Moved to top for better accessibility */}
          <div className="timeline-cards-container">
            <div
              ref={timelineCardsRef}
              className={`timeline-cards ${isDraggingRounds ? 'is-dragging' : ''}`}
            >
              {visibleRounds.map((round) => (
                <div
                  key={round.id}
                  className={`timeline-card ${selectedRound === round.id ? 'active' : ''} ${round.status === 'Completed' && selectedRound !== round.id ? 'completed' : ''}`}
                  onClick={() => {
                    if (hasDraggedRoundsRef.current) return;
                    setSelectedRound(round.id);
                    fetchContestantsForRound(accessKey);
                  }}
                >
                  {selectedRound === round.id ? (
                    <div className={`t-active-badge ${round.status === 'Completed' ? 'completed-active' : ''}`}>
                      {round.status === 'Completed' ? 'COMPLETED' : 'ACTIVE SESSION'}
                    </div>
                  ) : (
                    round.status === 'Completed' && <div className="t-completed-badge">COMPLETED</div>
                  )}
                  <div className="t-card-name">
                    {round.status === 'Live' && <span className="t-live-dot" aria-label="Live now" />}
                    {round.name}
                  </div>
                  {round.description && <div className="t-card-desc">{round.description}</div>}
                  {roundProgress[round.id]?.total > 0 && (
                    <div className="t-card-progress">
                      {roundProgress[round.id].done} / {roundProgress[round.id].total} scored
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* CONTENT AREA */}
          <div className="content-area">
            {/* CENTER COLUMN: Scoring */}
            <div className="score-center">

              {isReadOnly && (
                <div className="round-locked-banner">
                  <span className="rl-icon">🔒</span>
                  <span className="rl-text">
                    {currentRound?.status === 'Completed'
                      ? 'This round has ended. All scores are locked and read-only.'
                      : 'The organizer has locked scoring for this round. Scores are read-only.'}
                  </span>
                </div>
              )}

              {selectedContestant ? (
                <div className="contestant-active-area">
                  <div className="candidate-profile-banner">
                    <div className="cpb-avatar">
                      {selectedContestant.image_url ? (
                        <button
                          type="button"
                          className="cpb-avatar-btn"
                          onClick={() => setPhotoOpen(true)}
                          aria-label={`Enlarge photo of ${selectedContestant.name}`}
                        >
                          <img src={selectedContestant.image_url} alt="" />
                          <span className="cpb-zoom-badge" aria-hidden="true">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                              <circle cx="11" cy="11" r="7" />
                              <line x1="16.5" y1="16.5" x2="21" y2="21" />
                              <line x1="11" y1="8" x2="11" y2="14" />
                              <line x1="8" y1="11" x2="14" y2="11" />
                            </svg>
                          </span>
                        </button>
                      ) : (
                        <div className="cpb-placeholder">
                          {getCategoryBadge(selectedContestant.category, effectiveDivisions).icon || '👤'}
                        </div>
                      )}
                    </div>
                    <div className="cpb-info">
                      <div className="cpb-badge-row">
                        <span className="cpb-num-badge">
                          #{String(selectedContestant.pageant_number || selectedContestant.id || '1').padStart(2, '0')}
                        </span>
                        {selectedContestant.category && (() => {
                          const badge = getCategoryBadge(selectedContestant.category, effectiveDivisions);
                          return (
                            <span
                              className="cpb-division-badge"
                              style={{
                                borderColor: badge.color || '#3b82f6',
                                color: badge.color || '#3b82f6',
                                background: `${badge.color || '#3b82f6'}20`
                              }}
                            >
                              <span style={{ marginRight: '4px' }}>{badge.icon}</span>
                              <span>{badge.name} Division</span>
                            </span>
                          );
                        })()}
                      </div>
                      <h2 className="cpb-name">{selectedContestant.name}</h2>
                      <div className="cpb-meta-row">
                        {selectedContestant.age && (
                          <div className="cpb-meta-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="cpb-meta-icon">
                              <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                              <line x1="16" y1="2" x2="16" y2="6" />
                              <line x1="8" y1="2" x2="8" y2="6" />
                              <line x1="3" y1="10" x2="21" y2="10" />
                            </svg>
                            <span>
                              {String(selectedContestant.age).toLowerCase().includes('year')
                                ? selectedContestant.age
                                : `${selectedContestant.age} years old`}
                            </span>
                          </div>
                        )}
                        {selectedContestant.location && (
                          <div className="cpb-meta-item">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className="cpb-meta-icon">
                              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                              <circle cx="12" cy="10" r="3" />
                            </svg>
                            <span>{selectedContestant.location}</span>
                          </div>
                        )}
                        {selectedContestant.round_ids?.length > 0 && (
                          <div className="cpb-meta-item cpb-entered">
                            <span>Entered in: {rounds.filter((r) => acceptsContestant(r, selectedContestant, contests)).map((r) => r.name).join(', ')}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="score-input-section">
                    <h3 className="section-title">YOUR SCORE</h3>
                    {filteredCriteria.length === 0 ? (
                      <div className="scoring-empty-state"><p>No criteria defined.</p></div>
                    ) : (
                      filteredCriteria.map((criterion, idx) => {
                        const scoreKey = `${selectedContestant.id}-${criterion.id}`;
                        const scoreData = scores[scoreKey] || {};
                        const currentValue = scoreData.score !== undefined && scoreData.score !== '' ? parseFloat(scoreData.score) : 0;
                        const validationState = getValidationState(scoreData.score, criterion.max_score);

                        return (
                          <div key={criterion.id} className="criteria-block">
                            <div className="cr-top">
                              <div className="cr-info">
                                <div className="cr-name">{criterion.name}</div>
                                <div className="cr-desc">{criterion.description || 'Score this criterion based on performance.'}</div>
                              </div>
                              <div className="cr-input-box">
                                <input
                                  type="number"
                                  className={validationState ? `cr-input-${validationState}` : ''}
                                  value={scoreData.score ?? ''}
                                  onChange={(e) => handleScoreChange(selectedContestant.id, criterion.id, 'score', e.target.value)}
                                  disabled={isReadOnly}
                                  min="0" max={criterion.max_score} step="0.1"
                                  inputMode="decimal"
                                  placeholder="–"
                                  aria-label={`${criterion.name} score, 0 to ${criterion.max_score}`}
                                />
                              </div>
                            </div>
                            <div className="cr-bottom">
                              <span className="slide-min">0</span>
                              <div className="slider-wrapper">
                                <input
                                  type="range"
                                  min="0" max={criterion.max_score} step="0.1"
                                  aria-label={`${criterion.name} slider`}
                                  value={currentValue}
                                  onChange={(e) => handleSliderChange(selectedContestant.id, criterion.id, e.target.value)}
                                  disabled={isReadOnly}
                                  style={{
                                    background: `linear-gradient(to right, var(--brand-primary) 0%, var(--brand-primary) ${(currentValue / criterion.max_score) * 100}%, var(--bg-card) ${(currentValue / criterion.max_score) * 100}%, var(--bg-card) 100%)`
                                  }}
                                />
                              </div>
                              <span className="slide-max">{criterion.max_score}</span>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="feedback-section-new">
                    <h3 className="section-title">Qualitative Feedback</h3>
                    <textarea
                      value={contestantFeedback[selectedContestant.id] || ''}
                      onChange={(e) => setContestantFeedback(prev => ({ ...prev, [selectedContestant.id]: e.target.value }))}
                      placeholder="Type private notes about the contestant's performance..."
                      disabled={isReadOnly}
                    />
                  </div>

                  <div className="scoring-navigation-row">
                    <button
                      className="btn-nav btn-nav-prev"
                      onClick={handlePrevContestant}
                      disabled={isFirstContestant}
                    >
                      ← Previous Candidate
                    </button>
                    <button
                      className="btn-nav btn-nav-next"
                      onClick={handleNextContestant}
                      disabled={isLastContestant}
                    >
                      Next Candidate →
                    </button>
                  </div>
                </div>
              ) : (
                <div className="scoring-empty-state"><p>Select a contestant from the list to begin scoring</p></div>
              )}
            </div>

            {/* RIGHT COLUMN: Submit & Summaries */}
            <div className="score-right">
              <div className="total-score-card">
                <div className="ts-label">CURRENT SCORE</div>
                <div className="ts-huge">
                  <span className="ts-whole">{currentScoreData.whole}</span>
                  <span className="ts-dec">.{currentScoreData.decimal}</span>
                </div>
                <div className="ts-sub">WEIGHTED TOTAL / {currentScoreData.maxPossible || 100}</div>

                <div className="ts-status">
                  <span className={`ts-status-pill ${(submittedIds.has(submittedKey(selectedRound, selectedContestantId)) || isReadOnly) ? 'done' : 'pending'}`}>
                    STATUS: {(submittedIds.has(submittedKey(selectedRound, selectedContestantId)) || isReadOnly) ? 'COMPLETED' : (currentProgress.percent > 0 ? 'DRAFT' : 'PENDING')}
                  </span>
                </div>

                {selectedContestantId && (
                  <div className="ts-progress-container">
                    <div className="ts-progress-label">
                      <span>CRITERIA</span>
                      <span>{currentProgress.completed} / {currentProgress.total}</span>
                    </div>
                    <div className="ts-progress-bar-bg">
                      <div
                        className={`ts-progress-bar-fill ${currentProgress.percent === 100 ? 'complete' : ''}`}
                        style={{ width: `${currentProgress.percent}%` }}
                      ></div>
                    </div>
                  </div>
                )}


              </div>

              <button
                className="btn-submit-lock-new"
                onClick={() => selectedContestant && handleSubmitContestantScores(selectedContestant)}
                disabled={!selectedContestant || currentProgress.percent === 0 || isReadOnly}
              >
                <span className="s-icon">✓</span> SUBMIT SCORE
              </button>
              <button
                className="btn-save-draft-new"
                disabled={!selectedContestant || currentProgress.percent === 0 || isReadOnly}
                onClick={handleSaveDraft}
                title="Save current scores as draft without submitting"
              >
                <span className="s-icon">💾</span> SAVE TO DRAFT
              </button>

              <div className="system-health-panel">
                <div className="sh-title">
                  <span className="sh-icon">+</span> System Health
                </div>
                <div className="sh-row">
                  <div className="sh-lbl"><span className={`sh-dot ${isOnline ? 'green' : 'red'}`}></span> Network</div>
                  <div className={`sh-val ${isOnline ? 'green' : 'red'}`}>{isOnline ? 'Connected' : 'Offline'}</div>
                </div>
                <div className="sh-row">
                  <div className="sh-lbl"><span className="sh-dot green"></span> Last Auto-Save</div>
                  <div className="sh-val">{getAutoSaveText()}</div>
                </div>

                {/* Only claim what is true: encryption depends on how the event is served. */}
                <div className="sh-encrypt">
                  {window.location.protocol === 'https:' ? (
                    <>
                      <div className="sh-enc-title"><span className="sh-enc-icon">☑</span> Encrypted connection</div>
                      <div className="sh-enc-desc">Scores travel to the server over HTTPS.</div>
                    </>
                  ) : (
                    <>
                      <div className="sh-enc-title"><span className="sh-enc-icon">☑</span> Offline-safe scoring</div>
                      <div className="sh-enc-desc">If the Wi‑Fi drops, your scores stay on this device and upload when it reconnects.</div>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ───── CONFIRMATION MODAL ───── */}
        {confirmModal && (
          <div className="modal-overlay">
            <div className="modal-content">
              <h2>Confirm Submission</h2>
              <p className="modal-subtitle">
                You are about to submit scores for <strong>{confirmModal.contestantName}</strong>
              </p>
              <p className="modal-note">
                You can still change them while this round is Live. They become final when the organizer completes the round.
              </p>
              <div className="modal-buttons">
                <button onClick={() => setConfirmModal(null)} className="btn-secondary">Cancel</button>
                <button onClick={confirmSubmitScores} className="btn-submit">Confirm Submit</button>
              </div>
            </div>
          </div>
        )}
        {/* ───── MY SCORES: the judge's own scores for the round, to compare before submitting ───── */}
        {reviewOpen && currentRound && (
          <div className="modal-overlay" onClick={() => setReviewOpen(false)}>
            <div className="modal-content review-modal" role="dialog" aria-label={`My scores for ${currentRound.name}`} onClick={(e) => e.stopPropagation()}>
              <h2>
                My scores · {currentRound.name}
                {divisionFilter !== 'All' && effectiveDivisions.length > 1 && ` · ${divisionFilter}`}
              </h2>
              <p className="modal-subtitle">Only you can see these. Tap a contestant to open them.</p>
              <div className="review-table-wrap">
                <table className="review-table">
                  <thead>
                    <tr>
                      <th>Contestant</th>
                      {filteredCriteria.map((c) => <th key={c.id}>{c.name} <span className="review-max">/ {c.max_score}</span></th>)}
                      <th>Status</th>
                    </tr>
                  </thead>
                  {reviewGroups.map((group) => (
                    <tbody key={group.name}>
                      {group.heading && (
                        <tr className="review-group">
                          <th colSpan={filteredCriteria.length + 2}>
                            {group.name} · {group.rows.filter((c) => getContestantStatus(c.id) === 'scored').length} of {group.rows.length} scored
                          </th>
                        </tr>
                      )}
                      {group.rows.map((c) => {
                        const status = getContestantStatus(c.id);
                        return (
                          <tr
                            key={c.id}
                            onClick={() => {
                              setReviewOpen(false);
                              changeContestantSafely(c.id);
                            }}
                          >
                            <td>#{c.pageant_number} {c.name}</td>
                            {filteredCriteria.map((k) => {
                              const v = scores[`${c.id}-${k.id}`]?.score;
                              return <td key={k.id}>{v === undefined || v === '' ? '–' : v}</td>;
                            })}
                            <td>{status === 'scored' ? 'Scored' : status === 'judging' ? 'Draft' : 'Pending'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  ))}
                </table>
              </div>
              <div className="modal-buttons">
                <button onClick={() => setReviewOpen(false)} className="btn-secondary">Close</button>
              </div>
            </div>
          </div>
        )}

        {photoOpen && selectedContestant?.image_url && (
          <PhotoViewer
            src={selectedContestant.image_url}
            name={selectedContestant.name}
            number={selectedContestant.pageant_number}
            onClose={() => setPhotoOpen(false)}
          />
        )}

        {/* ───── FIRST SIGN-IN WALKTHROUGH ───── */}
        {tourStep !== null && (
          <div className="modal-overlay">
            <div className="modal-content" role="dialog" aria-label="How judging works">
              <p className="tour-step">Step {tourStep + 1} of {TOUR.length}</p>
              <h2>{TOUR[tourStep].title}</h2>
              <p className="modal-subtitle">{TOUR[tourStep].text}</p>
              <div className="modal-buttons">
                <button onClick={finishTour} className="btn-secondary">Skip</button>
                <button
                  onClick={() => (tourStep + 1 < TOUR.length ? setTourStep(tourStep + 1) : finishTour())}
                  className="btn-submit"
                >
                  {tourStep + 1 < TOUR.length ? 'Next' : 'Start judging'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ───── SWITCH CONFIRMATION MODAL ───── */}
        {switchConfirmModal && (
          <div className="modal-overlay">
            <div className="modal-content">
              <h2>Unsaved Draft</h2>
              <p className="modal-subtitle">
                You have unsaved draft scores for <strong>{selectedContestant?.name}</strong>. Switch to <strong>{switchConfirmModal.name}</strong> anyway?
              </p>
              <div className="modal-buttons">
                <button onClick={() => setSwitchConfirmModal(null)} className="btn-secondary">Cancel</button>
                <button onClick={() => {
                  setSelectedContestantId(switchConfirmModal.nextId);
                  setSwitchConfirmModal(null);
                }} className="btn-submit">Switch Candidate</button>
              </div>
            </div>
          </div>
        )}

        {/* ───── LOGOUT CONFIRMATION MODAL ───── */}
        {showLogoutModal && (
          <div className="modal-overlay" onClick={() => setShowLogoutModal(false)}>
            <div className="modal-content logout-modal-content" onClick={(e) => e.stopPropagation()}>
              <div className="logout-modal-icon">
                <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </div>
              <h2>Confirm Sign Out</h2>
              <p className="modal-subtitle">
                Are you sure you want to sign out, <strong>{judge?.name || 'Judge'}</strong>? You will need your access key to log back into this session.
              </p>
              <div className="modal-buttons">
                <button 
                  type="button" 
                  onClick={() => setShowLogoutModal(false)} 
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button 
                  type="button" 
                  onClick={() => {
                    setShowLogoutModal(false);
                    handleLogout();
                  }} 
                  className="btn-danger"
                >
                  Yes, Sign Out
                </button>
              </div>
            </div>
          </div>
        )}
        {/* ───── IN-APP TOAST NOTIFICATION ───── */}
        {toast && (
          <div
            key={toast.id}
            className={`judge-toast judge-toast--${toast.type}`}
            role="alert"
          >
            <div className="judge-toast__icon-wrapper">
              <span className="judge-toast__icon">
                {toast.type === 'draft' ? '💾' :
                 toast.type === 'success' ? '✓' :
                 toast.type === 'warning' ? '⚠' :
                 toast.type === 'info' ? 'ℹ' : '✕'}
              </span>
            </div>
            <div className="judge-toast__content">
              <div className="judge-toast__title">
                {toast.title || (
                  toast.type === 'draft' ? 'Draft Saved' :
                  toast.type === 'success' ? 'Score Submitted' :
                  toast.type === 'warning' ? 'Notice' :
                  toast.type === 'error' ? 'Attention' : 'Update'
                )}
              </div>
              <div className="judge-toast__msg">{toast.message}</div>
            </div>
            <button
              className="judge-toast__close"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
            >
              ×
            </button>
            <div className="judge-toast__progress-bar"></div>
          </div>
        )}
      </div>
    </>
  );
}

export default JudgeScoring;