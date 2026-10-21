import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Cell, ReferenceLine,
} from 'recharts';
import { adminAPI } from '../../services/api';

const CARD = {
  background: 'rgba(255,255,255,0.03)',
  borderRadius: '16px',
  border: '1px solid rgba(255,255,255,0.06)',
  padding: '24px',
};

const TOOLTIP_STYLE = {
  background: '#1e293b',
  border: '1px solid #334155',
  color: 'white',
  borderRadius: '8px',
  fontSize: '0.8rem',
};

const CHART_COLORS = ['#8b5cf6', '#22c55e', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899', '#a78bfa'];

function SectionTitle({ children }) {
  return (
    <h3 style={{ color: 'white', margin: '0 0 20px', fontSize: '0.9rem', fontWeight: 700, letterSpacing: '0.08em' }}>
      {children}
    </h3>
  );
}

function AnalyticsDashboard() {
  const [scores, setScores] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [judges, setJudges] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([
      adminAPI.getAllScores(),
      adminAPI.getTotalScores(),
      adminAPI.getJudges(),
      adminAPI.getCriteria(),
    ])
      .then(([scoresRes, lbRes, judgesRes, criteriaRes]) => {
        setScores(scoresRes.data || []);
        setLeaderboard((lbRes.data?.scores || []).slice(0, 10));
        setJudges(judgesRes.data || []);
        setCriteria(criteriaRes.data || []);
      })
      .catch(() => setError('Failed to load analytics data.'))
      .finally(() => setLoading(false));
  }, []);

  const overallMean = useMemo(() => {
    if (!scores.length) return 0;
    return scores.reduce((a, b) => a + b.score, 0) / scores.length;
  }, [scores]);

  const criteriaDistribution = useMemo(() =>
    criteria.map(c => {
      const cScores = scores.filter(s => s.criteria_id === c.id);
      const avg = cScores.length
        ? cScores.reduce((a, b) => a + b.score, 0) / cScores.length
        : 0;
      const label = c.name.length > 14 ? c.name.slice(0, 14) + '…' : c.name;
      return { name: label, avg: parseFloat(avg.toFixed(1)), max: c.max_score };
    }),
    [criteria, scores]
  );

  const judgeBias = useMemo(() =>
    judges.map(j => {
      const jScores = scores.filter(s => s.judge_id === j.id);
      const avg = jScores.length
        ? jScores.reduce((a, b) => a + b.score, 0) / jScores.length
        : overallMean;
      return {
        name: j.name.split(' ')[0],
        deviation: parseFloat((avg - overallMean).toFixed(2)),
        avg: parseFloat(avg.toFixed(1)),
        count: jScores.length,
      };
    }),
    [judges, scores, overallMean]
  );

  const leaderboardData = useMemo(() =>
    leaderboard.map(c => ({
      name: `#${c.pageant_number} ${(c.contestant_name || '').split(' ')[0]}`,
      score: parseFloat(c.weighted_score.toFixed(2)),
    })),
    [leaderboard]
  );

  if (loading) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '300px', color: '#94a3b8' }}>
        Loading analytics…
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '300px', color: '#ef4444' }}>
        {error}
      </div>
    );
  }

  return (
    <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '28px' }}>
      {/* Header */}
      <div>
        <h2 style={{ color: 'white', margin: '0 0 4px', fontSize: '1.8rem' }}>Analytics Dashboard</h2>
        <p style={{ color: '#94a3b8', margin: 0, fontSize: '0.9rem' }}>
          Real-time scoring analytics and judge insights
          {overallMean > 0 && ` • Group mean: ${overallMean.toFixed(1)} pts`}
        </p>
      </div>

      {/* Top 10 Leaderboard */}
      {leaderboardData.length > 0 && (
        <div style={CARD}>
          <SectionTitle>TOP 10 OVERALL LEADERBOARD</SectionTitle>
          <ResponsiveContainer width="100%" height={Math.max(220, leaderboardData.length * 30)}>
            <BarChart data={leaderboardData} layout="vertical" margin={{ left: 10, right: 40, top: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={90} stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="score" name="Weighted Score" radius={[0, 4, 4, 0]}>
                {leaderboardData.map((_, i) => (
                  <Cell
                    key={i}
                    fill={i === 0 ? '#fbbf24' : i === 1 ? '#94a3b8' : i === 2 ? '#ca8a04' : '#8b5cf6'}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Score Distribution by Criteria */}
      {criteriaDistribution.length > 0 && (
        <div style={CARD}>
          <SectionTitle>AVERAGE SCORE BY CRITERIA</SectionTitle>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={criteriaDistribution} margin={{ left: 0, right: 20, top: 4, bottom: 24 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis dataKey="name" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} angle={-18} textAnchor="end" />
              <YAxis stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Bar dataKey="avg" name="Avg Score" radius={[4, 4, 0, 0]}>
                {criteriaDistribution.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {/* Judge Bias */}
      {judgeBias.length > 0 && (
        <div style={CARD}>
          <SectionTitle>JUDGE SCORING TENDENCY</SectionTitle>
          <p style={{ color: '#64748b', margin: '0 0 20px', fontSize: '0.75rem' }}>
            Deviation from group mean ({overallMean.toFixed(1)} pts). Positive = lenient, Negative = strict.
          </p>
          <ResponsiveContainer width="100%" height={Math.max(140, judgeBias.length * 44)}>
            <BarChart data={judgeBias} layout="vertical" margin={{ left: 10, right: 50, top: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" />
              <XAxis type="number" stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <YAxis type="category" dataKey="name" width={80} stroke="#475569" tick={{ fill: '#94a3b8', fontSize: 11 }} />
              <Tooltip
                contentStyle={TOOLTIP_STYLE}
                formatter={(val, _name, props) => [
                  `${val > 0 ? '+' : ''}${val} pts  (avg: ${props.payload.avg}, n=${props.payload.count})`,
                  'Deviation',
                ]}
              />
              <ReferenceLine x={0} stroke="#475569" strokeWidth={1} />
              <Bar dataKey="deviation" radius={[0, 4, 4, 0]}>
                {judgeBias.map((entry, i) => (
                  <Cell key={i} fill={entry.deviation > 0 ? '#22c55e' : '#ef4444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {leaderboardData.length === 0 && criteriaDistribution.length === 0 && (
        <div style={{ textAlign: 'center', padding: '80px 0', color: '#64748b' }}>
          <div style={{ fontSize: '3rem', marginBottom: '16px' }}>📊</div>
          <p>No scoring data yet. Analytics will appear once judges start submitting scores.</p>
        </div>
      )}
    </div>
  );
}

export default AnalyticsDashboard;
