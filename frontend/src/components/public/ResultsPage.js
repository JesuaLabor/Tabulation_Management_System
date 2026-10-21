import React, { useState, useEffect, useMemo } from 'react';
import { publicAPI, adminAPI } from '../../services/api';
import { getEffectiveDivisions, getCategoryBadge } from '../../utils/divisionPresets';

function ResultsPage() {
  const [leaderboard, setLeaderboard] = useState([]);
  const [branding, setBranding] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedDivision, setSelectedDivision] = useState('All');

  const effectiveDivisions = useMemo(() => getEffectiveDivisions(branding), [branding]);

  useEffect(() => {
    const divs = getEffectiveDivisions(branding);
    setSelectedDivision(divs.length === 1 ? divs[0].name : 'All');
  }, [branding]);

  const fetchData = async () => {
    try {
      const brandRes = await publicAPI.getActiveBranding();
      setBranding(brandRes.data);
    } catch {
      // branding optional
    }

    try {
      const resultsRes = await publicAPI.getResults();
      setLeaderboard(resultsRes.data?.scores || []);
    } catch (err) {
      if (err.response?.status === 404 || err.response?.status === 403) {
        setError('Results have not been published yet. Check back soon!');
      } else {
        // Try admin endpoint as fallback (only works if user has admin token)
        try {
          const res = await adminAPI.getTotalScores(selectedDivision);
          setLeaderboard(res.data?.scores || []);
        } catch {
          setError('Results are not available at this time.');
        }
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    // Live updates via SSE
    let es = null;
    let fallback = null;

    try {
      es = new EventSource('/api/sse');
      es.addEventListener('score_update', fetchData);
      es.onerror = () => {
        es?.close();
        es = null;
        fallback = setInterval(fetchData, 15000);
      };
    } catch {
      fallback = setInterval(fetchData, 15000);
    }

    return () => {
      es?.close();
      if (fallback) clearInterval(fallback);
    };
  }, []);

  const eventName = branding?.event_name || 'Official Results';
  const primaryColor = branding?.primary_color || '#8b5cf6';

  const filteredLeaderboard = useMemo(() => {
    if (selectedDivision === 'All') return leaderboard;
    const target = selectedDivision.toLowerCase();
    return leaderboard.filter(c => (c.category || '').toLowerCase() === target);
  }, [leaderboard, selectedDivision]);

  return (
    <div style={{
      minHeight: '100vh',
      background: 'linear-gradient(135deg, #0d1117 0%, #0d1527 50%, #13112d 100%)',
      fontFamily: branding?.font_family || 'Inter, sans-serif',
      padding: '0',
    }}>
      {/* Header */}
      <header style={{
        textAlign: 'center',
        padding: '48px 24px 32px',
        borderBottom: `1px solid rgba(255,255,255,0.06)`,
      }}>
        {branding?.event_logo && (
          <img
            src={branding.event_logo}
            alt="Logo"
            style={{ height: '60px', marginBottom: '16px', objectFit: 'contain' }}
          />
        )}
        <h1 style={{
          color: 'white',
          fontSize: 'clamp(1.6rem, 5vw, 2.8rem)',
          fontWeight: 900,
          margin: '0 0 8px',
          letterSpacing: '-0.02em',
        }}>
          {eventName}
        </h1>
        <p style={{ color: '#94a3b8', margin: 0, fontSize: '1rem' }}>
          Official Tabulation Results
          <span style={{
            display: 'inline-block', width: '8px', height: '8px',
            borderRadius: '50%', background: '#22c55e',
            marginLeft: '10px', animation: 'pulse 2s infinite',
          }} />
        </p>
      </header>

      {/* Division filter */}
      {effectiveDivisions.length > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: '10px', padding: '20px 24px 0', flexWrap: 'wrap' }}>
          <button
            onClick={() => setSelectedDivision('All')}
            style={{
              padding: '8px 20px', borderRadius: '20px', border: '1px solid',
              borderColor: selectedDivision === 'All' ? primaryColor : 'rgba(255,255,255,0.1)',
              background: selectedDivision === 'All' ? `${primaryColor}22` : 'transparent',
              color: selectedDivision === 'All' ? primaryColor : '#94a3b8',
              cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem',
            }}
          >
            All Divisions
          </button>
          {effectiveDivisions.map(div => {
            const isActive = selectedDivision.toLowerCase() === div.name.toLowerCase();
            return (
              <button
                key={div.id || div.name}
                onClick={() => setSelectedDivision(div.name)}
                style={{
                  padding: '8px 20px', borderRadius: '20px', border: '1px solid',
                  borderColor: isActive ? (div.color || primaryColor) : 'rgba(255,255,255,0.1)',
                  background: isActive ? `${div.color || primaryColor}22` : 'transparent',
                  color: isActive ? (div.color || primaryColor) : '#94a3b8',
                  cursor: 'pointer', fontWeight: 600, fontSize: '0.85rem',
                }}
              >
                {div.icon || '🏆'} {div.name}
              </button>
            );
          })}
        </div>
      )}

      {/* Content */}
      <main style={{ maxWidth: '800px', margin: '0 auto', padding: '32px 16px 64px' }}>
        {loading && (
          <div style={{ textAlign: 'center', padding: '80px 0', color: '#94a3b8' }}>
            <div style={{ width: '40px', height: '40px', border: '3px solid #334155', borderTopColor: primaryColor, borderRadius: '50%', animation: 'spin 0.8s linear infinite', margin: '0 auto 16px' }} />
            Loading results…
          </div>
        )}

        {!loading && error && (
          <div style={{ textAlign: 'center', padding: '80px 0', color: '#94a3b8' }}>
            <div style={{ fontSize: '3rem', marginBottom: '16px' }}>🏆</div>
            <p style={{ fontSize: '1.1rem' }}>{error}</p>
          </div>
        )}

        {!loading && !error && filteredLeaderboard.length === 0 && (
          <div style={{ textAlign: 'center', padding: '80px 0', color: '#94a3b8' }}>
            <div style={{ fontSize: '3rem', marginBottom: '16px' }}>⏳</div>
            <p>Scores are being tallied. Please stand by.</p>
          </div>
        )}

        {!loading && filteredLeaderboard.map((c, idx) => {
          const rank = idx + 1;
          const badge = getCategoryBadge(c.category, effectiveDivisions);
          const isTop3 = rank <= 3;
          const medalColor = rank === 1 ? '#fbbf24' : rank === 2 ? '#94a3b8' : '#ca8a04';

          return (
            <div
              key={c.contestant_id}
              style={{
                display: 'flex', alignItems: 'center', gap: '16px',
                padding: '18px 20px', marginBottom: '10px',
                background: isTop3 ? `${medalColor}08` : 'rgba(255,255,255,0.02)',
                border: `1px solid ${isTop3 ? `${medalColor}30` : 'rgba(255,255,255,0.05)'}`,
                borderRadius: '14px',
                animation: `slideIn ${0.1 + idx * 0.05}s ease-out both`,
              }}
            >
              {/* Rank badge */}
              <div style={{
                width: '36px', height: '36px', borderRadius: '50%', flexShrink: 0,
                background: isTop3 ? medalColor : 'rgba(255,255,255,0.05)',
                color: isTop3 ? '#09090b' : '#71717a',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                fontWeight: 900, fontSize: '0.9rem',
              }}>
                {rank}
              </div>

              {/* Info */}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ color: 'white', fontWeight: 700, fontSize: '1rem' }}>
                    {c.contestant_name}
                  </span>
                  {c.category && effectiveDivisions.length > 1 && (
                    <span style={{
                      padding: '2px 8px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 700,
                      border: `1px solid ${badge.color}40`, color: badge.color, background: `${badge.color}15`,
                    }}>
                      {badge.icon} {badge.name}
                    </span>
                  )}
                </div>
                <div style={{ color: '#64748b', fontSize: '0.8rem', marginTop: '2px' }}>
                  #{c.pageant_number}
                </div>
              </div>

              {/* Score */}
              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                <div style={{ color: isTop3 ? medalColor : 'white', fontWeight: 900, fontSize: '1.2rem', fontFamily: 'monospace' }}>
                  {c.weighted_score.toFixed(2)}
                </div>
                <div style={{ color: '#475569', fontSize: '0.7rem', marginTop: '1px' }}>points</div>
              </div>
            </div>
          );
        })}
      </main>

      <style>{`
        @keyframes pulse { 0%,100%{opacity:1}50%{opacity:0.4} }
        @keyframes spin { to{transform:rotate(360deg)} }
        @keyframes slideIn { from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none} }
      `}</style>
    </div>
  );
}

export default ResultsPage;
