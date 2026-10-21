import React, { useState, useEffect, useMemo } from "react";
import { adminAPI } from "../../services/api";
import { getEffectiveDivisions, getCategoryBadge } from "../../utils/divisionPresets";
import {
  ResponsiveContainer, RadarChart, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis, Radar
} from 'recharts';
import "./AdminStyles.css";

function Reports({ showConfirm, categoryMode = 'both', activeBranding }) {
  const [totalScores, setTotalScores] = useState([]);
  const [judgeScores, setJudgeScores] = useState([]);
  const [criteriaScores, setCriteriaScores] = useState([]);
  const [roundScores, setRoundScores] = useState([]);
  const [cutScores, setCutScores] = useState([]);
  const [scores, setScores] = useState([]); // Raw scores for consensus calculation
  const [judges, setJudges] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [cuts, setCuts] = useState([]);
  const [selectedJudge, setSelectedJudge] = useState("");
  const [selectedCriteria, setSelectedCriteria] = useState("");
  const [selectedRound, setSelectedRound] = useState("");
  const [selectedCut, setSelectedCut] = useState("");
  const [selectedDivision, setSelectedDivision] = useState("All"); // 'All' | or specific division
  const [activeTab, setActiveTab] = useState("total");
  const [maxPossibleScore, setMaxPossibleScore] = useState(0);
  const [analysisContestant, setAnalysisContestant] = useState(null);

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
    fetchInitialData();
  }, []);

  const fetchInitialData = async () => {
    try {
      const [totalRes, judgesRes, criteriaRes, roundsRes, cutsRes, allScoresRes] = await Promise.all([
        adminAPI.getTotalScores(selectedDivision),
        adminAPI.getJudges(),
        adminAPI.getCriteria(),
        adminAPI.getRounds(),
        adminAPI.getCuts(),
        adminAPI.getAllScores()
      ]);

      setTotalScores(totalRes.data?.scores || []);
      setMaxPossibleScore(totalRes.data?.max_possible_weighted_score || 0);
      setJudges(judgesRes.data || []);
      setCriteria(criteriaRes.data || []);
      setRounds(roundsRes.data || []);
      setCuts(cutsRes.data || []);
      setScores(allScoresRes.data || []);
    } catch (error) {
      console.error("Error fetching initial report data:", error);
    }
  };

  const fetchTabSpecificData = async (tab) => {
    try {
      if (tab === "total") {
        const res = await adminAPI.getTotalScores(selectedDivision);
        setTotalScores(res.data?.scores || []);
        setMaxPossibleScore(res.data?.max_possible_weighted_score || 0);
      } else if (tab === "round") {
        const res = await adminAPI.getRoundScores(selectedRound, selectedDivision);
        setRoundScores(res.data?.scores || []);
        setMaxPossibleScore(res.data?.max_possible_weighted_score || 0);
      } else if (tab === "judge") {
        const res = await adminAPI.getJudgeScores(selectedJudge, selectedDivision);
        setJudgeScores(res.data || []);
      } else if (tab === "criteria") {
        const res = await adminAPI.getCriteriaScores(selectedCriteria, selectedDivision);
        setCriteriaScores(res.data || []);
      } else if (tab === "cut") {
        const res = await adminAPI.getCutScores(selectedCut, selectedDivision);
        setCutScores(res.data?.scores || []);
        setMaxPossibleScore(res.data?.max_possible_weighted_score || 0);
      }
    } catch (error) {
      console.error(`Error fetching data for ${tab}:`, error);
    }
  };

  useEffect(() => {
    fetchTabSpecificData(activeTab);
  }, [activeTab, selectedRound, selectedJudge, selectedCriteria, selectedCut, selectedDivision]);

  const handlePrint = async () => {
    try {
      let response;
      switch (activeTab) {
        case "total": response = await adminAPI.downloadTotalScoresPDF(selectedDivision); break;
        case "round": response = await adminAPI.downloadRoundScoresPDF(selectedRound, selectedDivision); break;
        case "judge": response = await adminAPI.downloadJudgeScoresPDF(selectedJudge, selectedDivision); break;
        case "criteria": response = await adminAPI.downloadCriteriaScoresPDF(selectedCriteria, selectedDivision); break;
        case "cut": response = await adminAPI.downloadCutScoresPDF(selectedCut, selectedDivision); break;
        default: return;
      }

      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${activeTab}-reports-${new Date().getTime()}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      alert("PDF Generation Failed: " + error.message);
    }
  };

  const handleDetailedSheet = async () => {
    if (!selectedRound) return alert("Please select a round first.");
    try {
      const response = await adminAPI.downloadCrossTabPDF(selectedRound);
      const blob = new Blob([response.data], { type: "application/pdf" });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `Detailed-Breakdown-${selectedRound}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
    } catch (error) {
      alert("Detailed Report Failed: " + error.message);
    }
  };

  // --- Intelligence Suite Logic ---

  const getConsensus = (contestantId) => {
    const contestantScores = scores.filter(s => s.contestant_id === contestantId);
    if (!contestantScores.length) return { label: 'N/A', class: 'info' };

    const judgeAverages = [];
    const judgeGroups = {};
    contestantScores.forEach(s => {
      if (!judgeGroups[s.judge_id]) judgeGroups[s.judge_id] = [];
      judgeGroups[s.judge_id].push(s.score);
    });

    Object.values(judgeGroups).forEach(group => {
      const avg = group.reduce((a, b) => a + b, 0) / group.length;
      judgeAverages.push(avg);
    });

    if (judgeAverages.length < 2) return { label: 'SINGLE VOTE', class: 'cons-high' };

    const mean = judgeAverages.reduce((a, b) => a + b, 0) / judgeAverages.length;
    const stdDev = Math.sqrt(judgeAverages.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / judgeAverages.length);

    if (stdDev < 5) return { label: 'HIGH CONSENSUS', class: 'cons-high' };
    if (stdDev < 15) return { label: 'SPLIT DECISION', class: 'cons-split' };
    return { label: 'POLARIZED', class: 'cons-low' };
  };

  const isTied = (rankingList, currentScore, currentIndex) => {
    const nextItem = rankingList[currentIndex + 1];
    const prevItem = rankingList[currentIndex - 1];
    return (nextItem && Math.abs(nextItem.weighted_score - currentScore) < 0.01) ||
      (prevItem && Math.abs(prevItem.weighted_score - currentScore) < 0.01);
  };

  const getRadarData = (contestantId) => {
    const cScores = scores.filter(s => s.contestant_id === contestantId);
    const roundCrit = criteria.filter(c => c.round_id === (selectedRound || rounds[0]?.id));

    return roundCrit.map(crit => {
      const critScores = cScores.filter(s => s.criteria_id === crit.id);
      const avg = critScores.length ? (critScores.reduce((a, b) => a + b.score, 0) / critScores.length) : 0;
      return {
        subject: crit.name,
        A: (avg / crit.max_score) * 100,
        fullMark: 100
      };
    });
  };

  const podiumContestants = useMemo(() => {
    if (activeTab === "total") return totalScores.slice(0, 3);
    if (activeTab === "round") return roundScores.slice(0, 3);
    if (activeTab === "cut") return cutScores.slice(0, 3);
    return [];
  }, [totalScores, roundScores, cutScores, activeTab]);

  return (
    <div className="manager-container">
      {/* Dynamic Division Selector */}
      {effectiveDivisions.length > 1 ? (
        <div className="report-division-pills">
          <button
            className={`report-division-btn ${selectedDivision === 'All' ? 'active' : ''}`}
            onClick={() => setSelectedDivision('All')}
          >
            👑 All Tracks / Divisions
          </button>
          {effectiveDivisions.map(div => {
            const divNameLower = div.name.toLowerCase();
            const divIdLower = (div.id || '').toLowerCase();
            const isActive = selectedDivision.toLowerCase() === divNameLower || selectedDivision.toLowerCase() === divIdLower;
            return (
              <button
                key={div.id || div.name}
                className={`report-division-btn ${isActive ? 'active' : ''}`}
                onClick={() => setSelectedDivision(div.name)}
                style={isActive && div.color ? { borderColor: div.color, color: div.color, background: `${div.color}20` } : {}}
              >
                {div.icon || '🏆'} {div.name} Division
              </button>
            );
          })}
        </div>
      ) : (
        <div className="report-division-pills">
          <div className="report-division-btn active" style={{ cursor: 'default' }}>
            {effectiveDivisions[0]?.icon || '🏆'} {effectiveDivisions[0]?.name} Division Official Standings
          </div>
        </div>
      )}

      {/* Premium Dashboard Header */}
      <div className="report-controls-bar">
        <div className="tab-nav-premium">
          {['total', 'round', 'judge', 'criteria', 'cut', 'scoresheets'].map(tab => (
            <button
              key={tab}
              className={`tab-btn-premium ${activeTab === tab ? 'active' : ''}`}
              onClick={() => setActiveTab(tab)}
            >
              {tab === 'total' ? '🏆 Leaderboard' :
                tab === 'round' ? '🔄 Rounds' :
                  tab === 'judge' ? '⚖️ Jury' :
                    tab === 'criteria' ? '📝 Criteria' :
                      tab === 'cut' ? '✂️ Cuts' : '📋 Sheets'}
            </button>
          ))}
        </div>

        <div className="report-action-btns">
          {activeTab === 'round' && selectedRound && (
            <button onClick={handleDetailedSheet} className="btn-report-download" style={{ marginRight: '10px', background: 'linear-gradient(135deg, #0ea5e9, #2dd4bf)' }}>
              📊 Detailed breakdown
            </button>
          )}
          <button onClick={handlePrint} className="btn-report-download">
            📥 Export Archive
          </button>
        </div>
      </div>

      {/* Winners Podium Summary */}
      {podiumContestants.length > 0 && activeTab === 'total' && (
        <div className="report-dashboard-grid">
          {podiumContestants.map((c, i) => (
            <div key={c.id || i} className={`winner-card-premium top-${i + 1}`} onClick={() => setAnalysisContestant(c)} style={{ cursor: 'pointer' }}>
              <div className="winner-medal">{i === 0 ? '👑' : i === 1 ? '🥈' : '🥉'}</div>
              <div className="podium-avatar">👤</div>
              <h4 className="winner-name">{c.contestant_name}</h4>
              <div className="winner-details">
                #{c.pageant_number} • Rank {i + 1} {c.category ? `• ${c.category}` : ''}
              </div>
              <div className="winner-score-pill">
                {c.weighted_score?.toFixed(2)} <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>PTS</span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Selection Filter Bar */}
      {['round', 'judge', 'criteria', 'cut'].includes(activeTab) && (
        <div className="filter-section" style={{ display: 'flex', alignItems: 'center', gap: '20px', background: 'rgba(15, 23, 42, 0.4)', padding: '20px', borderRadius: '16px', marginBottom: '30px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ color: '#94a3b8', fontWeight: 700, fontSize: '0.85rem' }}>FILTER:</span>
          </div>

          {activeTab === 'round' && (
            <select className="premium-input" value={selectedRound} onChange={(e) => setSelectedRound(e.target.value)} style={{ maxWidth: '300px', margin: 0 }}>
              <option value="">All Tournament Rounds</option>
              {rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          )}

          {activeTab === 'judge' && (
            <select className="premium-input" value={selectedJudge} onChange={(e) => setSelectedJudge(e.target.value)} style={{ maxWidth: '300px', margin: 0 }}>
              <option value="">All Jury Members</option>
              {judges.map(j => <option key={j.id} value={j.id}>{j.name}</option>)}
            </select>
          )}

          {activeTab === 'criteria' && (
            <select className="premium-input" value={selectedCriteria} onChange={(e) => setSelectedCriteria(e.target.value)} style={{ maxWidth: '300px', margin: 0 }}>
              <option value="">All Scoring Parameters</option>
              {criteria.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}

          {activeTab === 'cut' && (
            <select className="premium-input" value={selectedCut} onChange={(e) => setSelectedCut(e.target.value)} style={{ maxWidth: '300px', margin: 0 }}>
              <option value="">All Elimination Cuts</option>
              {cuts.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}

          <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
            <div style={{ color: '#64748b', fontSize: '0.6rem', fontWeight: 800 }}>THEORETICAL MAX</div>
            <div style={{ color: 'var(--accent-purple)', fontWeight: 800, fontSize: '1.1rem' }}>{maxPossibleScore?.toFixed(2)}</div>
          </div>
        </div>
      )}

      {/* Main Data Table */}
      {activeTab !== 'scoresheets' && (
        <div className="report-section">
          <div className="table-container">
            <table className="modern-table">
              <thead>
                {activeTab === 'total' && (
                  <tr>
                    <th className="rank-col">Rank</th>
                    <th className="number-col">#</th>
                    <th className="name-col">Candidate</th>
                    <th className="score-col">Raw pts</th>
                    <th className="weighted-col">Weighted</th>
                    <th className="percent-col">Consensus</th>
                    <th className="avg-col">Audit</th>
                  </tr>
                )}
                {(activeTab === 'round' || activeTab === 'cut') && (
                  <tr>
                    <th className="rank-col">Rank</th>
                    <th className="round-col">{activeTab === 'round' ? 'Round' : 'Cut'}</th>
                    <th className="number-col">#</th>
                    <th className="name-col">Candidate</th>
                    <th className="weighted-col">Weighted Total</th>
                    <th className="percent-col">{activeTab === 'round' ? 'Momentum' : 'Status'}</th>
                    <th className="avg-col">Normalized</th>
                  </tr>
                )}
                {(activeTab === 'judge' || activeTab === 'criteria') && (
                  <tr>
                    <th className="judge-col">{activeTab === 'judge' ? 'Judge' : 'Criterion'}</th>
                    <th className="number-col">#</th>
                    <th className="name-col">Candidate</th>
                    <th className="score-col">Total Pts</th>
                    <th className="avg-col">Average</th>
                  </tr>
                )}
              </thead>
              <tbody>
                {(() => {
                  const data = activeTab === 'total' ? totalScores :
                    activeTab === 'round' ? roundScores :
                      activeTab === 'judge' ? judgeScores :
                        activeTab === 'criteria' ? criteriaScores :
                          activeTab === 'cut' ? cutScores : [];

                  if (data.length === 0) return <tr><td colSpan="10" className="empty-state">No data available for analysis.</td></tr>;

                  const currentCut = cuts.find(c => c.id === selectedCut);
                  const rows = [];

                  data.forEach((item, idx) => {
                    const consensus = getConsensus(item.contestant_id);
                    const tied = isTied(data, item.weighted_score, idx);

                    rows.push(
                      <tr
                        key={idx}
                        className={`${tied ? 'tie-breaker-row' : ''} ${idx < 3 ? `top-${idx + 1}` : ''}`}
                        onClick={() => setAnalysisContestant(item)}
                        style={{ cursor: 'pointer' }}
                      >
                        {(activeTab === 'total' || activeTab === 'round' || activeTab === 'cut') && (
                          <td className="rank-col">
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px' }}>
                              <span className="rank-badge">{item.rank || idx + 1}</span>
                              {tied && <span className="tie-alert-icon">⚖️</span>}
                            </div>
                          </td>
                        )}
                        {activeTab === 'round' && <td className="round-col">{item.round_name}</td>}
                        {activeTab === 'cut' && <td className="cut-col">{item.cut_name}</td>}
                        {activeTab === 'judge' && <td className="judge-col">{item.judge_name}</td>}
                        {activeTab === 'criteria' && <td className="criteria-col">{item.criteria_name}</td>}
                        <td className="number-col"><span style={{ color: 'var(--accent-purple)', fontWeight: 800 }}>#{item.pageant_number}</span></td>
                        <td className="name-col">
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                            <span>{item.contestant_name}</span>
                            {item.category && effectiveDivisions.length > 1 && (() => {
                              const badge = getCategoryBadge(item.category, effectiveDivisions);
                              return (
                                <span className="badge-division" style={{ borderColor: badge.color, color: badge.color, background: `${badge.color}15` }}>
                                  {badge.icon} {badge.name}
                                </span>
                              );
                            })()}
                          </div>
                        </td>

                        {activeTab === 'total' && (
                          <>
                            <td className="score-col">{item.total_score?.toFixed(2)}</td>
                            <td className="weighted-col" style={{ fontWeight: 800 }}>{item.weighted_score?.toFixed(2)}</td>
                            <td className="percent-col"><span className={`consensus-pill ${consensus.class}`}>{consensus.label}</span></td>
                            <td className="avg-col">{item.average_score?.toFixed(2)}</td>
                          </>
                        )}
                        {(activeTab === 'round' || activeTab === 'cut') && (
                          <>
                            <td className="weighted-col" style={{ fontWeight: 800 }}>{item.weighted_score?.toFixed(2)}</td>
                            <td className="percent-col">
                              {activeTab === 'round' ? (
                                <span className={`momentum-indicator ${idx < 5 ? 'momentum-up' : 'momentum-steady'}`}>{idx < 2 ? '▲ TOP TIer' : '• STABLE'}</span>
                              ) : (
                                <span className="status-pill-monitor" style={{
                                  background: idx < (currentCut?.count ?? currentCut?.no_of_contestants ?? 100) ? 'rgba(16, 185, 129, 0.1)' : 'rgba(239, 68, 68, 0.1)',
                                  color: idx < (currentCut?.count ?? currentCut?.no_of_contestants ?? 100) ? '#10b981' : '#ef4444'
                                }}>
                                  {idx < (currentCut?.count ?? currentCut?.no_of_contestants ?? 100) ? 'ADVANCING' : 'BELOW CUT'}
                                </span>
                              )}
                            </td>
                            <td className="avg-col">{item.average_score?.toFixed(2)}</td>
                          </>
                        )}
                        {(activeTab === 'judge' || activeTab === 'criteria') && (
                          <>
                            <td className="score-col" style={{ fontWeight: 800 }}>{item.total_score?.toFixed(2)}</td>
                            <td className="avg-col">{item.average_score?.toFixed(2)}</td>
                          </>
                        )}
                      </tr>
                    );

                    if (activeTab === 'cut' && currentCut && idx + 1 === currentCut.no_of_contestants) {
                      rows.push(<tr key={`cut-off`} className="cut-off-line-row"><td colSpan="10" className="cut-off-marker"></td></tr>);
                    }
                  });
                  return rows;
                })()}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Analysis Deep Dive Modal */}
      {analysisContestant && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '850px', flexDirection: 'column', padding: '40px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '30px' }}>
              <div>
                <span style={{ color: 'var(--accent-purple)', fontWeight: 800, fontSize: '0.9rem' }}>CANDIDATE ANALYTICS</span>
                <h2 style={{ margin: '5px 0 0', fontSize: '2.2rem', color: '#1e293b' }}>{analysisContestant.contestant_name}</h2>
                <p style={{ color: '#64748b', margin: 0 }}>ID # {analysisContestant.pageant_number} • Standing: Rank {analysisContestant.rank || 'N/A'}</p>
              </div>
              <button onClick={() => setAnalysisContestant(null)} style={{ background: '#f1f5f9', border: 'none', color: '#64748b', width: '40px', height: '40px', borderRadius: '12px', cursor: 'pointer', fontSize: '1.2rem' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 0.9fr', gap: '40px' }}>
              <div className="analysis-radar-container">
                <div style={{ color: '#64748b', fontSize: '0.7rem', fontWeight: 800, textAlign: 'center', marginBottom: '20px', letterSpacing: '0.1em' }}>PERFORMANCE RADAR (%)</div>
                <ResponsiveContainer width="100%" height="90%">
                  <RadarChart cx="50%" cy="50%" outerRadius="75%" data={getRadarData(analysisContestant.contestant_id || analysisContestant.id)}>
                    <PolarGrid stroke="#e2e8f0" />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: '#64748b', fontSize: 10, fontWeight: 700 }} />
                    <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar
                      name="Candidate"
                      dataKey="A"
                      stroke="#8b5cf6"
                      fill="#8b5cf6"
                      fillOpacity={0.5}
                    />
                  </RadarChart>
                </ResponsiveContainer>
              </div>

              <div className="analysis-info">
                <div className="analysis-stat-row">
                  <div className="analysis-mini-card">
                    <div>WEIGHTED SCORE</div>
                    <div className="analysis-score-big">{analysisContestant.weighted_score?.toFixed(2)}</div>
                  </div>
                  <div className="analysis-mini-card">
                    <div>CONSENSUS</div>
                    <div className={`consensus-pill ${getConsensus(analysisContestant.contestant_id).class}`} style={{ marginTop: '8px' }}>
                      {getConsensus(analysisContestant.contestant_id).label}
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: '10px' }}>
                  <h4 style={{ color: '#1e293b', fontSize: '0.75rem', fontWeight: 900, marginBottom: '15px', letterSpacing: '0.05em' }}>SCORING BREAKDOWN</h4>
                  <div className="analysis-breakdown-scroll">
                    {getRadarData(analysisContestant.contestant_id || analysisContestant.id).map((d, i) => (
                      <div key={i} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 18px', background: 'white', borderRadius: '14px', marginBottom: '10px', border: '1px solid #f1f5f9', boxShadow: '0 2px 4px rgba(0,0,0,0.02)' }}>
                        <span style={{ fontSize: '0.85rem', color: '#475569', fontWeight: 600 }}>{d.subject}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                          <div style={{ width: '70px', height: '6px', background: '#f1f5f9', borderRadius: '3px' }}>
                            <div style={{ width: `${d.A}%`, height: '100%', background: 'linear-gradient(90deg, #8b5cf6, #d946ef)', borderRadius: '3px' }} />
                          </div>
                          <span style={{ fontSize: '0.85rem', color: '#1e293b', fontWeight: 800 }}>{d.A.toFixed(1)}%</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Score Sheets Section */}
      {activeTab === 'scoresheets' && (
        <div className="scoresheets-section">
          <div className="report-header" style={{ marginBottom: '30px' }}>
            <h3>📋 Official Tabulation Documents</h3>
          </div>

          <div className="scoresheet-options">
            <div className="scoresheet-card" style={{ background: 'white', borderRadius: '24px', border: '1px solid #e2e8f0' }}>
              <div className="winner-medal" style={{ position: 'relative', top: 0, right: 0, margin: '0 0 20px 0', background: 'rgba(56, 189, 248, 0.1)', color: '#38bdf8' }}>📝</div>
              <h4 style={{ color: '#1e293b' }}>Blank Master Form</h4>
              <p>Generate clean templates for manual judging backup.</p>
              <button className="btn-report-download" style={{ width: '100%', justifyContent: 'center', background: '#2563eb' }} onClick={handlePrint}>Export PDF</button>
            </div>

            <div className="scoresheet-card" style={{ background: 'white', borderRadius: '24px', border: '1px solid #e2e8f0' }}>
              <div className="winner-medal" style={{ position: 'relative', top: 0, right: 0, margin: '0 0 20px 0', background: 'rgba(139, 92, 246, 0.1)', color: '#a78bfa' }}>✅</div>
              <h4 style={{ color: '#1e293b' }}>Signed Results Portfolio</h4>
              <p>Final tabulated results for legal archive.</p>
              <button className="btn-report-download" style={{ width: '100%', justifyContent: 'center' }}>Export Full Set</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Reports;
