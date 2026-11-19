// Fills an EMPTY demo database with a fictional pageant so the ad can show real screens.
// Never point this at a live event: it creates branding, rounds, judges and scores.
//
//   API=http://localhost:8091 ADMIN_KEY=... node scripts/seed-demo.mjs > demo-keys.json

import { avatarDataUrl } from './avatars.mjs';

const API = process.env.API || 'http://localhost:8091';
const ADMIN_KEY = process.env.ADMIN_KEY;
if (!ADMIN_KEY) {
  console.error('Set ADMIN_KEY to the demo backend admin key.');
  process.exit(1);
}

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(2026);

let token = '';
async function call(method, path, body, headers = {}) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && !headers['X-Access-Key'] ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

const login = await call('POST', '/admin/login', { admin_key: ADMIN_KEY });
token = login.token;

const existing = await call('GET', '/admin/contestants');
if (Array.isArray(existing) && existing.length > 0) {
  console.error('This database already has contestants; refusing to seed over it.');
  process.exit(1);
}

const branding = await call('POST', '/admin/branding', {
  event_name: 'Miss Riverside 2026',
  primary_color: '#2557D6',
  secondary_color: '#0D1527',
  accent_color: '#E3A92B',
  background_color: '#0D1527',
  text_color: '#F8FAFC',
  font_family: 'Inter',
  theme: 'dark',
  show_powered_by: true,
  projector_title: 'Miss Riverside 2026',
  projector_subtitle: 'Coronation Night',
  footer_text: 'Riverside Events Council',
  category_mode: 'female_only',
  divisions: [{ id: 'female', name: 'Female', icon: '👑', color: '#E3A92B', description: 'Miss Riverside' }],
});
await call('POST', `/admin/branding/${branding.id}/activate`);

const top5 = await call('POST', '/admin/cuts', { name: 'Top 5', description: 'Finalists', count: 5 });

const roundSpecs = [
  {
    name: 'Preliminary', order: 1, weight: 40, status: 'Live', qualification: 'All contestants',
    criteria: [['Beauty & Poise', 40], ['Stage Presence', 30], ['Communication', 30]],
  },
  {
    name: 'Evening Gown', order: 2, weight: 30, status: 'Live', qualification: 'All contestants',
    criteria: [['Elegance', 50], ['Poise & Carriage', 30], ['Overall Impact', 20]],
  },
  {
    name: 'Final Q&A', order: 3, weight: 30, status: 'Upcoming', qualification: 'Top 5 advance', cut_id: top5.id,
    criteria: [['Substance of Answer', 50], ['Delivery', 30], ['Confidence', 20]],
  },
];

const rounds = [];
for (const spec of roundSpecs) {
  const { criteria, ...fields } = spec;
  const round = await call('POST', '/admin/rounds', { description: '', ...fields });
  round.criteria = [];
  for (const [name, weight] of criteria) {
    round.criteria.push(
      await call('POST', '/admin/criteria', { name, description: '', max_score: 10, weight, round_id: round.id }),
    );
  }
  rounds.push(round);
}

const contestantSpecs = [
  ['Amelia Hart', 22, 'North District'],
  ['Bianca Moreno', 24, 'Harbor View'],
  ['Chloe Bennett', 21, 'Old Town'],
  ['Daniela Cruz', 23, 'Riverside East'],
  ['Elena Park', 25, 'Hillcrest'],
  ['Fiona Reyes', 20, 'Lakeside'],
  ['Grace Lim', 22, 'West Bay'],
  ['Hannah Ortiz', 24, 'Pine Ridge'],
  ['Isla Navarro', 21, 'Market Square'],
  ['Julia Santos', 23, 'South Gate'],
  ['Kara Mendoza', 26, 'Bridgeport'],
  ['Lena Torres', 22, 'Maple Heights'],
];
const contestants = [];
for (const [i, [name, age, location]] of contestantSpecs.entries()) {
  contestants.push(
    await call('POST', '/admin/contestants', {
      pageant_number: i + 1, name, age, location, category: 'Female', status: 'Active', image_url: avatarDataUrl(name), description: '',
    }),
  );
}

const judgeSpecs = [
  ['Dr. Elena Ruiz', 'Chief Adjudicator'],
  ['Marco Villareal', 'Judge'],
  ['Sofia Chen', 'Judge'],
  ['James Okafor', 'Judge'],
  ['Patricia Gomez', 'Judge'],
];
const judges = [];
for (const [name, role] of judgeSpecs) {
  judges.push(
    await call('POST', '/admin/judges', {
      name, role, email: '', status: 'Active', round_ids: rounds.map((r) => r.id),
    }),
  );
}

// Each contestant has a level; judges add a small bias and every mark a little noise.
const level = contestants.map(() => 7.4 + rand() * 1.9);
const bias = judges.map(() => (rand() - 0.5) * 0.5);
const mark = (ci, ji) => {
  const v = level[ci] + bias[ji] + (rand() - 0.5) * 0.8;
  return Math.round(Math.min(10, Math.max(5, v)) * 10) / 10;
};

async function score(judge, contestant, criterion) {
  await call(
    'POST',
    '/judge/scores',
    { contestant_id: contestant.id, criteria_id: criterion.id, score: mark(contestants.indexOf(contestant), judges.indexOf(judge)), comments: '' },
    { 'X-Access-Key': judge.access_key },
  );
}

const [prelim, gown] = rounds;
for (const judge of judges) {
  for (const contestant of contestants) {
    for (const criterion of prelim.criteria) await score(judge, contestant, criterion);
  }
}
// Evening Gown is mid-round: the first eight are done, number nine is half scored.
for (const [ji, judge] of judges.entries()) {
  const upTo = ji < 3 ? 9 : 8;
  for (const contestant of contestants.slice(0, upTo)) {
    for (const criterion of gown.criteria) await score(judge, contestant, criterion);
  }
}

const { criteria: _unused, ...prelimFields } = prelim;
await call('PUT', `/admin/rounds/${prelim.id}`, { ...prelimFields, status: 'Completed' });

console.log(
  JSON.stringify(
    {
      branding_id: branding.id,
      rounds: rounds.map((r) => ({ id: r.id, name: r.name })),
      judges: judges.map((j) => ({ name: j.name, role: j.role, access_key: j.access_key })),
    },
    null,
    2,
  ),
);
