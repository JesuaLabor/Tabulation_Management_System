import React, { useState, useEffect } from "react";
import { adminAPI } from "../../services/api";
import "./AdminStyles.css";

function Reports() {
  const [totalScores, setTotalScores] = useState([]);
  const [judgeScores, setJudgeScores] = useState([]);
  const [criteriaScores, setCriteriaScores] = useState([]);
  const [roundScores, setRoundScores] = useState([]);
  const [cutScores, setCutScores] = useState([]);
  const [judges, setJudges] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [cuts, setCuts] = useState([]);
  const [selectedJudge, setSelectedJudge] = useState("");
  const [selectedCriteria, setSelectedCriteria] = useState("");
  const [selectedRound, setSelectedRound] = useState("");
  const [selectedCut, setSelectedCut] = useState("");
  const [activeTab, setActiveTab] = useState("total");
  const [maxPossibleScore, setMaxPossibleScore] = useState(0);

  useEffect(() => {
    fetchTotalScores();
    fetchJudges();
    fetchCriteria();
    fetchRounds();
    fetchCuts();
  }, []);

  const fetchTotalScores = async () => {
    try {
      const response = await adminAPI.getTotalScores();
      setTotalScores(response.data?.scores || []);
      setMaxPossibleScore(response.data?.max_possible_weighted_score || 0);
    } catch (error) {
      alert("Error fetching total scores: " + error.message);
    }
  };

  const fetchJudges = async () => {
    try {
      const response = await adminAPI.getJudges();
      setJudges(response.data || []);
    } catch (error) {
      console.error("Error fetching judges:", error);
    }
  };

  const fetchCriteria = async () => {
    try {
      const response = await adminAPI.getCriteria();
      setCriteria(response.data || []);
    } catch (error) {
      console.error("Error fetching criteria:", error);
    }
  };

  const fetchRounds = async () => {
    try {
      const response = await adminAPI.getRounds();
      setRounds(response.data || []);
    } catch (error) {
      console.error("Error fetching rounds:", error);
    }
  };

  const fetchCuts = async () => {
    try {
      const response = await adminAPI.getCuts();
      setCuts(response.data || []);
    } catch (error) {
      console.error("Error fetching cuts:", error);
    }
  };

  const fetchJudgeScores = async (judgeId = "") => {
    try {
      const response = await adminAPI.getJudgeScores(judgeId);
      setJudgeScores(response.data || []);
    } catch (error) {
      alert("Error fetching judge scores: " + error.message);
    }
  };

  const fetchCriteriaScores = async (criteriaId = "") => {
    try {
      const response = await adminAPI.getCriteriaScores(criteriaId);
      setCriteriaScores(response.data || []);
    } catch (error) {
      alert("Error fetching criteria scores: " + error.message);
    }
  };

  const fetchRoundScores = async (roundId = "") => {
    try {
      const response = await adminAPI.getRoundScores(roundId);
      setRoundScores(response.data?.scores || []);
      setMaxPossibleScore(response.data?.max_possible_weighted_score || 0);
    } catch (error) {
      alert("Error fetching round scores: " + error.message);
    }
  };

  const fetchCutScores = async (cutId = "") => {
    try {
      const response = await adminAPI.getCutScores(cutId);
      setCutScores(response.data?.scores || []);
      setMaxPossibleScore(response.data?.max_possible_weighted_score || 0);
    } catch (error) {
      alert("Error fetching cut scores: " + error.message);
    }
  };

  const handleJudgeChange = (judgeId) => {
    setSelectedJudge(judgeId);
    fetchJudgeScores(judgeId);
  };

  const handleCriteriaChange = (criteriaId) => {
    setSelectedCriteria(criteriaId);
    fetchCriteriaScores(criteriaId);
  };

  const handleRoundChange = (roundId) => {
    setSelectedRound(roundId);
    fetchRoundScores(roundId);
  };

  const handleCutChange = (cutId) => {
    setSelectedCut(cutId);
    fetchCutScores(cutId);
  };

  const handlePrint = async () => {
    try {
      let response;

      switch (activeTab) {
        case "total":
          response = await adminAPI.downloadTotalScoresPDF();
          break;
        case "round":
          response = await adminAPI.downloadRoundScoresPDF(selectedRound);
          break;
        case "judge":
          response = await adminAPI.downloadJudgeScoresPDF(selectedJudge);
          break;
        case "criteria":
          response = await adminAPI.downloadCriteriaScoresPDF(selectedCriteria);
          break;
        case "cut":
          response = await adminAPI.downloadCutScoresPDF(selectedCut);
          break;
        default:
          return;
      }

      // Create a blob from the response and trigger download
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;

      // Set filename based on active tab
      const date = new Date().toISOString().split("T")[0];
      const filename = `${activeTab}-scores-${date}.pdf`;
      link.setAttribute("download", filename);

      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      alert("Error generating PDF: " + error.message);
    }
  };

  return (
    <div className="manager-container">
      <div className="header">
        <h2>Reports & Results</h2>
        <button onClick={handlePrint} className="btn-primary">
          Download PDF Report
        </button>
      </div>

      <div className="tabs">
        <button
          className={activeTab === "total" ? "tab active" : "tab"}
          onClick={() => setActiveTab("total")}
        >
          Total Scores
        </button>
        <button
          className={activeTab === "round" ? "tab active" : "tab"}
          onClick={() => {
            setActiveTab("round");
            fetchRoundScores();
          }}
        >
          Round Scores
        </button>
        <button
          className={activeTab === "judge" ? "tab active" : "tab"}
          onClick={() => {
            setActiveTab("judge");
            fetchJudgeScores();
          }}
        >
          Judge Scores
        </button>
        <button
          className={activeTab === "criteria" ? "tab active" : "tab"}
          onClick={() => {
            setActiveTab("criteria");
            fetchCriteriaScores();
          }}
        >
          Criteria Scores
        </button>
        <button
          className={activeTab === "cut" ? "tab active" : "tab"}
          onClick={() => {
            setActiveTab("cut");
            fetchCutScores();
          }}
        >
          Cut Scores
        </button>
        <button
          className={activeTab === "scoresheets" ? "tab active" : "tab"}
          onClick={() => setActiveTab("scoresheets")}
        >
          📄 Score Sheets
        </button>
      </div>

      {activeTab === "total" && (
        <div className="report-section">
          <div className="report-header">
            <div>
              <h3>🏆 Top Contestants by Weighted Score</h3>
              <p className="report-subtitle">
                Theoretical Maximum: <span className="max-score">{maxPossibleScore.toFixed(2)}</span>
              </p>
            </div>
          </div>

          <div className="table-container">
            <table className="modern-table">
              <thead>
                <tr>
                  <th className="rank-col">Rank</th>
                  <th className="number-col">Pageant #</th>
                  <th className="name-col">Name</th>
                  <th className="score-col">Total Score</th>
                  <th className="weighted-col">Weighted Score</th>
                  <th className="percent-col">Score %</th>
                  <th className="avg-col">Average Score</th>
                </tr>
              </thead>
              <tbody>
                {totalScores.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-state">
                      No scores available yet. Judges haven't submitted scores.
                    </td>
                  </tr>
                ) : (
                  totalScores.map((score, index) => {
                    const percentage = maxPossibleScore > 0
                      ? ((score.weighted_score / maxPossibleScore) * 100).toFixed(2)
                      : "0.00";

                    return (
                      <tr key={index} className={index < 3 ? `top-${index + 1}` : ''}>
                        <td className="rank-col">
                          <span className="rank-badge">{index + 1}</span>
                        </td>
                        <td className="number-col">#{score.pageant_number}</td>
                        <td className="name-col">{score.contestant_name}</td>
                        <td className="score-col">{score.total_score?.toFixed(2)}</td>
                        <td className="weighted-col">
                          <strong>{score.weighted_score?.toFixed(2)}</strong>
                        </td>
                        <td className="percent-col">
                          <span className="percentage">{percentage}%</span>
                        </td>
                        <td className="avg-col">{score.average_score?.toFixed(2)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "round" && (
        <div className="report-section">
          <div className="filter-section">
            <label>Filter by Round:</label>
            <select
              value={selectedRound}
              onChange={(e) => handleRoundChange(e.target.value)}
            >
              <option value="">All Rounds</option>
              {rounds.map((round) => (
                <option key={round.id} value={round.id}>
                  {round.name}
                </option>
              ))}
            </select>
          </div>

          <div className="report-header">
            <div>
              <h3>🎯 Scores by Round</h3>
              <p className="report-subtitle">
                Theoretical Maximum: <span className="max-score">{maxPossibleScore.toFixed(2)}</span>
              </p>
            </div>
          </div>

          <div className="table-container">
            <table className="modern-table">
              <thead>
                <tr>
                  <th className="rank-col">Rank</th>
                  <th className="round-col">Round</th>
                  <th className="weight-col">Round Weight</th>
                  <th className="number-col">Pageant #</th>
                  <th className="name-col">Contestant</th>
                  <th className="score-col">Total Score</th>
                  <th className="weighted-col">Weighted Score</th>
                  <th className="percent-col">Score %</th>
                  <th className="avg-col">Average Score</th>
                </tr>
              </thead>
              <tbody>
                {roundScores.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="empty-state">
                      No scores available for this round
                    </td>
                  </tr>
                ) : (
                  roundScores.map((score, idx) => {
                    const percentage = maxPossibleScore > 0
                      ? ((score.weighted_score / maxPossibleScore) * 100).toFixed(2)
                      : "0.00";

                    return (
                      <tr key={idx} className={score.rank <= 3 ? `top-${score.rank}` : ''}>
                        <td className="rank-col">
                          <span className="rank-badge">{score.rank}</span>
                        </td>
                        <td className="round-col">{score.round_name}</td>
                        <td className="number-col">#{score.pageant_number}</td>
                        <td className="name-col">{score.contestant_name}</td>
                        <td className="score-col">{score.total_score?.toFixed(2)}</td>
                        <td className="weighted-col">
                          <strong>{score.weighted_score?.toFixed(2)}</strong>
                        </td>
                        <td className="percent-col">
                          <span className="percentage">{percentage}%</span>
                        </td>
                        <td className="avg-col">{score.average_score?.toFixed(2)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "judge" && (
        <div className="report-section">
          <div className="filter-section">
            <label>Filter by Judge:</label>
            <select
              value={selectedJudge}
              onChange={(e) => handleJudgeChange(e.target.value)}
            >
              <option value="">All Judges</option>
              {judges.map((judge) => (
                <option key={judge.id} value={judge.id}>
                  {judge.name}
                </option>
              ))}
            </select>
          </div>
          <div className="report-header">
            <h3>⚖️ Scores by Judge</h3>
          </div>

          <div className="table-container">
            <table className="modern-table">
              <thead>
                <tr>
                  <th className="judge-col">Judge</th>
                  <th className="number-col">Pageant #</th>
                  <th className="name-col">Contestant</th>
                  <th className="score-col">Total Score</th>
                  <th className="avg-col">Average Score</th>
                </tr>
              </thead>
              <tbody>
                {judgeScores.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-state">
                      No scores available for this judge
                    </td>
                  </tr>
                ) : (
                  judgeScores.map((score, idx) => (
                    <tr key={idx}>
                      <td className="judge-col">{score.judge_name}</td>
                      <td className="number-col">#{score.pageant_number}</td>
                      <td className="name-col">{score.contestant_name}</td>
                      <td className="score-col"><strong>{score.total_score?.toFixed(2)}</strong></td>
                      <td className="avg-col">{score.average_score?.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "criteria" && (
        <div className="report-section">
          <div className="filter-section">
            <label>Filter by Criteria:</label>
            <select
              value={selectedCriteria}
              onChange={(e) => handleCriteriaChange(e.target.value)}
            >
              <option value="">All Criteria</option>
              {criteria.map((criterion) => (
                <option key={criterion.id} value={criterion.id}>
                  {criterion.name}
                </option>
              ))}
            </select>
          </div>
          <div className="report-header">
            <h3>📝 Scores by Criteria</h3>
          </div>

          <div className="table-container">
            <table className="modern-table">
              <thead>
                <tr>
                  <th className="criteria-col">Criteria</th>
                  <th className="number-col">Pageant #</th>
                  <th className="name-col">Contestant</th>
                  <th className="score-col">Total Score</th>
                  <th className="avg-col">Average Score</th>
                </tr>
              </thead>
              <tbody>
                {criteriaScores.length === 0 ? (
                  <tr>
                    <td colSpan="5" className="empty-state">
                      No scores available for this criteria
                    </td>
                  </tr>
                ) : (
                  criteriaScores.map((score, idx) => (
                    <tr key={idx}>
                      <td className="criteria-col">{score.criteria_name}</td>
                      <td className="number-col">#{score.pageant_number}</td>
                      <td className="name-col">{score.contestant_name}</td>
                      <td className="score-col"><strong>{score.total_score?.toFixed(2)}</strong></td>
                      <td className="avg-col">{score.average_score?.toFixed(2)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "cut" && (
        <div className="report-section">
          <div className="filter-section">
            <label>Filter by Cut:</label>
            <select
              value={selectedCut}
              onChange={(e) => handleCutChange(e.target.value)}
            >
              <option value="">All Cuts</option>
              {cuts.map((cut) => (
                <option key={cut.id} value={cut.id}>
                  {cut.name}
                </option>
              ))}
            </select>
          </div>
          <div className="report-header">
            <div>
              <h3>✂️ Scores by Cut</h3>
              <p className="report-subtitle">
                Theoretical Maximum: <span className="max-score">{maxPossibleScore.toFixed(2)}</span>
              </p>
            </div>
          </div>

          <div className="table-container">
            <table className="modern-table">
              <thead>
                <tr>
                  <th className="rank-col">Rank</th>
                  <th className="cut-col">Cut</th>
                  <th className="number-col">Pageant #</th>
                  <th className="name-col">Contestant</th>
                  <th className="score-col">Total Score</th>
                  <th className="weighted-col">Weighted Score</th>
                  <th className="percent-col">Score %</th>
                  <th className="avg-col">Average Score</th>
                </tr>
              </thead>
              <tbody>
                {cutScores.length === 0 ? (
                  <tr>
                    <td colSpan="8" className="empty-state">
                      No scores available for this cut
                    </td>
                  </tr>
                ) : (
                  cutScores.map((score, idx) => {
                    const percentage = maxPossibleScore > 0
                      ? ((score.weighted_score / maxPossibleScore) * 100).toFixed(2)
                      : "0.00";

                    return (
                      <tr key={idx} className={score.rank <= 3 ? `top-${score.rank}` : ''}>
                        <td className="rank-col">
                          <span className="rank-badge">{score.rank}</span>
                        </td>
                        <td className="cut-col">{score.cut_name}</td>
                        <td className="number-col">#{score.pageant_number}</td>
                        <td className="name-col">{score.contestant_name}</td>
                        <td className="score-col">{score.total_score?.toFixed(2)}</td>
                        <td className="weighted-col">
                          <strong>{score.weighted_score?.toFixed(2)}</strong>
                        </td>
                        <td className="percent-col">
                          <span className="percentage">{percentage}%</span>
                        </td>
                        <td className="avg-col">{score.average_score?.toFixed(2)}</td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {activeTab === "scoresheets" && (
        <div className="scoresheets-section">
          <h3>Printable Score Sheets</h3>
          <p className="section-description">
            Generate blank or filled score sheets for judges. Perfect for backup documentation or manual scoring.
          </p>

          <div className="scoresheet-options">
            <div className="scoresheet-card">
              <div className="card-icon">📋</div>
              <h4>Blank Score Sheet</h4>
              <p>Generate an empty score sheet template for manual scoring</p>

              <div className="form-group">
                <label>Judge (Optional):</label>
                <select value={selectedJudge} onChange={(e) => setSelectedJudge(e.target.value)}>
                  <option value="">All Judges</option>
                  {judges.map(judge => (
                    <option key={judge.id} value={judge.id}>{judge.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Round (Optional):</label>
                <select value={selectedRound} onChange={(e) => setSelectedRound(e.target.value)}>
                  <option value="">All Rounds</option>
                  {rounds.map(round => (
                    <option key={round.id} value={round.id}>{round.name}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={async () => {
                  try {
                    const params = new URLSearchParams();
                    if (selectedJudge) params.append('judge_id', selectedJudge);
                    if (selectedRound) params.append('round_id', selectedRound);

                    // Add timestamp to prevent caching
                    params.append('_t', new Date().getTime());

                    const response = await adminAPI.downloadBlankScoreSheet(params.toString());

                    let blob;
                    if (response.data instanceof Blob) {
                      blob = response.data;
                    } else {
                      // Fallback handling if something went wrong with responseType
                      blob = new Blob([response.data], { type: 'application/pdf' });
                    }

                    // Create download link
                    const url = window.URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = 'blank_score_sheet.pdf';

                    // Trigger download
                    document.body.appendChild(link);
                    link.click();

                    // Cleanup
                    setTimeout(() => {
                      document.body.removeChild(link);
                      window.URL.revokeObjectURL(url);
                    }, 100);

                  } catch (error) {
                    console.error('Download error:', error);
                    alert('Error downloading blank score sheet: ' + (error.response?.data?.message || error.message));
                  }
                }}
                className="btn-primary"
              >
                Download Blank Sheet
              </button>
            </div>

            <div className="scoresheet-card">
              <div className="card-icon">✅</div>
              <h4>Filled Score Sheet</h4>
              <p>Generate a score sheet showing what a judge has already scored</p>

              <div className="form-group">
                <label>Judge *:</label>
                <select value={selectedJudge} onChange={(e) => setSelectedJudge(e.target.value)}>
                  <option value="">Select Judge</option>
                  {judges.map(judge => (
                    <option key={judge.id} value={judge.id}>{judge.name}</option>
                  ))}
                </select>
              </div>

              <button
                onClick={async () => {
                  if (!selectedJudge) {
                    alert('Please select a judge');
                    return;
                  }

                  try {
                    // Add timestamp to prevent caching manually since we can't easily add it to the API call directly without modifying api.js
                    // But for filled sheet, we can just rely on the standard call as judgeId changes usually
                    const response = await adminAPI.downloadFilledScoreSheet(selectedJudge);

                    let blob;
                    if (response.data instanceof Blob) {
                      blob = response.data;
                    } else {
                      blob = new Blob([response.data], { type: 'application/pdf' });
                    }

                    // Create download link
                    const url = window.URL.createObjectURL(blob);
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `filled_score_sheet_${selectedJudge}.pdf`;

                    // Trigger download
                    document.body.appendChild(link);
                    link.click();

                    // Cleanup
                    setTimeout(() => {
                      document.body.removeChild(link);
                      window.URL.revokeObjectURL(url);
                    }, 100);

                  } catch (error) {
                    console.error('Download error:', error);
                    alert('Error downloading filled score sheet: ' + (error.response?.data?.message || error.message));
                  }
                }}
                className="btn-primary"
                disabled={!selectedJudge}
              >
                Download Filled Sheet
              </button>
            </div>
          </div>

          <div className="scoresheet-info">
            <h4>ℹ️ Use Cases</h4>
            <ul>
              <li><strong>Backup Documentation:</strong> Print filled sheets for official records</li>
              <li><strong>Manual Scoring:</strong> Use blank sheets if the digital system is unavailable</li>
              <li><strong>Verification:</strong> Cross-check digital scores with printed sheets</li>
              <li><strong>Archival:</strong> Keep physical copies for compliance and audits</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

export default Reports;
