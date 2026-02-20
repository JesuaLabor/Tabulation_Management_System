import React, { useState, useEffect } from "react";
import { adminAPI } from "../../services/api";
import "./ProjectorStyles.css";

function ProjectorView() {
    const [leaderboard, setLeaderboard] = useState([]);
    const [maxScore, setMaxScore] = useState(0);
    const [showScores, setShowScores] = useState(true);
    const [showRanks, setShowRanks] = useState(true);
    const [topN, setTopN] = useState(10);
    const [showControls, setShowControls] = useState(false);
    const [eventTitle, setEventTitle] = useState("Live Results");

    useEffect(() => {
        // Initial fetch
        fetchLeaderboard();

        // Auto-refresh every 5 seconds
        const interval = setInterval(fetchLeaderboard, 5000);
        return () => clearInterval(interval);
    }, []);

    const fetchLeaderboard = async () => {
        try {
            const response = await adminAPI.getTotalScores();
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
                <p>Top {topN} Contestants</p>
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
                                    <span className="contestant-name-large">{contestant.contestant_name}</span>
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
