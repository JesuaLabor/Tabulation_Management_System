import React, { useMemo, useState } from 'react';
import { getCategoryBadge, getEffectiveDivisions, matchesDivision } from '../../utils/divisionPresets';
import { resolveAccent } from '../../utils/color';
import { placeLabel, usePublicResults } from './usePublicResults';
import './ResultsPage.css';

function EntryRow({ entry, divisions, showLabel }) {
  const badge = entry.category && divisions.length > 1 ? getCategoryBadge(entry.category, divisions) : null;
  return (
    <li className={`rp-row rp-row--rank-${Math.min(entry.rank, 4)}`}>
      <span className="rp-rank">{entry.rank}</span>
      <div className="rp-who">
        {showLabel && <span className="rp-label">{entry.label}</span>}
        <span className="rp-name">{entry.contestant_name}</span>
        <span className="rp-meta">
          #{entry.pageant_number}
          {badge && (
            <span className="rp-division" style={{ '--rp-division': badge.color }}>
              {badge.icon} {badge.name}
            </span>
          )}
          {entry.is_tied && <span className="rp-tie">Tied</span>}
        </span>
      </div>
      {entry.weighted_score != null && (
        <span className="rp-score">
          {entry.weighted_score.toFixed(2)}
          {entry.percentage != null && <small>{entry.percentage.toFixed(1)}%</small>}
        </span>
      )}
    </li>
  );
}

// The public results page for the audience's phones. It shows exactly what the organizer allows
// on the projector: nothing while results are hidden, and only announced places during a reveal.
function ResultsPage() {
  const { branding, results, error } = usePublicResults();
  const divisions = useMemo(() => getEffectiveDivisions(branding), [branding]);
  const [division, setDivision] = useState('All');

  const eventName = branding?.event_name || 'Official Results';
  const accent = resolveAccent(branding?.primary_color, 'dark');
  const style = { '--rp-accent': accent, '--rp-heading-font': branding?.font_family || undefined };

  // In a live leaderboard covering every division, people can narrow it to one.
  const canFilter = results?.mode === 'live' && (!results.division || results.division === 'All') && divisions.length > 1;
  const entries = useMemo(() => {
    if (!results) return [];
    if (!canFilter || division === 'All') return results.entries;
    return results.entries.filter((e) => matchesDivision(e.category, division, divisions));
  }, [results, canFilter, division, divisions]);

  let body;
  if (!results) {
    body = error ? <p className="rp-message">{error}</p> : <p className="rp-message">Loading results…</p>;
  } else if (results.mode === 'hidden') {
    body = (
      <div className="rp-hidden">
        <p className="rp-hidden__title">Results are coming</p>
        <p className="rp-message">{results.message || 'They will appear here as soon as they are announced.'}</p>
      </div>
    );
  } else if (results.mode === 'reveal') {
    const remaining = results.total - results.revealed;
    body = (
      <>
        {remaining > 0 && (
          <p className="rp-pending">
            {results.revealed === 0
              ? `${results.total} places to be announced`
              : `${remaining} more ${remaining === 1 ? 'place' : 'places'} to be announced, starting with the ${placeLabel(remaining).toLowerCase()}`}
          </p>
        )}
        <ol className="rp-list">
          {results.entries.map((entry) => (
            <EntryRow key={`${entry.rank}-${entry.contestant_name}`} entry={entry} divisions={divisions} showLabel />
          ))}
        </ol>
      </>
    );
  } else if (entries.length === 0) {
    body = <p className="rp-message">No scores yet. Check back soon.</p>;
  } else {
    body = (
      <ol className="rp-list">
        {entries.map((entry) => (
          <EntryRow key={`${entry.rank}-${entry.contestant_name}`} entry={entry} divisions={divisions} />
        ))}
      </ol>
    );
  }

  const subtitle = results && results.mode !== 'hidden'
    ? [results.title, results.division && results.division !== 'All' ? `${results.division} division` : '']
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div className="rp" style={style}>
      <header className="rp-header">
        {branding?.event_logo && <img className="rp-header__logo" src={branding.event_logo} alt="" />}
        <h1 className="rp-header__event">{eventName}</h1>
        {subtitle && <p className="rp-header__subtitle">{subtitle}</p>}
        {results?.mode === 'live' && <p className="rp-live"><span aria-hidden="true" /> Updates live</p>}
      </header>

      {canFilter && (
        <div className="rp-filter" role="group" aria-label="Division">
          {['All', ...divisions.map((d) => d.name)].map((name) => (
            <button key={name} type="button" aria-pressed={division === name} onClick={() => setDivision(name)}>
              {name}
            </button>
          ))}
        </div>
      )}

      <main className="rp-main">{body}</main>
    </div>
  );
}

export default ResultsPage;
