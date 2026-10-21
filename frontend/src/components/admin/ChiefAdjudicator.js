import React, { useState, useEffect, useMemo } from 'react';
import { adminAPI } from '../../services/api';
import { getEffectiveDivisions, getCategoryBadge } from '../../utils/divisionPresets';
import './MonitorStyles.css';

function ChiefAdjudicator({ showConfirm, categoryMode = 'both', activeBranding }) {
    const [judges, setJudges] = useState([]);
    const [contestants, setContestants] = useState([]);
    const [scores, setScores] = useState([]);
    const [criteria, setCriteria] = useState([]);
    const [rounds, setRounds] = useState([]);
    const [selectedRoundId, setSelectedRoundId] = useState('');
    const [selectedDivision, setSelectedDivision] = useState('All'); // 'All' | or specific division
    const [deviations, setDeviations] = useState([]);
    const [refreshInterval, setRefreshInterval] = useState(5000);
    const [auditorCell, setAuditorCell] = useState(null); // { contestant, judge }
    const [liveMode, setLiveMode] = useState('connecting'); // 'connecting' | 'sse' | 'polling'

    const effectiveDivisions = useMemo(() => getEffectiveDivisions(activeBranding), [activeBranding]);

    useEffect(() => {
        const divs = getEffectiveDivisions(activeBranding);
        if (divs.length === 1) {
            setSelectedDivision(divs[0].name);
        } else {
            setSelectedDivision('All');
        }
    }, [activeBranding]);

    useEffect(() => {
        fetchAllData();

        let es = null;
        let fallback = null;

        const startFallback = () => {
            setLiveMode('polling');
            if (!fallback) fallback = setInterval(fetchAllData, refreshInterval);
        };

        try {
            es = new EventSource('/api/sse/stream');
            setLiveMode('connecting');
            es.addEventListener('score_update', () => fetchAllData());
            es.onopen = () => {
                setLiveMode('sse');
                if (fallback) { clearInterval(fallback); fallback = null; }
            };
            es.onerror = () => { es?.close(); es = null; startFallback(); };
        } catch {
            startFallback();
        }

        return () => {
            es?.close();
            if (fallback) clearInterval(fallback);
        };
    }, [refreshInterval, selectedRoundId]);

    const fetchAllData = async () => {
        try {
            const [judgesRes, contestantsRes, scoresRes, criteriaRes, roundsRes] = await Promise.all([
                adminAPI.getJudges(),
                adminAPI.getContestants(),
                adminAPI.getAllScores(),
                adminAPI.getCriteria(),
                adminAPI.getRounds()
            ]);

            setJudges(judgesRes.data || []);
            setContestants(contestantsRes.data || []);
            setScores(scoresRes.data || []);
            setCriteria(criteriaRes.data || []);

            const fetchedRounds = roundsRes.data || [];
            setRounds(fetchedRounds);

            if (!selectedRoundId && fetchedRounds.length > 0) {
                const liveRound = fetchedRounds.find(r => r.status === 'live');
                setSelectedRoundId(liveRound ? liveRound.id : fetchedRounds[0].id);
            }

            calculateDeviations(scoresRes.data || [], criteriaRes.data || []);
        } catch (error) {
            console.error('Error fetching monitor data:', error);
        }
    };

    const calculateDeviations = (allScores, allCriteria) => {
        const deviationList = [];
        const scoreGroups = {};

        allScores.forEach(score => {
            const key = `${score.contestant_id}-${score.criteria_id}`;
            if (!scoreGroups[key]) scoreGroups[key] = [];
            scoreGroups[key].push(score);
        });

        Object.keys(scoreGroups).forEach(key => {
            const group = scoreGroups[key];
            if (group.length < 3) return;

            const numericScores = group.map(s => s.score);
            const mean = numericScores.reduce((a, b) => a + b, 0) / numericScores.length;
            const variance = numericScores.reduce((sq, n) => sq + Math.pow(n - mean, 2), 0) / numericScores.length;
            const stdDev = Math.sqrt(variance);

            group.forEach(score => {
                const diff = Math.abs(score.score - mean);
                const threshold = stdDev * 1.5;
                if (diff > threshold && stdDev > 2) {
                    deviationList.push({
                        ...score,
                        mean: mean.toFixed(1),
                        diff: diff.toFixed(1),
                        severity: diff > stdDev * 2.5 ? 'high' : 'medium'
                    });
                }
            });
        });

        setDeviations(deviationList.sort((a, b) => b.diff - a.diff).slice(0, 10));
    };

    // --- HEAVY ANALYTICS LOGIC ---

    const currentRoundJudges = useMemo(() => {
        if (!selectedRoundId) return judges;
        return judges.filter(j => j.rounds?.includes(selectedRoundId) || !j.rounds?.length);
    }, [judges, selectedRoundId]);

    const currentRoundCriteria = useMemo(() => {
        return criteria.filter(c => c.round_id === selectedRoundId);
    }, [criteria, selectedRoundId]);

    const currentRoundScores = useMemo(() => {
        return scores.filter(s => {
            const crit = currentRoundCriteria.find(c => c.id === s.criteria_id);
            return !!crit;
        });
    }, [scores, currentRoundCriteria]);

    const filteredContestants = useMemo(() => {
        if (effectiveDivisions.length === 1) {
            const singleDiv = effectiveDivisions[0];
            const sName = singleDiv.name.toLowerCase();
            const sId = (singleDiv.id || '').toLowerCase();
            return contestants.filter(c => {
                const cat = (c.category || '').toLowerCase();
                return cat === sName || cat === sId || !c.category;
            });
        }
        if (selectedDivision === 'All') {
            return contestants;
        }
        const target = selectedDivision.toLowerCase();
        return contestants.filter(c => {
            const cat = (c.category || '').toLowerCase();
            return cat === target || effectiveDivisions.some(d => (d.id?.toLowerCase() === target || d.name?.toLowerCase() === target) && (cat === d.id?.toLowerCase() || cat === d.name?.toLowerCase()));
        });
    }, [contestants, selectedDivision, effectiveDivisions]);

    // 1. Predictive "Time to Complete"
    const predictiveStats = useMemo(() => {
        const totalExpected = currentRoundJudges.length * filteredContestants.length * currentRoundCriteria.length;
        const remaining = totalExpected - currentRoundScores.length;
        if (remaining <= 0) return { time: 'ROUND COMPLETE', remaining: 0 };

        // Calculate rate over last 2 minutes
        const now = new Date();
        const recentScores = currentRoundScores.filter(s => (now - new Date(s.created_at)) < 120000);

        if (recentScores.length < 3) return { time: 'CALCULATING...', remaining };

        const scoresPerMin = recentScores.length / 2;
        const minsLeft = Math.ceil(remaining / (scoresPerMin || 1));

        return {
            time: `~${minsLeft} MINS`,
            remaining
        };
    }, [currentRoundJudges, filteredContestants, currentRoundCriteria, currentRoundScores]);

    // 2. Toughest vs Lenient Index
    const judgeIndices = useMemo(() => {
        if (!currentRoundScores.length) return {};
        const roundAvg = currentRoundScores.reduce((a, b) => a + b.score, 0) / currentRoundScores.length;

        const indices = {};
        currentRoundJudges.forEach(j => {
            const jScores = currentRoundScores.filter(s => s.judge_id === j.id);
            if (!jScores.length) { indices[j.id] = 50; return; }

            const jAvg = jScores.reduce((a, b) => a + b.score, 0) / jScores.length;
            // Map deviation to a 0-100 scale (50 is neutral)
            const deviation = ((jAvg - roundAvg) / (roundAvg || 1)) * 100;
            indices[j.id] = Math.max(0, Math.min(100, 50 + deviation));
        });
        return indices;
    }, [currentRoundJudges, currentRoundScores]);

    // 3. Standings Stabilizer
    const standings = useMemo(() => {
        const list = contestants.map(c => {
            const cScores = currentRoundScores.filter(s => s.contestant_id === c.id);
            let weightedSum = 0;
            let totalWeightUsed = 0;

            currentRoundCriteria.forEach(crit => {
                const critScores = cScores.filter(s => s.criteria_id === crit.id);
                if (critScores.length > 0) {
                    const avg = critScores.reduce((a, b) => a + b.score, 0) / critScores.length;
                    weightedSum += (avg / crit.max_score) * crit.weight;
                    totalWeightUsed += crit.weight;
                }
            });

            const completion = (cScores.length / (currentRoundJudges.length * currentRoundCriteria.length)) * 100;

            return {
                id: c.id,
                name: c.name,
                number: c.pageant_number,
                score: totalWeightUsed > 0 ? (weightedSum / totalWeightUsed) * 100 : 0,
                completion
            };
        });

        return list.sort((a, b) => b.score - a.score).slice(0, 5);
    }, [contestants, currentRoundScores, currentRoundCriteria, currentRoundJudges]);

    // 5. Offline Terminal Alert
    const getJudgeHealth = (judgeId) => {
        const jScores = scores.filter(s => s.judge_id === judgeId);
        if (!jScores.length) return 'new';

        const lastScoreAt = new Date(Math.max(...jScores.map(s => new Date(s.created_at))));
        const diffSeconds = (new Date() - lastScoreAt) / 1000;

        if (diffSeconds > 180) return 'offline'; // 3 mins idle
        if (diffSeconds > 60) return 'idle';
        return 'online';
    };

    const matrix = useMemo(() => {
        const m = {};
        contestants.forEach(c => {
            m[c.id] = {};
            currentRoundJudges.forEach(j => {
                const critInRound = criteria.filter(cr => cr.round_id === selectedRoundId);
                const judgeContestantScores = currentRoundScores.filter(s => s.judge_id === j.id && s.contestant_id === c.id);
                m[c.id][j.id] = (judgeContestantScores.length === critInRound.length && critInRound.length > 0) ? 'scored' : 'pending';
            });
        });
        return m;
    }, [contestants, currentRoundJudges, criteria, selectedRoundId, currentRoundScores]);

    // --- UI HELPERS ---

    const getBiasLabel = (index) => {
        if (index < 42) return 'Strict (Tough) 🔥';
        if (index > 58) return 'Lenient (Soft) 🌸';
        return 'Balanced / Neutral ⚖️';
    };

    const getRankBadgeStyle = (rank) => {
        if (rank === 1) return { background: '#fbbf24', color: '#09090b', fontWeight: '800', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' };
        if (rank === 2) return { background: '#94a3b8', color: '#09090b', fontWeight: '800', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' };
        if (rank === 3) return { background: '#ca8a04', color: '#09090b', fontWeight: '800', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' };
        return { background: 'rgba(255,255,255,0.06)', color: '#a1a1aa', fontWeight: '700', width: '24px', height: '24px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' };
    };

    const getAuditorScores = () => {
        if (!auditorCell) return [];
        return currentRoundScores.filter(s =>
            s.contestant_id === auditorCell.contestant.id &&
            s.judge_id === auditorCell.judge.id
        );
    };

    return (
        <div className="monitor-container">
            {/* Mission Control Header */}
            <div className="controls-row no-print">
                <div>
                    <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>Quantum Monitor</h2>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '5px' }}>
                        <div className="live-pulse-dot" style={{ background: liveMode === 'sse' ? '#10b981' : liveMode === 'connecting' ? '#f59e0b' : '#64748b' }} />
                        <p style={{ color: '#94a3b8', fontSize: '0.85rem', margin: 0 }}>
                            {liveMode === 'sse' ? '⚡ Live SSE' : liveMode === 'connecting' ? 'Connecting…' : '🔄 Polling'} • Rounds: {rounds.length} • Stabilizer active
                        </p>
                    </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
                    {effectiveDivisions.length > 1 ? (
                        <div className="division-filter-pills" style={{ margin: 0 }}>
                            <button
                                className={`division-pill ${selectedDivision === 'All' ? 'active' : ''}`}
                                onClick={() => setSelectedDivision('All')}
                            >
                                All
                            </button>
                            {effectiveDivisions.map(div => {
                                const divNameLower = div.name.toLowerCase();
                                const divIdLower = (div.id || '').toLowerCase();
                                const isActive = selectedDivision.toLowerCase() === divNameLower || selectedDivision.toLowerCase() === divIdLower;
                                return (
                                    <button
                                        key={div.id || div.name}
                                        className={`division-pill ${isActive ? 'active' : ''}`}
                                        onClick={() => setSelectedDivision(div.name)}
                                        style={isActive && div.color ? { borderColor: div.color, color: div.color } : {}}
                                    >
                                        {div.icon || '🏆'} {div.name}
                                    </button>
                                );
                            })}
                        </div>
                    ) : (
                        <div className="division-filter-pills" style={{ margin: 0 }}>
                            <div className="division-pill active" style={{ cursor: 'default' }}>
                                {effectiveDivisions[0]?.icon || '🏆'} {effectiveDivisions[0]?.name} Division
                            </div>
                        </div>
                    )}
                    <div className="premium-field" style={{ marginBottom: 0, width: '180px' }}>
                        <select className="premium-input" value={selectedRoundId} onChange={(e) => setSelectedRoundId(e.target.value)}>
                            {rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                        </select>
                    </div>
                    {liveMode === 'polling' ? (
                        <select value={refreshInterval} onChange={(e) => setRefreshInterval(Number(e.target.value))} className="refresh-select">
                            <option value={3000}>3s Poll</option>
                            <option value={5000}>5s Poll</option>
                        </select>
                    ) : (
                        <span style={{ padding: '6px 14px', borderRadius: '20px', background: 'rgba(16,185,129,0.1)', color: '#10b981', fontSize: '0.75rem', fontWeight: 700, border: '1px solid rgba(16,185,129,0.2)' }}>
                            ⚡ LIVE
                        </span>
                    )}
                </div>
            </div>

            {/* Power Row: Predictive + Standings */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
                {/* Prediction Card */}
                <div className="stat-card-premium" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', justifyContent: 'center' }}>
                    <div className="prediction-badge">ETA TO CURTAIN CLOSE</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px' }}>
                        <span className="prediction-timer" style={{ fontSize: '2.5rem', fontWeight: 900 }}>{predictiveStats.time}</span>
                        <span style={{ color: '#64748b', fontSize: '0.9rem' }}>({predictiveStats.remaining} scores left)</span>
                    </div>
                </div>

                {/* Standings Stabilizer */}
                <div className="standings-stabilizer">
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px' }}>
                        <h4 style={{ margin: 0, color: 'white', fontSize: '0.9rem' }}>Projected Top 5</h4>
                        <span style={{ color: '#8b5cf6', fontSize: '0.7rem', fontWeight: 800 }}>STABILIZED RANKINGS</span>
                    </div>
                    <div className="standings-track">
                        {standings.map((c, i) => (
                            <div key={c.id} className="standing-row-premium" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 18px', background: 'rgba(255,255,255,0.02)', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.04)', marginBottom: '8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flex: 1 }}>
                                    <span className="standing-rank" style={getRankBadgeStyle(i + 1)}>{i + 1}</span>
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                                        <span style={{ color: 'white', fontWeight: 600, fontSize: '0.95rem' }}>{c.name}</span>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <div style={{ width: '80px', height: '4px', background: 'rgba(255,255,255,0.08)', borderRadius: '2px', overflow: 'hidden' }}>
                                                <div style={{ width: `${c.completion}%`, height: '100%', background: '#22c55e' }} />
                                            </div>
                                            <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>{c.completion.toFixed(0)}% stable</span>
                                        </div>
                                    </div>
                                </div>
                                <div style={{ display: 'flex', gap: '15px', alignItems: 'center' }}>
                                    <span style={{ color: 'white', fontWeight: 800, fontSize: '1.05rem', fontFamily: 'JetBrains Mono, monospace' }}>{c.score.toFixed(1)}</span>
                                    <span className={`standing-confidence conf-${c.completion > 80 ? 'high' : c.completion > 40 ? 'med' : 'low'}`} style={{ padding: '4px 8px', borderRadius: '6px', fontSize: '0.65rem', fontWeight: 800 }}>
                                        {c.completion > 80 ? 'LOCK 🔒' : c.completion > 40 ? 'STABLE ⚖️' : 'FLUID 🌊'}
                                    </span>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </div>

            {/* Alert Feed */}
            {deviations.length > 0 && (
                <div className="alert-feed-container">
                    <div className="feed-header">
                        <div className="feed-title"><div className="live-pulse-dot" /><h3>Integrity Anomalies</h3></div>
                    </div>
                    <div className="deviation-feed">
                        {deviations.map((dev, idx) => (
                            <div key={idx} className="deviation-alert-premium">
                                <div className="alert-subject">
                                    <div className={`severity-indicator severity-${dev.severity}`} />
                                    <div className="alert-text">
                                        <h5>Bias Alert: {judges.find(j => j.id === dev.judge_id)?.name}</h5>
                                        <p>Target: <strong>{contestants.find(c => c.id === dev.contestant_id)?.name}</strong> • Range Exception</p>
                                    </div>
                                </div>
                                <div className="alert-stats">
                                    <div className="alert-stat-box"><span>Value</span><span className="val-danger">{dev.score}</span></div>
                                    <div className="alert-stat-box"><span>Group Avg</span><span className="val-neutral">{dev.mean}</span></div>
                                    <div className="alert-stat-box"><span>Z-Index</span><span className="val-danger">{dev.diff}σ</span></div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Judges Dashboard */}
            <div className="judges-grid-monitor">
                {currentRoundJudges.map(judge => {
                    const health = getJudgeHealth(judge.id);
                    const index = judgeIndices[judge.id] || 50;
                    return (
                        <div key={judge.id} className={`judge-monitor-card ${health === 'offline' ? 'offline-card' : ''}`} style={{ border: health === 'offline' ? '1px solid #ef4444' : '1px solid rgba(255,255,255,0.05)' }}>
                            <div className="judge-card-top">
                                <div className="judge-profile-monitor">
                                    <div className="judge-initials" style={{ filter: health === 'offline' ? 'grayscale(1)' : 'none', position: 'relative' }}>
                                        {judge.name.split(' ').map(n => n[0]).join('')}
                                        <span className={`status-indicator-dot status-dot-${health}`} style={{ position: 'absolute', bottom: '-2px', right: '-2px', width: '10px', height: '10px', borderRadius: '50%', background: health === 'online' ? '#10b981' : health === 'idle' ? '#fbbf24' : '#ef4444', border: '2px solid #111113' }} />
                                    </div>
                                    <div className="judge-meta">
                                        <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: 'white' }}>{judge.name}</h4>
                                        <span style={{ fontSize: '0.75rem', color: health === 'online' ? '#10b981' : health === 'idle' ? '#fbbf24' : '#ef4444', fontWeight: 600 }}>
                                            {health === 'offline' ? 'Offline 🛑' : health === 'idle' ? 'Idle ⏳' : 'Active 🟢'}
                                        </span>
                                    </div>
                                </div>
                            </div>

                            {/* Judge Index Bar */}
                            <div className="judge-index-container">
                                <div className="index-labels">
                                    <span>TOUGH</span>
                                    <span style={{ fontSize: '0.7rem', color: '#22c55e', fontWeight: 700 }}>{getBiasLabel(index)}</span>
                                    <span>LENIENT</span>
                                </div>
                                <div className="index-bar-wrapper">
                                    <div
                                        className="index-dot"
                                        style={{
                                            left: `${index}%`,
                                            background: index < 42 ? '#ef4444' : index > 58 ? '#22c55e' : '#fbbf24'
                                        }}
                                    />
                                </div>
                                <div style={{ fontSize: '0.6rem', color: '#64748b', textAlign: 'center', letterSpacing: '1px', fontWeight: 700 }}>SCORING DEVIATION</div>
                            </div>
                        </div>
                    );
                })}
            </div>

            {/* Scoring Matrix */}
            <div className="matrix-container-premium">
                <table className="matrix-premium-table">
                    <thead>
                        <tr>
                            <th>Contestant</th>
                            {currentRoundJudges.map(j => <th key={j.id} style={{ textAlign: 'center' }}>{j.name.split(' ')[0]}</th>)}
                        </tr>
                    </thead>
                    <tbody>
                        {filteredContestants.map(c => {
                            const badge = getCategoryBadge(c.category, effectiveDivisions);
                            return (
                                <tr key={c.id}>
                                    <td>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                            <span style={{ color: '#22c55e', fontWeight: 800 }}>#{c.pageant_number}</span>
                                            <span>{c.name}</span>
                                            {c.category && effectiveDivisions.length > 1 && (
                                                <span className="badge-division" style={{ borderColor: badge.color, color: badge.color, background: `${badge.color}15` }}>
                                                    {badge.icon} {badge.name}
                                                </span>
                                            )}
                                        </div>
                                    </td>
                                {currentRoundJudges.map(j => {
                                    const mStatus = matrix[c.id]?.[j.id];
                                    return (
                                        <td key={j.id} onClick={() => setAuditorCell({ contestant: c, judge: j })} style={{ cursor: 'pointer', textAlign: 'center' }}>
                                            {mStatus === 'scored' ? (
                                                <span className="scored-pill-premium" style={{ background: 'rgba(34, 197, 94, 0.1)', color: '#22c55e', padding: '4px 8px', borderRadius: '20px', fontSize: '0.7rem', fontWeight: 700, border: '1px solid rgba(34, 197, 94, 0.15)' }}>✓ Done</span>
                                            ) : (
                                                <span className="pending-pill-premium" style={{ background: 'rgba(255, 255, 255, 0.03)', color: '#71717a', padding: '4px 8px', borderRadius: '20px', fontSize: '0.7rem', fontWeight: 600, border: '1px solid rgba(255, 255, 255, 0.05)' }}>... Wait</span>
                                            )}
                                        </td>
                                    );
                                })}
                            </tr>
                        );
                    })}
                    </tbody>
                </table>
            </div>

            {/* 4. Auditor Modal */}
            {auditorCell && (
                <div className="premium-modal-overlay">
                    <div className="premium-modal-container" style={{ width: '600px', flexDirection: 'column', padding: '30px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                            <h3 style={{ margin: 0 }}>Scrutineer Audit</h3>
                            <button onClick={() => setAuditorCell(null)} style={{ background: 'none', border: 'none', color: '#64748b', fontSize: '1.5rem', cursor: 'pointer' }}>✕</button>
                        </div>

                        <div style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '15px', borderRadius: '12px', marginBottom: '20px' }}>
                            <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>AUDITING SCORE SET FOR:</div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: 'white' }}>{auditorCell.contestant.name}</div>
                            <div style={{ fontSize: '0.9rem', color: '#8b5cf6' }}>BY JUDGE: {auditorCell.judge.name}</div>
                        </div>

                        <table className="auditor-matrix-table">
                            <thead>
                                <tr><th>Criterion</th><th>Score</th><th>Max</th><th>Timestamp</th></tr>
                            </thead>
                            <tbody>
                                {getAuditorScores().length === 0 ? (
                                    <tr><td colSpan="4" style={{ textAlign: 'center', padding: '40px', color: '#64748b' }}>No scores submitted for this pair yet.</td></tr>
                                ) : (
                                    getAuditorScores().map(s => {
                                        const crit = criteria.find(cr => cr.id === s.criteria_id);
                                        return (
                                            <tr key={s.id}>
                                                <td style={{ color: 'white', fontWeight: 600 }}>{crit?.name}</td>
                                                <td style={{ color: '#8b5cf6', fontWeight: 800 }}>{s.score}</td>
                                                <td style={{ color: '#94a3b8' }}>{crit?.max_score}</td>
                                                <td style={{ fontSize: '0.7rem', color: '#64748b' }}>{new Date(s.created_at).toLocaleTimeString()}</td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}
        </div>
    );
}

export default ChiefAdjudicator;
