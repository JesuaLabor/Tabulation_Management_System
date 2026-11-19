import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarDays,
  CircleCheck,
  Ellipsis,
  Layers,
  Lock,
  LockOpen,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Users,
} from 'lucide-react';
import { adminAPI } from '../../services/api';
import { errorMessage } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Menu,
  Meter,
  PageHeader,
  Select,
  SkeletonList,
  Textarea,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { sumWeights } from './nav';
import { ROUND_STATUSES, normalizeRoundStatus, toRoundPayload } from './status';
import { TieBreakCard } from './TieBreakCard';
import './admin.css';

const LANES = [
  { id: 'Upcoming', label: 'Upcoming', description: 'Not visible to judges yet' },
  { id: 'Live', label: 'Live', description: 'Judges can score now' },
  { id: 'Completed', label: 'Completed', description: 'Finished stages' },
];

function emptyForm(order) {
  return {
    name: '',
    description: '',
    order,
    weight: 0,
    qualification: '',
    status: 'Upcoming',
    scheduled_date: '',
    contestant_count: 0,
    cut_id: '',
    division: '',
  };
}

function hasDate(value) {
  if (!value) return false;
  const time = new Date(value).getTime();
  return Number.isFinite(time) && new Date(value).getUTCFullYear() > 1;
}

