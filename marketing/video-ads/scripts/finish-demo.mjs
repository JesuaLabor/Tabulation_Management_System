// Takes the seeded demo event to the end: finishes Evening Gown, then scores the Top 5 in the
// Final Q&A and closes it, so the reports show final results.
//
//   API=http://localhost:8091 ADMIN_KEY=... KEYS=demo-keys.json node scripts/finish-demo.mjs

import { readFile } from 'node:fs/promises';

const API = process.env.API || 'http://localhost:8091';
const keys = JSON.parse(await readFile(process.env.KEYS, 'utf8'));

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(7);

let token = '';
async function call(method, path, body, headers = {}) {
  const res = await fetch(`${API}/api${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(headers['X-Access-Key'] ? {} : { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} → ${res.status}: ${text}`);
  return text ? JSON.parse(text) : null;
}

token = (await call('POST', '/admin/login', { admin_key: process.env.ADMIN_KEY })).token;

const rounds = await call('GET', '/admin/rounds');
const byName = (n) => rounds.find((r) => r.name === n);
const gown = byName('Evening Gown');
const final = byName('Final Q&A');
const criteria = await call('GET', '/admin/criteria');
const contestants = await call('GET', '/admin/contestants');
const criteriaOf = (round) => criteria.filter((c) => c.round_id === round.id);

// A contestant's level carries over from the preliminary, so the story stays consistent.
const prelimTotals = await call('GET', '/admin/reports/total-scores');
const avgOf = Object.fromEntries((prelimTotals.scores || prelimTotals).map((s) => [s.contestant_id, s.average_score]));
const mark = (contestant) => {
  const v = (avgOf[contestant.id] || 8) + (rand() - 0.5) * 0.7;
  return Math.round(Math.min(10, Math.max(5, v)) * 10) / 10;
};

async function scoreAll(round, who) {
  for (const judge of keys.judges) {
    const done = new Set(
      (await call('GET', '/judge/scores', undefined, { 'X-Access-Key': judge.access_key }))
        .filter((s) => s.round_id === round.id)
        .map((s) => `${s.contestant_id}-${s.criteria_id}`),
    );
    for (const contestant of who) {
      for (const criterion of criteriaOf(round)) {
        if (done.has(`${contestant.id}-${criterion.id}`)) continue;
        await call(
          'POST',
          '/judge/scores',
          { contestant_id: contestant.id, criteria_id: criterion.id, score: mark(contestant), comments: '' },
          { 'X-Access-Key': judge.access_key },
        );
      }
    }
  }
}

const setStatus = (round, status) => call('PUT', `/admin/rounds/${round.id}`, { ...round, status });

await scoreAll(gown, contestants);
await setStatus(gown, 'Completed');

const standings = await call('GET', '/admin/reports/total-scores');
const advancing = (standings.scores || standings).slice(0, 5).map((s) => s.contestant_id);
const finalists = contestants.filter((c) => advancing.includes(c.id));
if (finalists.length !== 5) throw new Error(`Expected 5 finalists, got ${finalists.length}`);
for (const c of contestants.filter((c) => !advancing.includes(c.id))) {
  await call('PUT', `/admin/contestants/${c.id}`, { ...c, status: 'Eliminated' });
}

await setStatus(final, 'Live');
await scoreAll(final, finalists);
await setStatus(final, 'Completed');

const totals = await call('GET', '/admin/reports/total-scores');
for (const s of (totals.scores || totals).slice(0, 5)) {
  console.log(`${s.rank}. #${s.pageant_number} ${s.contestant_name}  ${s.weighted_score.toFixed(2)}`);
}
