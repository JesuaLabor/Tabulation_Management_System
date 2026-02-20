import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './MonitorStyles.css';

function ChiefAdjudicator() {
    const [judges, setJudges] = useState([]);
    const [contestants, setContestants] = useState([]);
    const [scores, setScores] = useState([]);
    const [criteria, setCriteria] = useState([]);
    const [selectedRound, setSelectedRound] = useState('');
    const [rounds, setRounds] = useState([]);
    const [deviations, setDeviations] = useState([]);
    const [refreshInterval, setRefreshInterval] = useState(5000);

    useEffect(() => {
        fetchAllData();
        const interval = setInterval(fetchAllData, refreshInterval);
        return () => clearInterval(interval);
    }, [refreshInterval, selectedRound]);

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
            setRounds(roundsRes.data || []);

            // Calculate deviations
            calculateDeviations(scoresRes.data || []);
        } catch (error) {
            console.error('Error fetching monitor data:', error);
        }
    };

    const calculateDeviations = (allScores) => {
        const deviationList = [];

        // Group scores by contestant and criteria
        const scoreGroups = {};
        allScores.forEach(score => {
            const key = `${score.contestant_id}-${score.criteria_id}`;
            if (!scoreGroups[key]) {
                scoreGroups[key] = [];
            }
            scoreGroups[key].push(score);
        });

        // Check for outliers (scores that differ significantly from mean)
        Object.keys(scoreGroups).forEach(key => {
            const group = scoreGroups[key];
            if (group.length < 2) return;

            const scores = group.map(s => s.score);
            const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
            const stdDev = Math.sqrt(
                scores.reduce((sq, n) => sq + Math.pow(n - mean, 2), 0) / scores.length
            );

            group.forEach(score => {
                const zScore = Math.abs((score.score - mean) / (stdDev || 1));
                if (zScore > 2) { // More than 2 standard deviations
                    deviationList.push({
                        ...score,
                        mean: mean.toFixed(2),
                        deviation: zScore.toFixed(2),
                        severity: zScore > 3 ? 'high' : 'medium'
                    });
                }
            });
        });

        setDeviations(deviationList);
    };

    // Calculate judge progress
    const getJudgeProgress = (judgeId) => {
        const judgeScores = scores.filter(s => s.judge_id === judgeId);
        const expectedScores = contestants.length * criteria.length;
        return expectedScores > 0 ? (judgeScores.length / expectedScores) * 100 : 0;
    };

    // Get judge status
    const getJudgeStatus = (judgeId) => {
        const progress = getJudgeProgress(judgeId);
        if (progress === 100) return 'complete';
        if (progress > 0) return 'in-progress';
        return 'not-started';
    };

    // Get scoring matrix
    const getScoringMatrix = () => {
        const matrix = {};
        contestants.forEach(contestant => {
            matrix[contestant.id] = {};
            judges.forEach(judge => {
                matrix[contestant.id][judge.id] = scores.find(
                    s => s.contestant_id === contestant.id && s.judge_id === judge.id
                ) ? 'scored' : 'pending';
            });
        });
        return matrix;
    };

    const scoringMatrix = getScoringMatrix();

    return (
        <div className="monitor-container">
            <div className="monitor-header">
                <div>
                    <h2>Chief Adjudicator Control Room</h2>
                    <p>Real-time scoring oversight and integrity monitoring</p>
                </div>
                <div className="monitor-controls">
                    <select
                        value={refreshInterval}
                        onChange={(e) => setRefreshInterval(Number(e.target.value))}
                        className="refresh-select"
                    >
                        <option value={3000}>Refresh: 3s</option>
                        <option value={5000}>Refresh: 5s</option>
                        <option value={10000}>Refresh: 10s</option>
                    </select>
                </div>
            </div>

            {/* Deviation Alerts */}
            {deviations.length > 0 && (
                <div className="alert-section">
                    <h3>⚠️ Score Deviation Alerts</h3>
                    <div className="deviation-list">
                        {deviations.map((dev, idx) => (
                            <div key={idx} className={`deviation-card ${dev.severity}`}>
                                <div className="deviation-info">
                                    <strong>Judge:</strong> {judges.find(j => j.id === dev.judge_id)?.name || 'Unknown'}
                                    <br />
                                    <strong>Contestant:</strong> {contestants.find(c => c.id === dev.contestant_id)?.name || 'Unknown'}
                                    <br />
                                    <strong>Criteria:</strong> {criteria.find(c => c.id === dev.criteria_id)?.name || 'Unknown'}
                                </div>
                                <div className="deviation-stats">
                                    <div className="stat">
                                        <span className="stat-label">Score:</span>
                                        <span className="stat-value">{dev.score}</span>
                                    </div>
                                    <div className="stat">
                                        <span className="stat-label">Mean:</span>
                                        <span className="stat-value">{dev.mean}</span>
                                    </div>
                                    <div className="stat">
                                        <span className="stat-label">Deviation:</span>
                                        <span className="stat-value danger">{dev.deviation}σ</span>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {/* Judge Progress Overview */}
            <div className="judges-overview">
                <h3>Judge Progress</h3>
                <div className="judge-cards">
                    {judges.map(judge => {
                        const progress = getJudgeProgress(judge.id);
                        const status = getJudgeStatus(judge.id);
                        return (
                            <div key={judge.id} className={`judge-card ${status}`}>
                                <div className="judge-avatar">{judge.name.charAt(0)}</div>
                                <div className="judge-info">
                                    <h4>{judge.name}</h4>
                                    <div className="progress-bar-container">
                                        <div
                                            className="progress-bar-fill"
                                            style={{ width: `${progress}%` }}
                                        />
                                    </div>
                                    <span className="progress-text">{Math.round(progress)}% Complete</span>
                                </div>
                                <div className={`status-indicator ${status}`}>
                                    {status === 'complete' && '✓'}
                                    {status === 'in-progress' && '⏳'}
                                    {status === 'not-started' && '○'}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Scoring Matrix */}
            <div className="scoring-matrix-section">
                <h3>Scoring Matrix</h3>
                <div className="matrix-table-wrapper">
                    <table className="scoring-matrix">
                        <thead>
                            <tr>
                                <th>Contestant</th>
                                {judges.map(judge => (
                                    <th key={judge.id}>{judge.name}</th>
                                ))}
                            </tr>
                        </thead>
                        <tbody>
                            {contestants.map(contestant => (
                                <tr key={contestant.id}>
                                    <td className="contestant-cell">
                                        <strong>#{contestant.pageant_number}</strong> {contestant.name}
                                    </td>
                                    {judges.map(judge => {
                                        const status = scoringMatrix[contestant.id]?.[judge.id];
                                        return (
                                            <td key={judge.id} className={`matrix-cell ${status}`}>
                                                {status === 'scored' ? '✓' : '—'}
                                            </td>
                                        );
                                    })}
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    );
}

export default ChiefAdjudicator;
