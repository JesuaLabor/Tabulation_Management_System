// Deterministic demo event used by the admin visual tests. Times are relative to NOW so the
// frozen test clock always produces the same "x min ago" labels and activity chart.
export const NOW = new Date('2026-10-21T10:00:00Z');
const minutesAgo = (m) => new Date(NOW.getTime() - m * 60000).toISOString();

const male = { id: 'male', name: 'Male', icon: '👨', color: '#3b82f6', description: 'Mister / Male Division' };
const female = { id: 'female', name: 'Female', icon: '👩', color: '#ec4899', description: 'Miss / Female Division' };

export const branding = {
  id: 'brand1',
  event_name: 'Aurora Pageant 2026',
  event_logo: '',
  primary_color: '#7c3aed',
  secondary_color: '#6366f1',
  accent_color: '#14b8a6',
  background_color: '#0f172a',
  text_color: '#ffffff',
  font_family: "'Playfair Display', Georgia, serif",
  theme: 'royal',
  show_powered_by: true,
  projector_title: 'Live Results',
  projector_subtitle: 'Grand Coronation Night',
  footer_text: '',
  category_mode: 'both',
  divisions: [male, female],
  is_active: true,
};

export const brandings = [branding, { ...branding, id: 'brand2', event_name: 'Spring Rehearsal', is_active: false }];

export const cuts = [
  { id: 'cut1', name: 'Top 10 semifinalists', description: 'Preliminary and gown scores', count: 10 },
  { id: 'cut2', name: 'Top 3 finalists', description: 'Final question only', count: 3 },
];

export const rounds = [
  { id: 'r1', name: 'Preliminaries', description: '', order: 1, weight: 60, status: 'Completed', qualification: 'Top 10 advance', scheduled_date: '2026-10-20T00:00:00Z', contestant_count: 6, cut_id: 'cut1', is_locked: true, tiebreaker_rule: '' },
  { id: 'r2', name: 'Evening gown', description: '', order: 2, weight: 40, status: 'Live', qualification: '', scheduled_date: '2026-10-21T00:00:00Z', contestant_count: 6, cut_id: 'cut1', is_locked: false, tiebreaker_rule: '' },
  { id: 'r3', name: 'Final question', description: '', order: 3, weight: 100, status: 'Upcoming', qualification: 'Winner crowned', scheduled_date: '0001-01-01T00:00:00Z', contestant_count: 3, cut_id: 'cut2', is_locked: false, tiebreaker_rule: '' },
];

export const criteria = [
  { id: 'c1', round_id: 'r1', name: 'Beauty of face', description: 'Symmetry, radiance and expression', max_score: 10, weight: 50 },
  { id: 'c2', round_id: 'r1', name: 'Poise', description: 'Posture and confidence on stage', max_score: 10, weight: 30 },
  { id: 'c3', round_id: 'r1', name: 'Intelligence', description: '', max_score: 10, weight: 20 },
  { id: 'c4', round_id: 'r2', name: 'Gown design', description: '', max_score: 10, weight: 60 },
  { id: 'c5', round_id: 'r2', name: 'Stage presence', description: '', max_score: 10, weight: 40 },
  { id: 'c6', round_id: 'r3', name: 'Answer quality', description: '', max_score: 10, weight: 70 },
];

export const contestants = [
  { id: 'p1', pageant_number: 1, name: 'Maria Santos', age: 24, category: 'Female', status: 'Active', image_url: '', location: 'Cebu City', description: '' },
  { id: 'p2', pageant_number: 2, name: 'Andrea Lim', age: 22, category: 'Female', status: 'Active', image_url: '', location: 'Davao', description: '' },
  { id: 'p3', pageant_number: 3, name: 'Bea Villanueva', age: 23, category: 'Female', status: 'Eliminated', image_url: '', location: 'Iloilo', description: '' },
  { id: 'p4', pageant_number: 4, name: 'Carlos Reyes', age: 25, category: 'Male', status: 'Active', image_url: '', location: 'Manila', description: '' },
  { id: 'p5', pageant_number: 5, name: 'Diego Ramos', age: 26, category: 'Male', status: 'Active', image_url: '', location: 'Baguio', description: '' },
  { id: 'p6', pageant_number: 6, name: 'Enzo Tan', age: 21, category: 'Male', status: 'Withdrawn', image_url: '', location: 'Bacolod', description: '' },
];

export const judges = [
  { id: 'j1', name: 'Ana Reyes', email: 'ana@example.com', role: 'Chief Adjudicator', status: 'Active', access_key: 'K7QM-2XRP-9HDT', round_ids: ['r1', 'r2', 'r3'] },
  { id: 'j2', name: 'Ben Cruz', email: 'ben@example.com', role: 'Judge', status: 'Active', access_key: 'P4WN-8ZKA-3RYE', round_ids: ['r1', 'r2'] },
  { id: 'j3', name: 'Carla Dizon', email: 'carla@example.com', role: 'Judge', status: 'Accepted', access_key: 'H2VD-6MUQ-T9LC', round_ids: ['r1', 'r2'] },
  { id: 'j4', name: 'Dan Uy', email: 'dan@example.com', role: 'Guest Judge', status: 'Pending', access_key: 'X5FB-J3NG-7SKW', round_ids: [] },
];

