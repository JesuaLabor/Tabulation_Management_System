import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Check,
  CircleDashed,
  Clock,
  Gauge,
  Layers,
  Lock,
  LockOpen,
  Scale,
  ShieldAlert,
  Trophy,
  Users,
} from 'lucide-react';
import { adminAPI } from '../../services/api';
import { getCategoryBadge, matchesDivision } from '../../utils/divisionPresets';
import { errorMessage } from '../../utils/download';
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  Dialog,
  DivisionBadge,
  EmptyState,
  ErrorState,
  LiveDot,
  Meter,
  PageHeader,
  Segmented,
  Select,
  SkeletonList,
  StatTile,
  Toolbar,
  ToolbarSpacer,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin, useLiveEvents } from './AdminContext';
import { isLiveStatus } from './nav';
import { normalizeRoundStatus, relativeTime } from './status';
import './admin.css';

const POLL_MS = 10000;

function judgeHealth(lastScoreAt, now) {
  if (!lastScoreAt) return 'new';
  const seconds = (now - lastScoreAt) / 1000;
  if (seconds > 180) return 'offline';
  if (seconds > 60) return 'idle';
  return 'online';
}

const HEALTH_LABEL = { online: 'Scoring now', idle: 'Idle', offline: 'Inactive 3+ min', new: 'No scores yet' };
const HEALTH_DOT = { online: 'live', idle: 'connecting', offline: 'offline', new: 'idle' };

