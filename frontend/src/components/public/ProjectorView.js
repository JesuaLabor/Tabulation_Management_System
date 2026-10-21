import React, { useState, useEffect, useMemo } from "react";
import { adminAPI } from "../../services/api";
import { getEffectiveDivisions, getCategoryBadge } from "../../utils/divisionPresets";
import "./ProjectorStyles.css";

function ProjectorView() {
    const [leaderboard, setLeaderboard] = useState([]);
    const [maxScore, setMaxScore] = useState(0);
    const [showScores, setShowScores] = useState(true);
    const [showRanks, setShowRanks] = useState(true);
    const [topN, setTopN] = useState(10);
    const [showControls, setShowControls] = useState(false);
    const [eventTitle, setEventTitle] = useState("Live Results");
    const [branding, setBranding] = useState(null);
    const [selectedDivision, setSelectedDivision] = useState("All"); // 'All' | or specific division

    const effectiveDivisions = useMemo(() => getEffectiveDivisions(branding), [branding]);

    const fetchActiveBranding = () => {
        adminAPI.getActiveBranding()
            .then(res => {
                if (res.data) {
                    setBranding(res.data);
                    if (res.data.event_name) setEventTitle(res.data.event_name);
                }
            })
            .catch(err => console.error("Error loading branding in projector:", err));
    };

    useEffect(() => {
        fetchActiveBranding();

        let bc;
        if (window.BroadcastChannel) {
            bc = new BroadcastChannel('branding_updates');
            bc.onmessage = (event) => {
                if (event.data === 'refresh') fetchActiveBranding();
            };
        }

        return () => {
            if (bc) bc.close();
        };
    }, []);

    useEffect(() => {
        const divs = getEffectiveDivisions(branding);
        if (divs.length === 1) {
            setSelectedDivision(divs[0].name);
        } else {
            setSelectedDivision('All');
        }
    }, [branding]);

    useEffect(() => {
        fetchLeaderboard();

        let es = null;
        let fallback = null;

        const startFallback = () => {
            if (!fallback) fallback = setInterval(fetchLeaderboard, 10000);
        };

        try {
            es = new EventSource('/api/sse/stream');
            es.addEventListener('score_update', () => fetchLeaderboard());
            es.onopen = () => { if (fallback) { clearInterval(fallback); fallback = null; } };
            es.onerror = () => { es?.close(); es = null; startFallback(); };
        } catch {
            startFallback();
        }

        return () => {
            es?.close();
            if (fallback) clearInterval(fallback);
        };
    }, [selectedDivision]);

    const fetchLeaderboard = async () => {
        try {
            const response = await adminAPI.getTotalScores(selectedDivision);
            setLeaderboard(response.data?.scores || []);
            setMaxScore(response.data?.max_possible_weighted_score || 0);
        } catch (error) {
            console.error("Error fetching projector updates:", error);
        }
    };

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen();
        } else {
            if (document.exitFullscreen) {
                document.exitFullscreen();
            }
        }
    };

    // Display only top N contestants
    const displayedLeaderboard = leaderboard.slice(0, topN);

    return (
        <div className="projector-container">
            <header className="projector-header">
                <h1>{eventTitle}</h1>
                <p>
                    Top {topN === 999 ? 'All' : topN} Contestants
                    {selectedDivision !== 'All' ? ` • ${selectedDivision.toUpperCase()} DIVISION` : ''}
                </p>
            </header>

            <div className="leaderboard-grid">
                {displayedLeaderboard.length === 0 ? (
                    <div className="waiting-message">
                        <div className="pulse-loader"></div>
                        <p>Waiting for scores...</p>
                    </div>
                ) : (
                    displayedLeaderboard.map((contestant, idx) => {
                        const rank = idx + 1;
                        const percentage = (contestant.weighted_score / (maxScore || 1)) * 100;
                        return (
                            <div
                                key={contestant.contestant_id}
                                className={`leaderboard-card ${rank <= 3 ? "top-3" : ""} rank-${rank}`}
                                style={{ animationDelay: `${idx * 0.1}s` }}
                            >
                                {showRanks && (
                                    <div className="rank-badge">
                                        {rank}
                                    </div>
                                )}
                                <div className="contestant-info-large">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                        <span className="contestant-name-large">{contestant.contestant_name}</span>
                                        {contestant.category && effectiveDivisions.length > 1 && (() => {
                                            const badge = getCategoryBadge(contestant.category, effectiveDivisions);
                                            return (
                                                <span className="badge-division" style={{ borderColor: badge.color, color: badge.color, background: `${badge.color}15` }}>
                                                    {badge.icon} {badge.name}
                                                </span>
                                            );
                                        })()}
                                    </div>
                                    <div className="contestant-meta-large">
                                        #{contestant.pageant_number}
                                        {showScores && ` • ${percentage.toFixed(2)}%`}
                                    </div>
                                </div>
                                {showScores && (
                                    <div className="score-display-large">
                                        <span className="total-score-large">{contestant.weighted_score.toFixed(2)}</span>
                                        <span className="score-label-large">Total Score</span>
                                    </div>
                                )}
                            </div>
                        );
                    })
                )}
            </div>

            {/* Control Panel */}
            <div className={`control-panel ${showControls ? 'visible' : ''}`}>
                <div className="control-header">
                    <h3>Display Settings</h3>
                    <button onClick={() => setShowControls(false)} className="close-btn">✕</button>
                </div>

                {effectiveDivisions.length > 1 && (
                    <div className="control-group">
                        <label>Division Filter:</label>
                        <select
                            value={selectedDivision}
                            onChange={(e) => setSelectedDivision(e.target.value)}
                            className="control-select"
                        >
                            <option value="All">All Divisions</option>
                            {effectiveDivisions.map(div => (
                                <option key={div.id || div.name} value={div.name}>
                                    {div.icon || '🏆'} {div.name} Division
                                </option>
                            ))}
                        </select>
                    </div>
                )}

                <div className="control-group">
                    <label>Event Title:</label>
                    <input
                        type="text"
                        value={eventTitle}
                        onChange={(e) => setEventTitle(e.target.value)}
                        className="control-input"
                    />
                </div>

                <div className="control-group">
                    <label>Show Top:</label>
                    <select value={topN} onChange={(e) => setTopN(Number(e.target.value))} className="control-select">
                        <option value={5}>Top 5</option>
                        <option value={10}>Top 10</option>
                        <option value={15}>Top 15</option>
                        <option value={20}>Top 20</option>
                        <option value={999}>All</option>
                    </select>
                </div>

                <div className="control-group">
                    <label className="checkbox-label">
                        <input
                            type="checkbox"
                            checked={showScores}
                            onChange={(e) => setShowScores(e.target.checked)}
                        />
                        Show Scores
                    </label>
                </div>

                <div className="control-group">
                    <label className="checkbox-label">
                        <input
                            type="checkbox"
                            checked={showRanks}
                            onChange={(e) => setShowRanks(e.target.checked)}
                        />
                        Show Ranks
                    </label>
                </div>
            </div>

            {/* Action Buttons */}
            <div className="action-buttons">
                <button
                    className="action-btn settings-btn"
                    onClick={() => setShowControls(!showControls)}
                    title="Display Settings"
                >
                    ⚙
                </button>
                <button
                    className="action-btn fullscreen-btn"
                    onClick={toggleFullscreen}
                    title="Toggle Fullscreen"
                >
                    ⛶
                </button>
            </div>
        </div>
    );
}

export default ProjectorView;