function buildScores() {
  const list = [];
  let n = 0;
  const panel = ['j1', 'j2', 'j3'];
  contestants.forEach((c, ci) => {
    panel.forEach((j, ji) => {
      ['c1', 'c2', 'c3'].forEach((crit, k) => {
        n += 1;
        // Ben (j2) scores the first contestant's beauty far lower than the panel, to exercise the outlier list.
        const score = j === 'j2' && c.id === 'p1' && crit === 'c1' ? 3 : 9 - ((ci + ji + k) % 4) * 0.5;
        list.push({ id: `s${n}`, contestant_id: c.id, judge_id: j, criteria_id: crit, round_id: 'r1', score, comments: '', created_at: minutesAgo(600 - n), updated_at: minutesAgo(600 - n) });
      });
      // Evening gown: Ana finished, Ben half way, Carla not started.
      const gown = j === 'j1' ? ['c4', 'c5'] : j === 'j2' && ci < 3 ? ['c4'] : [];
      gown.forEach((crit, k) => {
        n += 1;
        list.push({ id: `s${n}`, contestant_id: c.id, judge_id: j, criteria_id: crit, round_id: 'r2', score: 8.5 - ((ci + k) % 3) * 0.5, comments: '', created_at: minutesAgo(30 - ci), updated_at: minutesAgo(30 - ci) });
      });
    });
  });
  return list;
}

export const scores = buildScores();

// Ranked the way the server ranks: Andrea and Diego tie on the total, and the tie-break rule
// (the Q&A answer) puts Andrea ahead.
const tieNote = 'Tie broken by Answer quality';
const totals = [
  { contestant_id: 'p1', contestant_name: 'Maria Santos', pageant_number: 1, category: 'Female', total_score: 128.5, weighted_score: 86.42, average_score: 8.57, rank: 1 },
  { contestant_id: 'p4', contestant_name: 'Carlos Reyes', pageant_number: 4, category: 'Male', total_score: 126, weighted_score: 84.1, average_score: 8.4, rank: 2 },
  { contestant_id: 'p2', contestant_name: 'Andrea Lim', pageant_number: 2, category: 'Female', total_score: 124.5, weighted_score: 83.75, average_score: 8.3, rank: 3, tie_break: tieNote },
  { contestant_id: 'p5', contestant_name: 'Diego Ramos', pageant_number: 5, category: 'Male', total_score: 124.5, weighted_score: 83.75, average_score: 8.3, rank: 4, tie_break: tieNote },
  { contestant_id: 'p3', contestant_name: 'Bea Villanueva', pageant_number: 3, category: 'Female', total_score: 119, weighted_score: 79.2, average_score: 7.93, rank: 5 },
  { contestant_id: 'p6', contestant_name: 'Enzo Tan', pageant_number: 6, category: 'Male', total_score: 112, weighted_score: 74.6, average_score: 7.47, rank: 6 },
];

export const totalScores = { scores: totals, max_possible_weighted_score: 100 };

export const roundScores = {
  scores: totals.slice(0, 4).flatMap((t, i) => [
    { ...t, round_id: 'r1', round_name: 'Preliminaries', weighted_score: 88 - i * 1.5, rank: i + 1, tie_break: undefined },
    { ...t, round_id: 'r2', round_name: 'Evening gown', weighted_score: 84 - i * 2, rank: i + 1, tie_break: undefined },
  ]),
  max_possible_weighted_score: 100,
};

export const cutScores = {
  scores: totals.map((t, i) => ({ ...t, cut_id: 'cut2', cut_name: 'Top 3 finalists', weighted_score: 90 - i * 2.5, rank: i + 1, tie_break: undefined })),
  max_possible_weighted_score: 100,
};

export const judgeScores = judges.slice(0, 3).flatMap((j, ji) =>
  totals.slice(0, 3).map((t, i) => ({ ...t, judge_id: j.id, judge_name: j.name, total_score: 26 - i - ji, average_score: 8.6 - i * 0.3 })),
);

export const criteriaScores = criteria.slice(0, 2).flatMap((c, ci) =>
  totals.slice(0, 3).map((t, i) => ({ ...t, criteria_id: c.id, criteria_name: c.name, total_score: 27 - i - ci, average_score: 9 - i * 0.3 })),
);