function ChiefAdjudicator() {
  const { divisions, liveStatus } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [data, setData] = useState({ judges: [], contestants: [], scores: [], criteria: [], rounds: [] });
  const [status, setStatus] = useState('loading');
  const [roundId, setRoundId] = useState('');
  const [division, setDivision] = useState('All');
  const [includeInactive, setIncludeInactive] = useState(false);
  const [auditCell, setAuditCell] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const [lastUpdated, setLastUpdated] = useState(null);
  const refetchTimer = useRef(null);

  const load = useCallback(async () => {
    try {
      const [judges, contestants, scores, criteria, rounds] = await Promise.all([
        adminAPI.getJudges(),
        adminAPI.getContestants(),
        adminAPI.getAllScores(),
        adminAPI.getCriteria(),
        adminAPI.getRounds(),
      ]);
      setData({
        judges: judges.data || [],
        contestants: contestants.data || [],
        scores: scores.data || [],
        criteria: criteria.data || [],
        rounds: (rounds.data || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
      });
      setStatus('ready');
      setNow(Date.now());
      setLastUpdated(new Date());
    } catch (error) {
      console.error('Error fetching monitor data:', error);
      setStatus((current) => (current === 'ready' ? current : 'error'));
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useLiveEvents(() => {
    clearTimeout(refetchTimer.current);
    refetchTimer.current = setTimeout(load, 400);
  });

  useEffect(() => () => clearTimeout(refetchTimer.current), []);

  useEffect(() => {
    if (liveStatus === 'live') return undefined;
    const interval = setInterval(load, POLL_MS);
    return () => clearInterval(interval);
  }, [liveStatus, load]);

  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 15000);
    return () => clearInterval(tick);
  }, []);

  useEffect(() => {
    setDivision('All');
  }, [divisions]);

  useEffect(() => {
    if (data.rounds.length === 0) return;
    if (roundId && data.rounds.some((r) => r.id === roundId)) return;
    const live = data.rounds.find((r) => isLiveStatus(r.status));
    setRoundId((live || data.rounds[0]).id);
  }, [data.rounds, roundId]);

  const round = data.rounds.find((r) => r.id === roundId);

  const view = useMemo(() => {
    const criteria = data.criteria.filter((c) => c.round_id === roundId);
    const criteriaIds = new Set(criteria.map((c) => c.id));
    const judges = data.judges.filter((j) => j.round_ids?.includes(roundId));
    const contestants = data.contestants
      .filter((c) => matchesDivision(c.category, division, divisions))
      .filter((c) => includeInactive || !c.status || c.status === 'Active')
      .sort((a, b) => (Number(a.pageant_number) || 0) - (Number(b.pageant_number) || 0));
    const judgeIds = new Set(judges.map((j) => j.id));
    const contestantIds = new Set(contestants.map((c) => c.id));
    const scores = data.scores.filter((s) => criteriaIds.has(s.criteria_id));
    const inScope = scores.filter((s) => judgeIds.has(s.judge_id) && contestantIds.has(s.contestant_id));

    const cell = {};
    inScope.forEach((s) => {
      const key = `${s.contestant_id}:${s.judge_id}`;
      cell[key] = (cell[key] || 0) + 1;
    });

    const expected = judges.length * contestants.length * criteria.length;
    const submitted = inScope.length;

    const judgeProgress = judges.map((j) => {
      const done = contestants.filter((c) => criteria.length > 0 && (cell[`${c.id}:${j.id}`] || 0) >= criteria.length).length;
      return { judge: j, done };
    });
    const judgesFinished = judgeProgress.filter((p) => contestants.length > 0 && p.done === contestants.length).length;

    const remaining = Math.max(0, expected - submitted);
    const recent = inScope.filter((s) => now - new Date(s.created_at).getTime() < 120000).length;
    let eta;
    if (expected === 0) eta = '—';
    else if (remaining === 0) eta = 'Complete';
    else if (submitted === 0) eta = 'Not started';
    else if (recent < 3) eta = 'Estimating…';
    else eta = `~${Math.ceil(remaining / (recent / 2))} min`;

    const maxById = Object.fromEntries(criteria.map((c) => [c.id, Number(c.max_score) || 1]));
    const normalized = (s) => (Number(s.score) / maxById[s.criteria_id]) * 100;
    const roundMean = inScope.length ? inScope.reduce((sum, s) => sum + normalized(s), 0) / inScope.length : 0;

    const lastScoreByJudge = {};
    data.scores.forEach((s) => {
      const t = new Date(s.updated_at || s.created_at).getTime();
      if (Number.isFinite(t) && (!lastScoreByJudge[s.judge_id] || t > lastScoreByJudge[s.judge_id])) lastScoreByJudge[s.judge_id] = t;
    });

    const judgeRows = judgeProgress.map(({ judge, done }) => {
      const own = inScope.filter((s) => s.judge_id === judge.id);
      const mean = own.length ? own.reduce((sum, s) => sum + normalized(s), 0) / own.length : null;
      return {
        judge,
        done,
        health: judgeHealth(lastScoreByJudge[judge.id], now),
        lastScoreAt: lastScoreByJudge[judge.id],
        tendency: mean === null || inScope.length === 0 ? null : mean - roundMean,
      };
    });

    const standings = contestants
      .map((c) => {
        let weighted = 0;
        let weightUsed = 0;
        criteria.forEach((crit) => {
          const list = inScope.filter((s) => s.contestant_id === c.id && s.criteria_id === crit.id);
          if (list.length) {
            const avg = list.reduce((sum, s) => sum + Number(s.score), 0) / list.length;
            weighted += (avg / (Number(crit.max_score) || 1)) * Number(crit.weight || 0);
            weightUsed += Number(crit.weight || 0);
          }
        });
        const count = inScope.filter((s) => s.contestant_id === c.id).length;
        const per = judges.length * criteria.length;
        return {
          contestant: c,
          score: weightUsed > 0 ? (weighted / weightUsed) * 100 : 0,
          completion: per ? (count / per) * 100 : 0,
          hasScores: count > 0,
        };
      })
      .filter((row) => row.hasScores)
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const anomalies = [];
    const groups = {};
    inScope.forEach((s) => {
      const key = `${s.contestant_id}:${s.criteria_id}`;
      (groups[key] = groups[key] || []).push(s);
    });
    Object.values(groups).forEach((group) => {
      if (group.length < 3) return;
      const values = group.map((s) => Number(s.score));
      const mean = values.reduce((a, b) => a + b, 0) / values.length;
      const sd = Math.sqrt(values.reduce((sum, v) => sum + (v - mean) ** 2, 0) / values.length);
      if (sd <= 2) return;
      group.forEach((s) => {
        const diff = Number(s.score) - mean;
        const z = Math.abs(diff) / sd;
        if (z > 1.5) anomalies.push({ score: s, mean, diff, z, severity: z > 2.5 ? 'high' : 'medium' });
      });
    });
    anomalies.sort((a, b) => b.z - a.z);

    return {
      criteria,
      judges,
      contestants,
      cell,
      expected,
      submitted,
      judgesFinished,
      eta,
      judgeRows,
      standings,
      anomalies: anomalies.slice(0, 8),
      roundScores: scores,
    };
  }, [data, roundId, division, divisions, includeInactive, now]);

  const handleLockToggle = async () => {
    if (!round) return;
    if (!round.is_locked) {
      const ok = await confirm({
        title: `Lock ${round.name}?`,
        message: 'Judges can’t submit or change scores for this round until you unlock it.',
        confirmLabel: 'Lock round',
      });
      if (!ok) return;
    }
    try {
      if (round.is_locked) await adminAPI.unlockRound(round.id);
      else await adminAPI.lockRound(round.id);
      toast.success(round.is_locked ? `${round.name} unlocked.` : `${round.name} locked. Scores are frozen.`);
      load();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not change the lock.'));
    }
  };

  const nameOf = (list, id) => list.find((item) => item.id === id)?.name || 'Unknown';
  const pct = view.expected ? Math.round((view.submitted / view.expected) * 1000) / 10 : 0;
  const auditScores = auditCell
    ? view.roundScores.filter((s) => s.contestant_id === auditCell.contestant.id && s.judge_id === auditCell.judge.id)
    : [];

  if (status === 'loading') {
    return (
      <div className="adm-section">
        <PageHeader title="Live monitor" description="Scoring progress, judge activity and unusual scores for the selected round." />
        <SkeletonList rows={5} height={80} />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="adm-section">
        <PageHeader title="Live monitor" />
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      </div>
    );
  }

  if (data.rounds.length === 0) {
    return (
      <div className="adm-section">
        <PageHeader title="Live monitor" description="Scoring progress, judge activity and unusual scores for the selected round." />
        <EmptyState
          icon={Layers}
          title="Nothing to monitor yet"
          description="Set up your cuts, rounds, criteria, contestants and judges. Once a round goes live, scoring progress shows up here."
          action={<Button as={Link} to="/admin/rounds" variant="primary">Set up rounds</Button>}
        />
      </div>
    );
  }

  const roundStatus = normalizeRoundStatus(round?.status);

  return (
    <div className="adm-section">
      <PageHeader
        title="Live monitor"
        description="Scoring progress, judge activity and unusual scores for the selected round."
        actions={
          <>
            <div className="adm-inline-field">
              <label htmlFor="monitor-round" className="ui-sr-only">Round</label>
              <Select id="monitor-round" value={roundId} onChange={(e) => setRoundId(e.target.value)}>
                {data.rounds.map((r) => (
                  <option key={r.id} value={r.id}>
                    Stage {r.order} · {r.name}{isLiveStatus(r.status) ? ' (live)' : ''}
                  </option>
                ))}
              </Select>
            </div>
            {round && (
              <Button icon={round.is_locked ? LockOpen : Lock} onClick={handleLockToggle}>
                {round.is_locked ? 'Unlock round' : 'Lock round'}
              </Button>
            )}
          </>
        }
      />

      <Toolbar>
        {divisions.length > 1 && (
          <Segmented
            label="Division"
            value={division}
            onChange={setDivision}
            items={[{ id: 'All', label: 'All divisions' }, ...divisions.map((d) => ({ id: d.name, label: d.name, swatch: d.color }))]}
          />
        )}
        <Checkbox label="Include eliminated and withdrawn" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} />
        <ToolbarSpacer />
        <span className="adm-live-note">
          <LiveDot status={liveStatus === 'live' ? 'live' : 'connecting'} />
          {liveStatus === 'live' ? 'Updating live' : `Refreshing every ${POLL_MS / 1000}s`}
          {lastUpdated && <span className="adm-muted"> · {lastUpdated.toLocaleTimeString()}</span>}
        </span>
      </Toolbar>

      <div className="adm-kpis">
        <StatTile
          label="Round status"
          icon={round?.is_locked ? Lock : Activity}
          tone={roundStatus === 'Live' ? 'success' : 'neutral'}
          value={roundStatus}
          hint={round?.is_locked ? 'Locked · scores frozen' : roundStatus === 'Live' ? 'Judges can score' : 'Not open to judges'}
        />
        <StatTile
          label="Scores submitted"
          icon={Gauge}
          tone={pct >= 100 ? 'success' : 'neutral'}
          value={`${pct}%`}
          hint={`${view.submitted} of ${view.expected}`}
        />
        <StatTile
          label="Judges finished"
          icon={Scale}
          tone={view.judges.length && view.judgesFinished === view.judges.length ? 'success' : 'neutral'}
          value={`${view.judgesFinished} / ${view.judges.length}`}
          hint={`${view.contestants.length} contestants · ${view.criteria.length} criteria`}
        />
        <StatTile label="Time to finish" icon={Clock} value={view.eta} hint="Based on the last 2 minutes" />
      </div>

      {(view.criteria.length === 0 || view.judges.length === 0) && (
        <div className="adm-callout adm-callout--warning" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {view.criteria.length === 0 && (
              <>
                This round has no criteria. <Link to="/admin/criteria">Add criteria</Link>.{' '}
              </>
            )}
            {view.judges.length === 0 && (
              <>
                No judges are assigned to this round. <Link to="/admin/judges">Assign judges</Link>.
              </>
            )}
          </span>
        </div>
      )}

      <div className="adm-monitor-grid">
        <Card className="adm-monitor-matrix" aria-labelledby="matrix-title">
          <CardHeader
            id="matrix-title"
            title="Scoring progress"
            description="Each cell shows how many criteria a judge has scored for a contestant. Select a cell to audit it."
            actions={
              <ul className="adm-matrix-legend" aria-label="Legend">
                <li><span className="adm-cell adm-cell--complete" aria-hidden="true"><Check size={12} /></span>Done</li>
                <li><span className="adm-cell adm-cell--partial" aria-hidden="true">½</span>Partial</li>
                <li><span className="adm-cell adm-cell--none" aria-hidden="true" />None</li>
              </ul>
            }
          />
          {view.contestants.length === 0 || view.judges.length === 0 ? (
            <EmptyState compact icon={Users} title="No progress to show" description="This round needs assigned judges and active contestants." />
          ) : (
            <div className="adm-matrix-wrap">
              <table className="adm-matrix">
                <caption className="ui-sr-only">Scoring progress for {round?.name}</caption>
                <thead>
                  <tr>
                    <th scope="col" className="adm-matrix__corner">Contestant</th>
                    {view.judges.map((j) => (
                      <th key={j.id} scope="col" title={j.name}>
                        <span className="adm-matrix__judge">{j.name.split(' ')[0]}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.contestants.map((c) => (
                    <tr key={c.id}>
                      <th scope="row" className="adm-matrix__contestant">
                        <span className="adm-matrix__contestant-inner">
                          <span className="adm-number">#{c.pageant_number}</span>
                          <span className="adm-matrix__name" title={c.name}>{c.name}</span>
                          {divisions.length > 1 && division === 'All' && (
                            <span className="ui-swatch" style={{ '--swatch': getCategoryBadge(c.category, divisions).color }} aria-hidden="true" />
                          )}
                        </span>
                      </th>
                      {view.judges.map((j) => {
                        const count = view.cell[`${c.id}:${j.id}`] || 0;
                        const total = view.criteria.length;
                        const state = total > 0 && count >= total ? 'complete' : count > 0 ? 'partial' : 'none';
                        return (
                          <td key={j.id}>
                            <button
                              type="button"
                              className={`adm-cell adm-cell--${state}`}
                              onClick={() => setAuditCell({ contestant: c, judge: j })}
                              aria-label={`${c.name}, ${j.name}: ${count} of ${total} criteria scored`}
                              title={`${j.name}: ${count}/${total}`}
                            >
                              {state === 'complete' ? <Check size={13} aria-hidden="true" /> : state === 'partial' ? `${count}/${total}` : ''}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <div className="adm-monitor-side">
          <Card aria-labelledby="standings-title">
            <CardHeader id="standings-title" icon={Trophy} title="Projected top 5" description="Weighted average so far, out of 100." />
            {view.standings.length === 0 ? (
              <p className="adm-muted">Rankings appear once scores come in.</p>
            ) : (
              <ol className="adm-standings">
                {view.standings.map((row, i) => (
                  <li key={row.contestant.id}>
                    <span className={`adm-rank adm-rank--${i + 1}`}>{i + 1}</span>
                    <span className="adm-standings__who">
                      <span className="adm-standings__name">
                        #{row.contestant.pageant_number} {row.contestant.name}
                      </span>
                      <Meter size="sm" value={row.completion} tone="accent" label={undefined} />
                      <span className="adm-standings__sub">{Math.round(row.completion)}% of scores in</span>
                    </span>
                    <span className="adm-standings__score">{row.score.toFixed(1)}</span>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          <Card aria-labelledby="judges-activity-title">
            <CardHeader id="judges-activity-title" icon={Scale} title="Judges" description="Progress and scoring tendency against the panel average." />
            {view.judgeRows.length === 0 ? (
              <p className="adm-muted">No judges assigned to this round.</p>
            ) : (
              <ul className="adm-judge-activity">
                {view.judgeRows.map((row) => (
                  <li key={row.judge.id}>
                    <Avatar name={row.judge.name} size={32} />
                    <div className="adm-judge-activity__body">
                      <div className="adm-judge-activity__top">
                        <span className="adm-judge-activity__name">{row.judge.name}</span>
                        <span className="adm-judge-activity__health" title={row.lastScoreAt ? `Last score ${relativeTime(row.lastScoreAt)}` : undefined}>
                          <LiveDot status={HEALTH_DOT[row.health]} />
                          {HEALTH_LABEL[row.health]}
                        </span>
                      </div>
                      <Meter
                        size="sm"
                        value={view.contestants.length ? (row.done / view.contestants.length) * 100 : 0}
                        tone={view.contestants.length && row.done === view.contestants.length ? 'success' : 'accent'}
                        label={`${row.done} of ${view.contestants.length} contestants`}
                        valueText={
                          row.tendency === null
                            ? 'No scores yet'
                            : Math.abs(row.tendency) < 3
                              ? 'Balanced'
                              : row.tendency > 0
                                ? `+${row.tendency.toFixed(1)} lenient`
                                : `${row.tendency.toFixed(1)} strict`
                        }
                      />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card aria-labelledby="anomalies-title">
            <CardHeader
              id="anomalies-title"
              icon={ShieldAlert}
              title="Unusual scores"
              description="Scores far from the other judges’ scores for the same contestant and criterion."
              actions={view.anomalies.length > 0 && <Badge tone="warning">{view.anomalies.length}</Badge>}
            />
            {view.anomalies.length === 0 ? (
              <p className="adm-muted adm-inline-icon">
                <CircleDashed size={14} aria-hidden="true" /> No outliers detected. Needs at least 3 scores per item.
              </p>
            ) : (
              <ul className="adm-anomalies">
                {view.anomalies.map((a) => {
                  const contestant = data.contestants.find((c) => c.id === a.score.contestant_id);
                  const judge = data.judges.find((j) => j.id === a.score.judge_id);
                  return (
                    <li key={a.score.id || `${a.score.judge_id}-${a.score.contestant_id}-${a.score.criteria_id}`}>
                      <button
                        type="button"
                        className="adm-anomaly"
                        onClick={() => contestant && judge && setAuditCell({ contestant, judge })}
                      >
                        <Badge tone={a.severity === 'high' ? 'danger' : 'warning'}>{a.severity === 'high' ? 'High' : 'Watch'}</Badge>
                        <span className="adm-anomaly__text">
                          <strong>{judge?.name || 'Unknown judge'}</strong> gave #{contestant?.pageant_number} {contestant?.name || 'Unknown'}{' '}
                          <strong>{a.score.score}</strong> on {nameOf(view.criteria, a.score.criteria_id)}
                          <span className="adm-anomaly__sub">
                            Panel mean {a.mean.toFixed(1)} · {a.diff > 0 ? '+' : ''}
                            {a.diff.toFixed(1)} pts · z {a.z.toFixed(1)}
                          </span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      </div>

      <Dialog
        open={Boolean(auditCell)}
        onClose={() => setAuditCell(null)}
        title={auditCell ? `#${auditCell.contestant.pageant_number} ${auditCell.contestant.name}` : ''}
        description={auditCell ? `Scores from ${auditCell.judge.name} in ${round?.name}` : ''}
        size="md"
        footer={<Button onClick={() => setAuditCell(null)}>Close</Button>}
      >
        {auditCell && divisions.length > 1 && (
          <p className="adm-dialog-meta">
            <DivisionBadge division={getCategoryBadge(auditCell.contestant.category, divisions)} />
          </p>
        )}
        {view.criteria.length === 0 ? (
          <p className="adm-muted">This round has no criteria.</p>
        ) : (
          <table className="adm-simple-table">
            <thead>
              <tr>
                <th scope="col">Criterion</th>
                <th scope="col" className="is-right">Score</th>
                <th scope="col" className="is-right">Submitted</th>
              </tr>
            </thead>
            <tbody>
              {view.criteria.map((crit) => {
                const s = auditScores.find((x) => x.criteria_id === crit.id);
                return (
                  <tr key={crit.id}>
                    <td>
                      {crit.name}
                      {s?.comments && <span className="adm-simple-table__note">“{s.comments}”</span>}
                    </td>
                    <td className="is-right adm-num">
                      {s ? (
                        <>
                          <strong>{s.score}</strong> <span className="adm-muted">/ {crit.max_score}</span>
                        </>
                      ) : (
                        <span className="adm-muted">Not scored</span>
                      )}
                    </td>
                    <td className="is-right adm-muted">{s ? new Date(s.updated_at || s.created_at).toLocaleTimeString() : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Dialog>
    </div>
  );
}

export default ChiefAdjudicator;
