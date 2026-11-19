export const CONTESTANT_STATUSES = ['Active', 'Eliminated', 'Withdrawn'];
export const JUDGE_STATUSES = ['Pending', 'Accepted', 'Active', 'Declined'];
export const ROUND_STATUSES = ['Upcoming', 'Live', 'Completed'];

const CONTESTANT_TONES = { active: 'success', eliminated: 'neutral', withdrawn: 'warning' };
const JUDGE_TONES = { pending: 'warning', accepted: 'info', active: 'success', declined: 'danger' };
const ROUND_TONES = { upcoming: 'neutral', live: 'success', completed: 'info' };

const key = (status) => String(status || '').toLowerCase();

export const contestantTone = (status) => CONTESTANT_TONES[key(status)] || 'neutral';
export const judgeTone = (status) => JUDGE_TONES[key(status)] || 'warning';
export const roundTone = (status) => ROUND_TONES[key(status)] || 'neutral';

export function normalizeRoundStatus(status) {
  const match = ROUND_STATUSES.find((s) => s.toLowerCase() === key(status));
  return match || 'Upcoming';
}

// PUT /rounds/:id overwrites every field (including the lock), so always start from the full round.
export function toRoundPayload(round, overrides = {}) {
  const merged = { ...round, ...overrides };
  return {
    name: merged.name,
    description: merged.description || '',
    order: parseInt(merged.order, 10) || 1,
    weight: parseFloat(merged.weight) || 0,
    status: normalizeRoundStatus(merged.status),
    qualification: merged.qualification || '',
    scheduled_date: merged.scheduled_date || null,
    contestant_count: parseInt(merged.contestant_count, 10) || 0,
    cut_id: merged.cut_id || null,
    is_locked: Boolean(merged.is_locked),
    tiebreaker_rule: merged.tiebreaker_rule || '',
    division: merged.division || '',
  };
}

// Splits 100% across n items with two-decimal precision; the last item absorbs rounding.
export function evenWeights(count) {
  if (count <= 0) return [];
  const base = Math.floor((100 / count) * 100) / 100;
  const weights = Array(count).fill(base);
  weights[count - 1] = Math.round((100 - base * (count - 1)) * 100) / 100;
  return weights;
}

export function formatNumber(value, digits = 2) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '—';
  return Number(value).toFixed(digits);
}

export function relativeTime(date) {
  const then = new Date(date).getTime();
  if (!Number.isFinite(then)) return '—';
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return new Date(date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}
