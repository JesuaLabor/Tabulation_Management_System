import React, { useEffect, useMemo, useState } from 'react';
import { getCategoryBadge, getEffectiveDivisions } from '../../utils/divisionPresets';
import { resolveAccent } from '../../utils/color';
import { placeLabel, usePublicResults } from './usePublicResults';
import './ProjectorStyles.css';

const CROWN = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M11.562 3.266a.5.5 0 0 1 .876 0L15.39 8.87a1 1 0 0 0 1.516.294L21.183 5.5a.5.5 0 0 1 .798.519l-2.834 10.246a1 1 0 0 1-.956.734H5.81a1 1 0 0 1-.957-.734L2.02 6.02a.5.5 0 0 1 .798-.519l4.276 3.664a1 1 0 0 0 1.516-.294z" />
    <path d="M5 21h14" />
  </svg>
);

function Division({ category, divisions }) {
  if (!category || divisions.length < 2) return null;
  const badge = getCategoryBadge(category, divisions);
  return (
    <span className="pj-division" style={{ '--pj-division': badge.color }}>
      {badge.icon} {badge.name}
    </span>
  );
}

function Score({ entry }) {
  if (entry.weighted_score == null) return null;
  return (
    <div className="pj-score">
      <span className="pj-score__value">{entry.weighted_score.toFixed(2)}</span>
      {entry.percentage != null && <span className="pj-score__pct">{entry.percentage.toFixed(1)}%</span>}
    </div>
  );
}

function LiveBoard({ results, divisions }) {
  if (results.entries.length === 0) {
    return (
      <div className="pj-waiting">
        <span className="pj-waiting__pulse" aria-hidden="true" />
        <p>Waiting for scores…</p>
      </div>
    );
  }
  return (
    <ol className="pj-fit pj-board" style={{ '--slots': results.entries.length }}>
      {results.entries.map((entry, i) => (
        <li key={`${entry.pageant_number}-${entry.contestant_name}`} className={`pj-row pj-row--rank-${Math.min(entry.rank, 4)}`} style={{ animationDelay: `${i * 60}ms` }}>
          <div className="pj-row__body">
            <span className="pj-rank">{entry.rank}</span>
            <div className="pj-who">
              <span className="pj-name">{entry.contestant_name}</span>
              <span className="pj-meta">
                #{entry.pageant_number}
                <Division category={entry.category} divisions={divisions} />
                {entry.is_tied && <span className="pj-tie">Tied</span>}
              </span>
            </div>
            <Score entry={entry} />
          </div>
        </li>
      ))}
    </ol>
  );
}

// Placements are listed winner first; they are revealed from the last place up, so the newest
// reveal is always the highest place shown so far.
function RevealBoard({ results, divisions }) {
  const { total, revealed, entries } = results;
  const firstRevealed = total - revealed + 1;
  const crowned = total > 0 && revealed >= total;

  if (total === 0) {
    return (
      <div className="pj-waiting">
        <span className="pj-waiting__pulse" aria-hidden="true" />
        <p>Waiting for scores…</p>
      </div>
    );
  }

  // Every place shares the screen; once crowned, the winner's row gets more of it.
  return (
    <ol className="pj-fit pj-reveal" style={{ '--slots': total + (crowned ? 0.6 : 0) }}>
      {Array.from({ length: total }, (_, i) => {
        const position = i + 1;
        const entry = position >= firstRevealed ? entries[position - firstRevealed] : null;
        if (!entry) {
          return (
            <li key={position} className="pj-slot pj-slot--hidden">
              <div className="pj-slot__body">
                <span className="pj-slot__label">{placeLabel(position)}</span>
                <span className="pj-slot__mystery" aria-label="Not yet announced">?</span>
              </div>
            </li>
          );
        }
        const isNewest = position === firstRevealed;
        const isWinner = crowned && entry.rank === 1;
        return (
          <li
            key={position}
            className={`pj-slot pj-slot--shown${isNewest ? ' is-newest' : ''}${isWinner ? ' is-winner' : ''}`}
          >
            <div className="pj-slot__body">
              <span className="pj-slot__label">
                {isWinner && <span className="pj-slot__crown">{CROWN}</span>}
                {entry.label}
                {entry.is_tied && <span className="pj-tie">Tied</span>}
              </span>
              <span className="pj-slot__name">{entry.contestant_name}</span>
              <span className="pj-meta">
                #{entry.pageant_number}
                <Division category={entry.category} divisions={divisions} />
              </span>
              <Score entry={entry} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function HiddenScreen({ message, logo, eventName }) {
  return (
    <div className="pj-hidden">
      <div className="pj-hidden__mark">{logo ? <img src={logo} alt="" /> : CROWN}</div>
      <p className="pj-hidden__event">{eventName}</p>
      <p className="pj-hidden__message">{message || 'Results will be announced shortly.'}</p>
    </div>
  );
}

function ProjectorView() {
  const { branding, results, error } = usePublicResults();
  const divisions = useMemo(() => getEffectiveDivisions(branding), [branding]);
  const [controlsVisible, setControlsVisible] = useState(false);

  // The fullscreen button appears while the mouse moves and fades out so it never sits on the slide.
  useEffect(() => {
    let timeout;
    const show = () => {
      setControlsVisible(true);
      clearTimeout(timeout);
      timeout = setTimeout(() => setControlsVisible(false), 2500);
    };
    window.addEventListener('mousemove', show);
    return () => {
      window.removeEventListener('mousemove', show);
      clearTimeout(timeout);
    };
  }, []);

  const eventName = branding?.event_name || 'Live Results';
  const logo = branding?.event_logo;
  const accent = resolveAccent(branding?.primary_color, 'dark');
  const style = { '--pj-accent': accent, '--pj-heading-font': branding?.font_family || undefined };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  };

  let body;
  if (!results) {
    body = error ? <HiddenScreen message={error} logo={logo} eventName={eventName} /> : null;
  } else if (results.mode === 'hidden') {
    body = <HiddenScreen message={results.message} logo={logo} eventName={eventName} />;
  } else if (results.mode === 'reveal') {
    body = <RevealBoard results={results} divisions={divisions} />;
  } else {
    body = <LiveBoard results={results} divisions={divisions} />;
  }

  const showHeader = results && results.mode !== 'hidden';
  const subtitle = results
    ? [results.title, results.division && results.division !== 'All' ? `${results.division} division` : '']
        .filter(Boolean)
        .join(' · ')
    : '';

  return (
    <div className="pj" style={style}>
      {showHeader && (
        <header className="pj-header">
          {logo && <img className="pj-header__logo" src={logo} alt="" />}
          <div>
            <h1 className="pj-header__event">{eventName}</h1>
            {subtitle && <p className="pj-header__subtitle">{subtitle}</p>}
          </div>
        </header>
      )}
      <main className="pj-main">{body}</main>
      <button
        type="button"
        className={`pj-fullscreen${controlsVisible ? ' is-visible' : ''}`}
        onClick={toggleFullscreen}
        aria-label="Toggle full screen"
        title="Toggle full screen"
      >
        ⛶
      </button>
    </div>
  );
}

export default ProjectorView;
