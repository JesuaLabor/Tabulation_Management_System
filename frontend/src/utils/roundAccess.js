// Which rounds a contestant is scored in. Mirrors the server's Round.Accepts (backend/internal/
// domain/models/round.go); keep the two in step.

// The divisions that have a round of their own (a separate contest, such as singing), lowercased.
export function contestDivisions(rounds) {
  return rounds.map((r) => (r.division || '').toLowerCase()).filter(Boolean);
}

// A contestant entered in chosen rounds is in those only. Otherwise a contest round takes only its
// division, and every other round leaves the contests' entrants out.
export function acceptsContestant(round, contestant, contests) {
  if (contestant.round_ids?.length) return contestant.round_ids.includes(round.id);
  const cat = (contestant.category || '').toLowerCase();
  const only = (round.division || '').toLowerCase();
  return only ? cat === only : !contests.includes(cat);
}
