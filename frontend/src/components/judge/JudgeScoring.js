import React, { useState, useEffect, useRef } from 'react';
import { judgeAPI } from '../../services/api';
import OfflineQueueManager from '../../utils/OfflineQueueManager';
import './JudgeStyles.css';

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
  const [confirmModal, setConfirmModal] = useState(null); // { contestantId, contestantName, scores: [{criteriaId, criteriaName, score, comments}] }

  // Offline queue management
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [queueStatus, setQueueStatus] = useState({ pendingCount: 0, failedCount: 0, totalCount: 0 });
  const offlineQueueRef = useRef(null);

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
      // Display user-friendly error message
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

      // Set first round as selected by default and fetch contestants for it
      if (roundsData.length > 0) {
        const firstRound = roundsData[0];
        setSelectedRound(firstRound.id);
        await fetchContestantsForRound(key, firstRound);
      } else {
        // If no rounds, fetch all contestants
        const contestantsRes = await judgeAPI.getContestants(key);
        setContestants(contestantsRes.data || []);
      }

      setExistingScores(scoresRes.data || []);

      // Pre-populate existing scores
      const scoresMap = {};
      (scoresRes.data || []).forEach((score) => {
        const scoreKey = `${score.contestant_id}-${score.criteria_id}`;
        scoresMap[scoreKey] = {
          score: score.score,
          comments: score.comments,
          id: score.id,
        };
      });
      setScores(scoresMap);
    } catch (error) {
      alert('Error fetching data: ' + error.message);
    }
  };

  const fetchContestantsForRound = async (key, round) => {
    try {
      let contestantsRes;
      if (round.required_cut) {
        // Fetch only contestants who made the required cut
        contestantsRes = await judgeAPI.getContestants(key, round.required_cut);
      } else {
        // Fetch all contestants
        contestantsRes = await judgeAPI.getContestants(key);
      }
      setContestants(contestantsRes.data || []);
    } catch (error) {
      alert('Error fetching contestants: ' + error.message);
    }
  };

  useEffect(() => {
    // Initialize offline queue manager
    offlineQueueRef.current = new OfflineQueueManager();

    // Set initial queue status
    setQueueStatus(offlineQueueRef.current.getSyncStatus());

    // Listen for queue updates
    const handleQueueUpdate = (event) => {
      setQueueStatus(event.detail);
    };

    // Listen for online/offline events
    const handleOnlineStatus = () => {
      setIsOnline(navigator.onLine);
      if (navigator.onLine && offlineQueueRef.current) {
        // Auto-sync when coming online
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

          // Try to sync any pending offline scores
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
    };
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
  };

  const handleSubmitContestantScores = (contestant) => {
    const filteredCriteria = selectedRound
      ? criteria.filter((c) => c.round_id === selectedRound)
      : criteria;

    const roundData = rounds.find(r => r.id === selectedRound);
    const isReadOnly = roundData && roundData.status === 'Completed';

    // Collect all scores for this contestant
    const contestantScores = filteredCriteria.map((criterion) => {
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

    // Check if any scores are entered
    const hasScores = contestantScores.some(s => s.score !== undefined && s.score !== '');
    if (!hasScores) {
      alert('Please enter at least one score for this contestant');
      return;
    }

    // Show confirmation modal
    setConfirmModal({
      contestantId: contestant.id,
      contestantName: contestant.name,
      contestantNumber: contestant.pageant_number,
      scores: contestantScores
    });
  };

  // Sync offline queue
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
      console.log(`Successfully synced ${result.synced} offline scores`);
      // Refresh scores to get latest data
      try {
        const scoresRes = await judgeAPI.getScores(accessKey);
        setExistingScores(scoresRes.data || []);

        // Update scores map
        const scoresMap = {};
        (scoresRes.data || []).forEach((score) => {
          const scoreKey = `${score.contestant_id}-${score.criteria_id}`;
          scoresMap[scoreKey] = {
            score: score.score,
            comments: score.comments,
            id: score.id,
          };
        });
        setScores(scoresMap);
      } catch (error) {
        console.error('Error refreshing scores after sync:', error);
      }
    }

    if (result.failed > 0) {
      console.warn(`Failed to sync ${result.failed} scores`);
    }
  };

  const confirmSubmitScores = async () => {
    if (!confirmModal) return;

    try {
      const { contestantId, scores: contestantScores } = confirmModal;

      // Submit each score
      for (const scoreInfo of contestantScores) {
        // Skip if no score entered
        if (scoreInfo.score === undefined || scoreInfo.score === '') continue;

        // Validate max score
        if (parseFloat(scoreInfo.score) > scoreInfo.maxScore) {
          alert(`Score for "${scoreInfo.criteriaName}" cannot exceed ${scoreInfo.maxScore}`);
          return;
        }

        const payload = {
          contestant_id: contestantId,
          criteria_id: scoreInfo.criteriaId,
          score: parseFloat(scoreInfo.score),
          comments: scoreInfo.comments || '',
        };

        try {
          if (scoreInfo.scoreId) {
            await judgeAPI.updateScore(accessKey, scoreInfo.scoreId, payload);
          } else {
            const response = await judgeAPI.submitScore(accessKey, payload);
            // Update the score ID in state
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
          // If network error, add to offline queue
          if (!navigator.onLine || error.message.includes('Network Error') || error.message.includes('Failed to fetch')) {
            console.log('Network unavailable, adding to offline queue');
            offlineQueueRef.current.addToQueue({
              scoreId: scoreInfo.scoreId,
              payload,
              contestantId,
              criteriaId: scoreInfo.criteriaId
            });

            // Update local state optimistically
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
            // Re-throw other errors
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
    } catch (error) {
      alert('Error submitting scores: ' + error.message);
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

  if (!authenticated) {
    return (
      <div className="judge-login">
        <div className="login-card">
          <h2>Judge Login</h2>
          <form onSubmit={handleLogin}>
            <div className="form-group">
              <label>Access Key:</label>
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

  // Filter criteria by selected round
  const filteredCriteria = selectedRound
    ? criteria.filter((c) => c.round_id === selectedRound)
    : criteria;

  const currentRound = rounds.find(r => r.id === selectedRound);
  const isReadOnly = currentRound && currentRound.status === 'Completed';

  // Validation Helper
  const getValidationState = (value, max) => {
    if (value === '' || value === undefined) return null;
    const num = parseFloat(value);
    if (isNaN(num)) return 'invalid';
    if (num < 0 || num > max) return 'invalid';
    return 'valid';
  };

  const getProgress = (contestantId) => {
    const relevantCriteria = selectedRound
      ? criteria.filter(c => c.round_id === selectedRound)
      : criteria;

    if (relevantCriteria.length === 0) return 0;

    let completed = 0;
    relevantCriteria.forEach(c => {
      const key = `${contestantId}-${c.id}`;
      if (scores[key]?.score !== undefined && scores[key]?.score !== '') {
        completed++;
      }
    });

    return (completed / relevantCriteria.length) * 100;
  };

  // Calculate overall progress for Donut Chart
  const overallProgress = contestants.length > 0
    ? contestants.reduce((acc, c) => acc + getProgress(c.id), 0) / contestants.length
    : 0;

  // Mock Ranking Data for Sidebar
  const rankingData = [
    { name: 'Beth Williams', score: 98.5, change: 'up' },
    { name: 'Alice Johnson', score: 96.2, change: 'down' },
    { name: 'Carol Davis', score: 95.8, change: 'stable' },
  ];

  return (
    <div className="judge-dashboard-layout">
      {/* Glassmorphism Sidebar */}
      <div className="dashboard-sidebar">
        <div className="sidebar-header">
          <h3>Live Rankings</h3>
          <div className="live-indicator">
            <span className="pulse-dot"></span> LIVE
          </div>
        </div>

        <div className="ranking-list">
          {rankingData.map((rank, idx) => (
            <div key={idx} className="ranking-item">
              <div className="rank-pos">#{idx + 1}</div>
              <div className="rank-info">
                <span className="rank-name">{rank.name}</span>
                <span className="rank-score">{rank.score}%</span>
              </div>
              <div className={`rank-change ${rank.change}`}>
                {rank.change === 'up' && '▲'}
                {rank.change === 'down' && '▼'}
                {rank.change === 'stable' && '—'}
              </div>
            </div>
          ))}
        </div>

        <div className="chart-section">
          <h4>Event Progress</h4>
          {/* Simple CSS Conic Gradient Donut for reliability without complex SVG positioning in a single file edit */}
          <div className="donut-chart-container">
            <div className="simple-donut" style={{ background: `conic-gradient(var(--accent-teal) ${overallProgress}%, rgba(255,255,255,0.1) 0)` }}>
              <div className="donut-inner">
                <span>{Math.round(overallProgress)}%</span>
              </div>
            </div>
          </div>
          <p className="chart-label">Judging Completion</p>
        </div>
      </div>

      <div className="judge-scoring-main">
        <div className="judge-header">
          <div>
            <h2>Judge Scoring Portal</h2>
            <p>Welcome, {judge?.name}</p>
          </div>
          <div className="header-controls">
            {/* Network Status Indicator */}
            <div className={`network-status ${isOnline ? 'online' : 'offline'}`}>
              <span className="status-dot"></span>
              {isOnline ? 'Online' : 'Offline'}
              {queueStatus.pendingCount > 0 && (
                <span className="queue-badge">{queueStatus.pendingCount}</span>
              )}
            </div>

            {/* Manual Sync Button */}
            {queueStatus.pendingCount > 0 && isOnline && (
              <button
                onClick={syncOfflineQueue}
                className="btn-sync"
                title="Sync pending scores"
              >
                ⟳ Sync Now
              </button>
            )}

            <button onClick={handleLogout} className="btn-logout">
              Logout
            </button>
          </div>
        </div>

        {rounds.length > 0 && (
          <div className="rounds-tabs">
            {rounds.map((round) => (
              <button
                key={round.id}
                className={selectedRound === round.id ? 'round-tab active' : 'round-tab'}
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

        <div className="scoring-container">
          {contestants.length === 0 ? (
            <p className="no-data" style={{ color: 'var(--text-secondary)' }}>Waiting for contestants...</p>
          ) : filteredCriteria.length === 0 ? (
            <p className="no-data" style={{ color: 'var(--text-secondary)' }}>No criteria defined for this round.</p>
          ) : (
            <>
              {isReadOnly && (
                <div style={{
                  padding: '10px 20px',
                  backgroundColor: 'rgba(239, 68, 68, 0.1)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '12px',
                  marginBottom: '20px',
                  color: '#fca5a5',
                  textAlign: 'center'
                }}>
                  This round is completed. Scoring is closed.
                </div>
              )}
              {contestants.map((contestant) => {
                const progress = getProgress(contestant.id);

                return (
                  <div key={contestant.id} className="contestant-card">
                    {/* Active Progress Bar at the top */}
                    <div
                      className="card-progress-bar"
                      style={{
                        width: `${progress}%`,
                        backgroundColor: progress === 100 ? '#10b981' : '#8b5cf6',
                        boxShadow: progress === 100 ? '0 0 10px #10b981' : 'none'
                      }}
                    />

                    <div className="contestant-header">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '15px' }}>
                        <div className="contestant-avatar-small">
                          {contestant.image_url ? (
                            <img src={contestant.image_url} alt={contestant.name} />
                          ) : (
                            <span role="img" aria-label="avatar">👤</span>
                          )}
                        </div>
                        <div>
                          <h3>{contestant.name}</h3>
                          <p style={{ color: '#94abce', fontSize: '0.85rem' }}>#{contestant.pageant_number} • {contestant.description}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => handleSubmitContestantScores(contestant)}
                        className={`btn-header-submit ${progress === 100 ? 'ready' : ''}`}
                        disabled={progress === 0 || isReadOnly}
                        style={isReadOnly ? { opacity: 0.5, cursor: 'not-allowed' } : {}}
                      >
                        {isReadOnly ? 'Closed' : (progress === 100 ? 'Submit Scores' : 'Submit')}
                      </button>
                    </div>

                    <div className="criteria-scores">
                      {filteredCriteria.map((criterion) => {
                        const scoreKey = `${contestant.id}-${criterion.id}`;
                        const scoreData = scores[scoreKey] || {};
                        const validationStatus = getValidationState(scoreData.score, criterion.max_score);

                        return (
                          <div key={criterion.id} className="score-entry">
                            <div className="criteria-info">
                              <h4>{criterion.name}</h4>
                              <div className="criteria-meta">
                                <span>Max: {criterion.max_score}</span>
                              </div>
                            </div>

                            <div className="input-group">
                              <input
                                type="number"
                                className={`input-large ${validationStatus === 'valid' ? 'valid-score' : ''} ${validationStatus === 'invalid' ? 'invalid-score' : ''}`}
                                value={scoreData.score || ''}
                                onChange={(e) =>
                                  handleScoreChange(
                                    contestant.id,
                                    criterion.id,
                                    'score',
                                    e.target.value
                                  )
                                }
                                onWheel={(e) => e.target.blur()}
                                placeholder="0"
                                disabled={isReadOnly}
                              />
                              {validationStatus === 'invalid' && (
                                <span className="validation-msg">Max {criterion.max_score}</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </>
          )}
        </div>

        {/* Confirmation Modal */}
        {confirmModal && (
          <div className="modal-overlay">
            <div className="modal-content">
              <h2 style={{ marginTop: 0 }}>Confirm Submission</h2>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '20px' }}>
                You are about to submit scores for <strong>{confirmModal.contestantName}</strong>.
                This action cannot be undone.
              </p>

              <div style={{ maxHeight: '300px', overflowY: 'auto', marginBottom: '30px' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-secondary)', textAlign: 'left' }}>
                      <th style={{ padding: '10px 0' }}>Criteria</th>
                      <th style={{ padding: '10px', textAlign: 'right' }}>Score</th>
                    </tr>
                  </thead>
                  <tbody>
                    {confirmModal.scores.filter(s => s.score !== undefined && s.score !== '').map((scoreInfo, idx) => (
                      <tr key={idx} style={{ borderBottom: '1px solid var(--border-color)' }}>
                        <td style={{ padding: '12px 0' }}>{scoreInfo.criteriaName}</td>
                        <td style={{ padding: '12px', textAlign: 'right', fontWeight: 'bold', color: 'var(--accent-teal)' }}>
                          {scoreInfo.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', gap: '15px', justifyContent: 'flex-end' }}>
                <button
                  onClick={() => setConfirmModal(null)}
                  className="btn-secondary"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmSubmitScores}
                  className="btn-submit"
                  style={{ height: '48px', fontSize: '1rem' }}
                >
                  Confirm Submit
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default JudgeScoring;