function RoundCard({ round, cutName, onEdit, onStatus, onLock, onDelete, busy }) {
  const status = normalizeRoundStatus(round.status);
  return (
    <li className={`adm-round-card adm-round-card--${status.toLowerCase()}`}>
      <div className="adm-round-card__top">
        <span className="adm-round-card__stage">Stage {round.order}</span>
        {round.is_locked && (
          <Badge tone="danger" icon={Lock}>Locked</Badge>
        )}
      </div>
      <h3 className="adm-round-card__name">{round.name}</h3>
      {round.qualification && <p className="adm-round-card__qual">{round.qualification}</p>}
      <dl className="adm-round-card__facts">
        <div>
          <dt>Cut</dt>
          <dd>{cutName || <span className="adm-muted">None</span>}</dd>
        </div>
        {round.division && (
          <div>
            <dt>Contest</dt>
            <dd>{round.division} only</dd>
          </div>
        )}
        <div>
          <dt>Weight</dt>
          <dd>{Number(round.weight || 0)}%</dd>
        </div>
        {round.contestant_count > 0 && (
          <div>
            <dt><span className="ui-sr-only">Contestants</span><Users size={13} aria-hidden="true" /></dt>
            <dd>{round.contestant_count}</dd>
          </div>
        )}
        {hasDate(round.scheduled_date) && (
          <div>
            <dt><span className="ui-sr-only">Date</span><CalendarDays size={13} aria-hidden="true" /></dt>
            <dd>{new Date(round.scheduled_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', timeZone: 'UTC' })}</dd>
          </div>
        )}
      </dl>
      <div className="adm-round-card__actions">
        {status === 'Upcoming' && (
          <Button size="sm" variant="primary" icon={Play} onClick={() => onStatus(round, 'Live')} disabled={busy}>
            Start round
          </Button>
        )}
        {status === 'Live' && (
          <Button size="sm" variant="primary" icon={CircleCheck} onClick={() => onStatus(round, 'Completed')} disabled={busy}>
            Complete
          </Button>
        )}
        {status === 'Completed' && (
          <Button size="sm" icon={RotateCcw} onClick={() => onStatus(round, 'Live')} disabled={busy}>
            Reopen
          </Button>
        )}
        <IconButton
          icon={round.is_locked ? LockOpen : Lock}
          label={round.is_locked ? `Unlock ${round.name}` : `Lock ${round.name}`}
          size="sm"
          variant="secondary"
          onClick={() => onLock(round)}
          disabled={busy}
        />
        <IconButton icon={Pencil} label={`Edit ${round.name}`} size="sm" variant="secondary" onClick={() => onEdit(round)} />
        <Menu
          label={`More actions for ${round.name}`}
          trigger={<IconButton icon={Ellipsis} label={`More actions for ${round.name}`} size="sm" />}
          items={[
            ...(status !== 'Upcoming'
              ? [{ id: 'upcoming', label: 'Move back to upcoming', icon: RotateCcw, onSelect: () => onStatus(round, 'Upcoming') }]
              : []),
            { id: 'delete', label: 'Delete round', icon: Trash2, tone: 'danger', onSelect: () => onDelete(round) },
          ]}
        />
      </div>
    </li>
  );
}

function RoundManager() {
  const { refreshSetup, divisions } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [rounds, setRounds] = useState([]);
  const [cuts, setCuts] = useState([]);
  const [criteria, setCriteria] = useState([]);
  const [status, setStatus] = useState('loading');
  const [busyId, setBusyId] = useState(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => emptyForm(1));
  const [initialForm, setInitialForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [roundsRes, cutsRes, criteriaRes] = await Promise.all([adminAPI.getRounds(), adminAPI.getCuts(), adminAPI.getCriteria()]);
      setRounds(roundsRes.data || []);
      setCuts(cutsRes.data || []);
      setCriteria(criteriaRes.data || []);
      setStatus('ready');
    } catch (error) {
      console.error('Error fetching rounds:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const cutName = (id) => cuts.find((c) => c.id === id)?.name;

  const lanes = useMemo(() => {
    const grouped = { Upcoming: [], Live: [], Completed: [] };
    [...rounds]
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .forEach((round) => grouped[normalizeRoundStatus(round.status)].push(round));
    return grouped;
  }, [rounds]);

  const weightSummary = useMemo(() => {
    const linked = cuts.map((cut) => {
      const items = rounds.filter((r) => r.cut_id === cut.id);
      return { cut, count: items.length, total: sumWeights(items) };
    });
    const cutIds = new Set(cuts.map((c) => c.id));
    const unassigned = rounds.filter((r) => !r.cut_id || !cutIds.has(r.cut_id)).length;
    return { linked: linked.filter((entry) => entry.count > 0), unassigned };
  }, [cuts, rounds]);

  const afterChange = () => {
    load();
    refreshSetup();
  };

  const saveRound = (round, overrides) => adminAPI.updateRound(round.id, toRoundPayload(round, overrides));

  const handleStatus = async (round, next) => {
    if (next === 'Upcoming' && normalizeRoundStatus(round.status) === 'Live') {
      const ok = await confirm({
        title: `Move ${round.name} back to upcoming?`,
        message: 'Judges will stop seeing this round. Scores already submitted are kept.',
        confirmLabel: 'Move to upcoming',
        tone: 'danger',
      });
      if (!ok) return;
    }
    if (next === 'Live' && normalizeRoundStatus(round.status) === 'Upcoming') {
      const others = rounds.filter((r) => r.id !== round.id && normalizeRoundStatus(r.status) === 'Live');
      const ok = await confirm({
        title: `Start ${round.name}?`,
        message: others.length
          ? `Assigned judges can score it right away. ${others.map((r) => r.name).join(', ')} ${others.length === 1 ? 'is' : 'are'} also live.`
          : 'Assigned judges can score it right away.',
        confirmLabel: 'Start round',
      });
      if (!ok) return;
    }
    setBusyId(round.id);
    try {
      await saveRound(round, { status: next });
      if (next === 'Completed' && !round.is_locked) {
        toast.success(`${round.name} is completed.`, {
          action: { label: 'Lock scores', onClick: () => handleLock({ ...round, status: next }, true) },
        });
      } else {
        toast.success(`${round.name} is now ${next.toLowerCase()}.`);
      }
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not change the round status.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleLock = async (round, skipConfirm = false) => {
    if (!round.is_locked && !skipConfirm) {
      const ok = await confirm({
        title: `Lock ${round.name}?`,
        message: 'Judges can’t submit or change scores for this round until you unlock it.',
        confirmLabel: 'Lock round',
      });
      if (!ok) return;
    }
    setBusyId(round.id);
    try {
      if (round.is_locked) await adminAPI.unlockRound(round.id);
      else await adminAPI.lockRound(round.id);
      toast.success(round.is_locked ? `${round.name} unlocked.` : `${round.name} locked. Scores are frozen.`);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not change the lock.'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (round) => {
    const criteriaCount = criteria.filter((c) => c.round_id === round.id).length;
    const ok = await confirm({
      title: `Delete ${round.name}?`,
      message: criteriaCount
        ? `Its ${criteriaCount} criteri${criteriaCount === 1 ? 'on is' : 'a are'} deleted with it. A round that already has scores can’t be deleted, so results never change. This can’t be undone.`
        : 'This round has no criteria yet. This can’t be undone.',
      confirmLabel: 'Delete round',
      tone: 'danger',
      requireText: criteriaCount ? round.name : undefined,
    });
    if (!ok) return;
    try {
      await adminAPI.deleteRound(round.id);
      toast.success(`Deleted ${round.name}.`);
      if (editing?.id === round.id) setDrawerOpen(false);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not delete the round.'));
    }
  };

  const nextOrder = rounds.reduce((max, r) => Math.max(max, Number(r.order) || 0), 0) + 1;

  const openCreate = () => {
    const fresh = emptyForm(nextOrder);
    setEditing(null);
    setForm(fresh);
    setInitialForm(fresh);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (round) => {
    const values = {
      name: round.name || '',
      description: round.description || '',
      order: round.order ?? 1,
      weight: round.weight ?? 0,
      qualification: round.qualification || '',
      status: normalizeRoundStatus(round.status),
      scheduled_date: hasDate(round.scheduled_date) ? round.scheduled_date.split('T')[0] : '',
      contestant_count: round.contestant_count || 0,
      cut_id: round.cut_id || '',
      division: round.division || '',
    };
    setEditing(round);
    setForm(values);
    setInitialForm(values);
    setErrors({});
    setDrawerOpen(true);
  };

  const dirty = drawerOpen && initialForm !== null && JSON.stringify(form) !== JSON.stringify(initialForm);
  const set = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const cutTotalWithout = (cutId) => sumWeights(rounds.filter((r) => r.cut_id === cutId && r.id !== editing?.id));
  const projectedCutTotal =
    form.cut_id && form.weight !== '' && Number.isFinite(Number(form.weight))
      ? Math.round((cutTotalWithout(form.cut_id) + Number(form.weight)) * 100) / 100
      : null;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Give the round a name.';
    const order = Number(form.order);
    if (!Number.isInteger(order) || order < 1) nextErrors.order = 'Use a whole number of 1 or more.';
    const weight = Number(form.weight);
    if (form.weight === '' || !Number.isFinite(weight) || weight < 0 || weight > 100) nextErrors.weight = 'Enter a weight between 0 and 100.';
    const count = Number(form.contestant_count);
    if (!Number.isInteger(count) || count < 0) nextErrors.contestant_count = 'Use a whole number.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const overrides = {
      name: form.name.trim(),
      description: form.description,
      order,
      weight,
      qualification: form.qualification,
      status: form.status,
      scheduled_date: form.scheduled_date ? new Date(form.scheduled_date).toISOString() : null,
      contestant_count: count,
      cut_id: form.cut_id || null,
      division: form.division,
    };

    setSaving(true);
    try {
      if (editing) await adminAPI.updateRound(editing.id, toRoundPayload(editing, overrides));
      else await adminAPI.createRound(toRoundPayload({}, overrides));
      toast.success(editing ? `Saved ${overrides.name}.` : `Created ${overrides.name}.`);
      setDrawerOpen(false);
      setEditing(null);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not save the round.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="adm-section">
      <PageHeader
        title="Rounds"
        description="The stages of your event in order. Judges see a round once it is live, and locking a round freezes its scores."
        actions={<Button variant="primary" icon={Plus} onClick={openCreate}>New round</Button>}
      />

      {status === 'loading' ? (
        <SkeletonList rows={3} height={120} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      ) : rounds.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No rounds yet"
          description="Create each stage of the competition, such as Preliminaries, Swimsuit and Final Q&A. Then link rounds to a cut and add criteria."
          action={<Button variant="primary" icon={Plus} onClick={openCreate}>New round</Button>}
        />
      ) : (
        <div className="adm-stack">
          {(weightSummary.linked.length > 0 || weightSummary.unassigned > 0) && (
            <Card>
              <CardHeader title="Round weights by cut" description="Rounds linked to the same cut should add up to 100%." />
              <div className="adm-meter-grid">
                {weightSummary.linked.map(({ cut, count, total }) => (
                  <Meter
                    key={cut.id}
                    size="sm"
                    label={`${cut.name} · ${count} round${count === 1 ? '' : 's'}`}
                    value={total}
                    target={100}
                    valueText={`${Math.round(total * 100) / 100}%`}
                  />
                ))}
              </div>
              {weightSummary.unassigned > 0 && (
                <p className="adm-muted adm-meter-grid__note">
                  {weightSummary.unassigned} round{weightSummary.unassigned === 1 ? ' is' : 's are'} not linked to a cut.
                </p>
              )}
            </Card>
          )}

          <div className="adm-lanes">
            {LANES.map((lane) => (
              <section key={lane.id} className={`adm-lane adm-lane--${lane.id.toLowerCase()}`} aria-labelledby={`lane-${lane.id}`}>
                <header className="adm-lane__header">
                  <h2 id={`lane-${lane.id}`} className="adm-lane__title">
                    {lane.label}
                    <span className="adm-lane__count">{lanes[lane.id].length}</span>
                  </h2>
                  <p className="adm-lane__description">{lane.description}</p>
                </header>
                {lanes[lane.id].length === 0 ? (
                  <p className="adm-lane__empty">No {lane.label.toLowerCase()} rounds</p>
                ) : (
                  <ul className="adm-lane__list">
                    {lanes[lane.id].map((round) => (
                      <RoundCard
                        key={round.id}
                        round={round}
                        cutName={cutName(round.cut_id)}
                        onEdit={openEdit}
                        onStatus={handleStatus}
                        onLock={handleLock}
                        onDelete={handleDelete}
                        busy={busyId === round.id}
                      />
                    ))}
                  </ul>
                )}
              </section>
            ))}
          </div>

          <TieBreakCard rounds={rounds} criteria={criteria} />
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        dirty={dirty}
        title={editing ? `Edit ${editing.name}` : 'New round'}
        description={editing?.is_locked ? 'This round is locked. Saving keeps it locked.' : 'Rounds are scored with the criteria you add to them.'}
        footer={(requestClose) => (
          <>
            {editing && (
              <Button variant="danger-ghost" icon={Trash2} className="ui-drawer__footer-start" onClick={() => handleDelete(editing)}>
                Delete
              </Button>
            )}
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="round-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Create round'}
            </Button>
          </>
        )}
      >
        <form id="round-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <Field label="Name" required error={errors.name}>
            <Input value={form.name} onChange={set('name')} placeholder="e.g. Preliminary evening gown" data-autofocus />
          </Field>
          <Field label="Guidelines for judges" hint="Optional. Shown with the round.">
            <Textarea value={form.description} onChange={set('description')} rows={3} />
          </Field>
          <div className="adm-form__grid">
            <Field label="Stage number" required error={errors.order}>
              <Input type="number" min="1" step="1" inputMode="numeric" value={form.order} onChange={set('order')} />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={set('status')}>
                {ROUND_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </div>
          <div className="adm-form__grid">
            <Field label="Contestants" hint="Pick a division for a separate contest, such as a singing contest.">
              <Select value={form.division} onChange={set('division')}>
                <option value="">Every division</option>
                {divisions.map((d) => (
                  <option key={d.id} value={d.name}>
                    {d.name} only
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Cut" hint="The cut this round counts toward.">
              <Select value={form.cut_id} onChange={set('cut_id')}>
                <option value="">Not linked</option>
                {cuts.map((cut) => (
                  <option key={cut.id} value={cut.id}>
                    {cut.name} (Top {cut.count})
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Weight in cut"
              required
              error={errors.weight}
              hint={form.cut_id && !errors.weight ? `Other rounds in this cut use ${Math.round(cutTotalWithout(form.cut_id) * 100) / 100}%.` : undefined}
            >
              <Input type="number" min="0" max="100" step="0.01" inputMode="decimal" suffix="%" value={form.weight} onChange={set('weight')} />
            </Field>
          </div>
          <div className="adm-form__grid">
            <Field label="Date">
              <Input type="date" value={form.scheduled_date} onChange={set('scheduled_date')} />
            </Field>
            <Field label="Expected contestants" error={errors.contestant_count}>
              <Input type="number" min="0" step="1" inputMode="numeric" value={form.contestant_count} onChange={set('contestant_count')} />
            </Field>
          </div>
          {projectedCutTotal !== null && projectedCutTotal > 100.0001 && (
            <p className="adm-form__note adm-form__note--warning" role="status">
              This brings {cutName(form.cut_id)} to {projectedCutTotal}%. Lower another round’s weight so the cut totals 100%.
            </p>
          )}
          <Field label="Qualification note" hint="For example “Top 15 advance to the semifinals”.">
            <Input value={form.qualification} onChange={set('qualification')} />
          </Field>
        </form>
      </Drawer>
    </div>
  );
}

export default RoundManager;
