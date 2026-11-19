import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Crown, ExternalLink, Eye, EyeOff, Radio, RotateCcw, Smartphone, Undo2 } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { errorMessage } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Checkbox,
  EmptyState,
  ErrorState,
  Field,
  Input,
  PageHeader,
  Segmented,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin, useLiveEvents } from './AdminContext';
import { formatNumber } from './status';
import './admin.css';

const MODES = [
  { id: 'live', label: 'Live leaderboard', icon: Radio },
  { id: 'hidden', label: 'Hidden', icon: EyeOff },
  { id: 'reveal', label: 'Winner reveal', icon: Crown },
];

const MODE_HELP = {
  live: 'Standings update on the projector as scores come in.',
  hidden: 'The projector shows your event name and a message. No names or scores reach any public screen.',
  reveal: 'Announce places one at a time, starting with the last place shown. Unannounced places never reach public screens.',
};

const PLACE_OPTIONS = [3, 5, 10, 15, 20, 0];

function ProjectorControl() {
  const { setup, divisions } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      const res = await adminAPI.getProjector();
      if (requestId !== requestRef.current) return;
      setData(res.data);
      setMessage(res.data.state.message || '');
      setError(null);
    } catch (err) {
      if (requestId === requestRef.current) setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useLiveEvents((type) => {
    if (!saving && (type === 'scores_updated' || type === 'projector_updated' || type === 'round_status_changed')) load();
  });

  const state = data?.state;
  const standings = data?.standings || [];
  const total = standings.length;
  const revealed = data?.public?.revealed || 0;

  const save = async (changes) => {
    const next = { ...state, ...changes };
    // Changing what is ranked mid-reveal would reveal a different list, so a reveal starts over.
    const reshuffles = ['mode', 'source', 'source_id', 'division', 'top_n', 'active_only'].some(
      (key) => key in changes && changes[key] !== state[key],
    );
    if (reshuffles && !('revealed' in changes)) next.revealed = 0;
    requestRef.current += 1;
    setSaving(true);
    try {
      const res = await adminAPI.updateProjector(next);
      setData(res.data);
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not update the projector.'));
      load();
    } finally {
      setSaving(false);
    }
  };

  const sourceValue = state ? (state.source === 'overall' ? 'overall' : `${state.source}:${state.source_id}`) : 'overall';
  const handleSource = (value) => {
    if (value === 'overall') save({ source: 'overall', source_id: '' });
    else {
      const [source, id] = value.split(':');
      save({ source, source_id: id });
    }
  };

  const nextPosition = total - revealed; // the next place to announce, counted from the top
  const nextUp = nextPosition > 0 ? standings[nextPosition - 1] : null;
  const hasTie = standings.some((row) => row.is_tied);

  const revealNext = async () => {
    if (!nextUp) return;
    if (nextPosition === 1) {
      const ok = await confirm({
        title: 'Reveal the winner?',
        message: `${nextUp.contestant_name} (#${nextUp.pageant_number}) will appear on the projector and the public results page.`,
        confirmLabel: 'Reveal winner',
      });
      if (!ok) return;
    }
    save({ revealed: revealed + 1 });
  };

  const startOver = async () => {
    const ok = await confirm({
      title: 'Start the reveal over?',
      message: 'Every announced place disappears from the projector and the public results page.',
      confirmLabel: 'Start over',
      tone: 'danger',
    });
    if (ok) save({ revealed: 0 });
  };

  const sourceGroups = useMemo(
    () => ({
      cuts: setup.cuts || [],
      rounds: [...(setup.rounds || [])].sort((a, b) => (a.order || 0) - (b.order || 0)),
    }),
    [setup.cuts, setup.rounds],
  );

  const pageActions = (
    <>
      <Button as="a" href="/results" target="_blank" rel="noreferrer" variant="secondary" icon={Smartphone} iconRight={ExternalLink}>
        Public results page
      </Button>
      <Button as="a" href="/projector" target="_blank" rel="noreferrer" variant="primary" icon={Eye} iconRight={ExternalLink}>
        Open projector
      </Button>
    </>
  );

  if (error && !data) {
    return (
      <div className="adm-section">
        <PageHeader title="Projector" description="Choose what the projector and the public results page show." actions={pageActions} />
        <Card><ErrorState onRetry={load} /></Card>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="adm-section">
        <PageHeader title="Projector" description="Choose what the projector and the public results page show." actions={pageActions} />
        <Card><SkeletonList rows={6} height={48} /></Card>
      </div>
    );
  }

  return (
    <div className="adm-section">
      <PageHeader
        title="Projector"
        description="Choose what the projector and the public results page show. Every change appears on all screens at once."
        actions={pageActions}
      />

      <div className="adm-monitor-grid">
        <div className="adm-stack">
          <Card>
            <CardHeader title="What to show" />
            <div className="adm-form">
              <Segmented label="Projector mode" items={MODES} value={state.mode} onChange={(mode) => save({ mode })} className="adm-mode-switch" />
              <p className="adm-form__note">{MODE_HELP[state.mode]}</p>

              {state.mode === 'hidden' ? (
                <Field label="Message on screen" hint="Leave empty for “Results will be announced shortly.”">
                  <Input
                    value={message}
                    maxLength={200}
                    placeholder="Results will be announced shortly."
                    onChange={(e) => setMessage(e.target.value)}
                    onBlur={() => message !== (state.message || '') && save({ message })}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                  />
                </Field>
              ) : (
                <>
                  <div className="adm-form__grid">
                    <Field label="Ranking">
                      <Select value={sourceValue} onChange={(e) => handleSource(e.target.value)} disabled={saving}>
                        <option value="overall">Overall results (all rounds)</option>
                        {sourceGroups.cuts.length > 0 && (
                          <optgroup label="Cuts">
                            {sourceGroups.cuts.map((cut) => <option key={cut.id} value={`cut:${cut.id}`}>{cut.name}</option>)}
                          </optgroup>
                        )}
                        {sourceGroups.rounds.length > 0 && (
                          <optgroup label="Rounds">
                            {sourceGroups.rounds.map((round) => <option key={round.id} value={`round:${round.id}`}>{round.name}</option>)}
                          </optgroup>
                        )}
                      </Select>
                    </Field>
                    <Field label="Division">
                      <Select value={state.division || 'All'} onChange={(e) => save({ division: e.target.value })} disabled={saving}>
                        <option value="All">All divisions</option>
                        {divisions.map((d) => <option key={d.id || d.name} value={d.name}>{d.name}</option>)}
                      </Select>
                    </Field>
                    <Field label="Places">
                      <Select value={state.top_n} onChange={(e) => save({ top_n: Number(e.target.value) })} disabled={saving}>
                        {PLACE_OPTIONS.map((n) => <option key={n} value={n}>{n === 0 ? 'Everyone' : `Top ${n}`}</option>)}
                      </Select>
                    </Field>
                  </div>
                  <Checkbox label="Show scores" checked={state.show_scores} onChange={(e) => save({ show_scores: e.target.checked })} disabled={saving} />
                  <Checkbox
                    label="Leave out eliminated and withdrawn contestants"
                    checked={state.active_only}
                    onChange={(e) => save({ active_only: e.target.checked })}
                    disabled={saving}
                  />
                </>
              )}
            </div>
          </Card>

          {state.mode === 'reveal' && (
            <Card>
              <CardHeader title="Winner reveal" description={`${revealed} of ${total} ${total === 1 ? 'place' : 'places'} announced`} />
              {total === 0 ? (
                <EmptyState icon={Crown} title="Nothing to reveal yet" description="Places appear here once judges have scored." compact />
              ) : (
                <div className="adm-reveal">
                  {nextUp ? (
                    <div className="adm-reveal__next">
                      <span className="adm-reveal__label">Next to announce · {nextUp.label}</span>
                      <span className="adm-reveal__name">{nextUp.contestant_name}</span>
                      <span className="adm-muted">#{nextUp.pageant_number}{nextUp.category ? ` · ${nextUp.category}` : ''}</span>
                    </div>
                  ) : (
                    <div className="adm-reveal__next">
                      <span className="adm-reveal__label">All places announced</span>
                      <span className="adm-reveal__name">{standings[0]?.contestant_name}</span>
                      <span className="adm-muted">is the winner</span>
                    </div>
                  )}
                  <div className="adm-reveal__actions">
                    <Button variant="primary" icon={Crown} onClick={revealNext} disabled={!nextUp || saving} loading={saving}>
                      {nextUp ? `Reveal ${nextUp.label.toLowerCase()}` : 'All revealed'}
                    </Button>
                    <Button variant="secondary" icon={Undo2} onClick={() => save({ revealed: revealed - 1 })} disabled={revealed === 0 || saving}>
                      Undo last
                    </Button>
                    <Button variant="ghost" icon={RotateCcw} onClick={startOver} disabled={revealed === 0 || saving}>
                      Start over
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          )}
        </div>

        <Card>
          <CardHeader
            title="Standings in play"
            description={[data.title, state.division !== 'All' ? `${state.division} division` : ''].filter(Boolean).join(' · ')}
          />
          {hasTie && state.mode !== 'hidden' && (
            <div className="adm-callout adm-callout--warning" role="status">
              <AlertTriangle size={16} aria-hidden="true" />
              <span>Some places are still tied. Add tie-break rules on the Rounds page before announcing them.</span>
            </div>
          )}
          {standings.length === 0 ? (
            <EmptyState icon={Crown} title="No standings yet" description="They appear once judges submit scores." compact />
          ) : (
            <ol className="adm-standings">
              {standings.map((row) => (
                <li key={`${row.rank}-${row.pageant_number}`} className={`adm-standings__row${row.revealed ? '' : ' is-pending'}`}>
                  <span className="adm-standings__rank">{row.rank}</span>
                  <span className="adm-stacked-text">
                    <span className="adm-stacked-text__title">{row.contestant_name}</span>
                    <span className="adm-stacked-text__sub">
                      {row.label} · #{row.pageant_number}
                      {row.tie_break ? ` · ${row.tie_break}` : ''}
                    </span>
                  </span>
                  <span className="adm-standings__end">
                    {row.is_tied && <Badge tone="warning">Tied</Badge>}
                    <span className="adm-num">{formatNumber(row.weighted_score)}</span>
                    {state.mode === 'hidden' ? (
                      <Badge tone="neutral" icon={EyeOff}>Hidden</Badge>
                    ) : row.revealed ? (
                      <Badge tone="success" icon={Eye}>On screen</Badge>
                    ) : (
                      <Badge tone="neutral" icon={EyeOff}>Not yet</Badge>
                    )}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>
    </div>
  );
}

export default ProjectorControl;
