import {
  Activity,
  Award,
  ChartColumn,
  ClipboardList,
  DatabaseBackup,
  FileText,
  Layers,
  Palette,
  Presentation,
  Scale,
  Scissors,
  ShieldCheck,
  Users,
} from 'lucide-react';

export const NAV_GROUPS = [
  {
    id: 'live',
    label: 'Live',
    items: [
      { id: 'monitor', label: 'Monitor', icon: Activity },
      { id: 'projector', label: 'Projector', icon: Presentation },
      { id: 'analytics', label: 'Analytics', icon: ChartColumn },
    ],
  },
  {
    id: 'setup',
    label: 'Event setup',
    items: [
      { id: 'branding', label: 'Branding', icon: Palette },
      { id: 'cuts', label: 'Cuts', icon: Scissors },
      { id: 'rounds', label: 'Rounds', icon: Layers },
      { id: 'criteria', label: 'Criteria', icon: ClipboardList },
      { id: 'contestants', label: 'Contestants', icon: Users },
      { id: 'judges', label: 'Judges', icon: Scale },
    ],
  },
  {
    id: 'results',
    label: 'Results',
    items: [
      { id: 'reports', label: 'Reports', icon: FileText },
      { id: 'awards', label: 'Awards', icon: Award },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      { id: 'audit', label: 'Audit trail', icon: ShieldCheck },
      { id: 'backup', label: 'Backup & restore', icon: DatabaseBackup },
    ],
  },
];

export const DEFAULT_SECTION = 'monitor';

export function findNavItem(sectionId) {
  for (const group of NAV_GROUPS) {
    const item = group.items.find((entry) => entry.id === sectionId);
    if (item) return { group, item };
  }
  return null;
}

const WEIGHT_TOLERANCE = 0.05;

export function isFullWeight(total) {
  return Math.abs(total - 100) < WEIGHT_TOLERANCE;
}

export function sumWeights(items) {
  return items.reduce((sum, item) => sum + (Number(item.weight) || 0), 0);
}

export function isLiveStatus(status) {
  return String(status || '').toLowerCase() === 'live';
}

const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

// Sidebar badges: neutral counts, or a warning when a setup step is incomplete.
export function computeSetupBadges({ branding, contestants, judges, rounds, criteria, cuts }) {
  const cutIssues = cuts.filter((cut) => {
    const linked = rounds.filter((round) => round.cut_id === cut.id);
    return linked.length > 0 && !isFullWeight(sumWeights(linked));
  }).length;

  const criteriaIssues = rounds.filter(
    (round) => !isFullWeight(sumWeights(criteria.filter((item) => item.round_id === round.id))),
  ).length;

  const pendingJudges = judges.filter((judge) => judge.status === 'Pending').length;
  const unassignedJudges = judges.filter((judge) => !judge.round_ids?.length).length;

  return {
    branding: branding?.is_active
      ? null
      : { tone: 'warning', label: '!', description: 'No active branding layout' },
    cuts: cutIssues
      ? { tone: 'warning', label: cutIssues, description: `${plural(cutIssues, 'cut')} with round weights not totalling 100%` }
      : cuts.length
        ? { tone: 'neutral', label: cuts.length, description: plural(cuts.length, 'cut') }
        : null,
    rounds: rounds.length ? { tone: 'neutral', label: rounds.length, description: plural(rounds.length, 'round') } : null,
    criteria: criteriaIssues
      ? { tone: 'warning', label: criteriaIssues, description: `${plural(criteriaIssues, 'round')} with criteria weights not totalling 100%` }
      : criteria.length
        ? { tone: 'neutral', label: criteria.length, description: `${criteria.length} ${criteria.length === 1 ? 'criterion' : 'criteria'}` }
        : null,
    contestants: contestants.length
      ? { tone: 'neutral', label: contestants.length, description: plural(contestants.length, 'contestant') }
      : null,
    judges: unassignedJudges
      ? { tone: 'warning', label: unassignedJudges, description: `${plural(unassignedJudges, 'judge')} not assigned to any round` }
      : pendingJudges
        ? { tone: 'accent', label: pendingJudges, description: `${plural(pendingJudges, 'judge')} pending` }
        : judges.length
        ? { tone: 'neutral', label: judges.length, description: plural(judges.length, 'judge') }
        : null,
  };
}