export const auditLogs = [
  { id: 'a1', entity_type: 'score', entity_id: '64f0000000000000000000a1', action: 'update', user_type: 'judge', user_name: 'Ben Cruz', ip_address: '192.168.1.24', timestamp: minutesAgo(12), changes: { score: '7 → 3' }, old_value: { score: 7, comments: '' }, new_value: { score: 3, comments: '' } },
  { id: 'a2', entity_type: 'round', entity_id: '64f0000000000000000000a2', action: 'update', user_type: 'admin', user_name: 'Admin', ip_address: '192.168.1.2', timestamp: minutesAgo(45), changes: { status: 'Upcoming → Live' }, old_value: { name: 'Evening gown', status: 'Upcoming', is_locked: false }, new_value: { name: 'Evening gown', status: 'Live', is_locked: false } },
  { id: 'a3', entity_type: 'contestant', entity_id: '64f0000000000000000000a3', action: 'delete', user_type: 'admin', user_name: 'Admin', ip_address: '192.168.1.2', timestamp: minutesAgo(130), changes: {} },
  { id: 'a4', entity_type: 'criteria', entity_id: '64f0000000000000000000a4', action: 'create', user_type: 'admin', user_name: 'Admin', ip_address: '192.168.1.2', timestamp: minutesAgo(300), changes: { name: 'Stage presence', weight: '40' } },
  { id: 'a5', entity_type: 'score', entity_id: '64f0000000000000000000a5', action: 'create', user_type: 'judge', user_name: 'Ana Reyes', ip_address: '192.168.1.31', timestamp: minutesAgo(31), changes: { score: '8.5' } },
  { id: 'a6', entity_type: 'judge', entity_id: '64f0000000000000000000a6', action: 'update', user_type: 'admin', user_name: '', ip_address: '', timestamp: minutesAgo(60 * 30), changes: { status: 'Pending → Accepted' } },
];

export const tieBreak = { rules: [{ type: 'criterion', id: 'c6', name: 'Answer quality' }] };

// The projector mid-reveal: the last two of the top five are announced.
const placeLabels = ['Winner', '1st runner-up', '2nd runner-up', '3rd runner-up', '4th runner-up'];
const projectorStandings = totals.slice(0, 5).map((t, i) => ({
  rank: t.rank,
  label: placeLabels[i],
  contestant_name: t.contestant_name,
  pageant_number: t.pageant_number,
  category: t.category,
  weighted_score: t.weighted_score,
  percentage: t.weighted_score,
  tie_break: t.tie_break,
  revealed: i >= 3,
}));
const projectorState = { mode: 'reveal', source: 'overall', division: 'All', top_n: 5, show_scores: true, active_only: false, revealed: 2, updated_at: minutesAgo(1) };
export const projector = {
  state: projectorState,
  title: 'Overall results',
  standings: projectorStandings,
  public: { mode: 'reveal', title: 'Overall results', division: 'All', show_scores: true, total: 5, revealed: 2, entries: [], updated_at: minutesAgo(1) },
};

export const publicResults = {
  mode: 'live',
  title: 'Overall results',
  division: 'All',
  show_scores: true,
  total: totals.length,
  revealed: 0,
  entries: totals.map((t, i) => ({ rank: t.rank, label: placeLabels[i] || `${i}th runner-up`, contestant_name: t.contestant_name, pageant_number: t.pageant_number, category: t.category, weighted_score: t.weighted_score, percentage: t.weighted_score })),
  updated_at: minutesAgo(1),
};

const award = (id, name, sourceType, sourceId, division, sourceName, standings) => ({
  award: { id, name, source_type: sourceType, source_id: sourceId, division, created_at: minutesAgo(90), updated_at: minutesAgo(90) },
  source_name: sourceName,
  standings,
});
export const awardResults = [
  award('aw1', 'Best in Evening Gown', 'round', 'r2', 'All', 'Evening gown', [
    { contestant_id: 'p1', contestant_name: 'Maria Santos', pageant_number: 1, category: 'Female', weighted_score: 25.5, rank: 1 },
    { contestant_id: 'p4', contestant_name: 'Carlos Reyes', pageant_number: 4, category: 'Male', weighted_score: 24, rank: 2 },
    { contestant_id: 'p2', contestant_name: 'Andrea Lim', pageant_number: 2, category: 'Female', weighted_score: 23.5, rank: 3 },
  ]),
  award('aw2', 'Best Answer (Male)', 'criterion', 'c6', 'Male', 'Answer quality', [
    { contestant_id: 'p4', contestant_name: 'Carlos Reyes', pageant_number: 4, category: 'Male', weighted_score: 27, rank: 1 },
    { contestant_id: 'p5', contestant_name: 'Diego Ramos', pageant_number: 5, category: 'Male', weighted_score: 25.5, rank: 2 },
  ]),
  award('aw3', 'Miss Photogenic', 'criterion', 'c1', 'Female', 'Beauty of face', [
    { contestant_id: 'p1', contestant_name: 'Maria Santos', pageant_number: 1, category: 'Female', weighted_score: 27, rank: 1 },
    { contestant_id: 'p2', contestant_name: 'Andrea Lim', pageant_number: 2, category: 'Female', weighted_score: 27, rank: 1 },
    { contestant_id: 'p3', contestant_name: 'Bea Villanueva', pageant_number: 3, category: 'Female', weighted_score: 25.5, rank: 3 },
  ]),
];
