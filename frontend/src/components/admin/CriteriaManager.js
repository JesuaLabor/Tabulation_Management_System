import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardList, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { errorMessage } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Meter,
  PageHeader,
  Segmented,
  Select,
  SkeletonList,
  Textarea,
  Toolbar,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { isFullWeight, sumWeights } from './nav';
import { normalizeRoundStatus, roundTone } from './status';
import { WeightInput } from './WeightInput';
import './admin.css';

const CHART_SLOTS = 8;
const EMPTY_FORM = { round_id: '', name: '', description: '', max_score: 100, weight: '' };

const slotColor = (index) => (index < CHART_SLOTS ? `var(--chart-${index + 1})` : 'var(--chart-other)');
const round2 = (value) => Math.round(value * 100) / 100;

function toCriteriaPayload(criterion, overrides = {}) {
  const merged = { ...criterion, ...overrides };
  return {
    name: merged.name,
    description: merged.description || '',
    max_score: parseFloat(merged.max_score),
    weight: parseFloat(merged.weight),
    round_id: merged.round_id,
  };
}

function WeightDistribution({ items }) {
  const total = sumWeights(items);
  if (items.length < 2) return null;
  return (
    <div className="adm-distribution">
      <div className="adm-distribution__bar" role="img" aria-label={`Weight distribution: ${items.map((c) => `${c.name} ${c.weight}%`).join(', ')}`}>
        {items.map((item, index) =>
          item.weight > 0 ? (
            <span
              key={item.id}
              className="adm-distribution__segment"
              style={{ width: `${(item.weight / Math.max(100, total)) * 100}%`, background: slotColor(index) }}
              title={`${item.name}: ${item.weight}%`}
            />
          ) : null,
        )}
      </div>
      {(
        <ul className="adm-legend">
          {items.map((item, index) => (
            <li key={item.id}>
              <span className="ui-swatch" style={{ '--swatch': slotColor(index) }} aria-hidden="true" />
              {item.name}
              <span className="adm-legend__value">{item.weight}%</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CriteriaManager() {
  const { refreshSetup } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [criteria, setCriteria] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [status, setStatus] = useState('loading');
  const [filter, setFilter] = useState('all');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [criteriaRes, roundsRes] = await Promise.all([adminAPI.getCriteria(), adminAPI.getRounds()]);
      setCriteria(criteriaRes.data || []);
      setRounds((roundsRes.data || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)));
      setStatus('ready');
    } catch (error) {
      console.error('Error fetching criteria:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const groups = useMemo(
    () =>
      rounds.map((round) => {
        const items = criteria.filter((c) => c.round_id === round.id);
        const total = sumWeights(items);
        return { round, items, total, complete: isFullWeight(total) };
      }),
    [rounds, criteria],
  );

  const orphaned = useMemo(() => {
    const ids = new Set(rounds.map((r) => r.id));
    return criteria.filter((c) => !ids.has(c.round_id));
  }, [rounds, criteria]);

  const attentionCount = groups.filter((g) => !g.complete).length + (orphaned.length ? 1 : 0);
  const visibleGroups = filter === 'attention' ? groups.filter((g) => !g.complete) : groups;

  const afterChange = () => {
    load();
    refreshSetup();
  };

  const remainingFor = (roundId, excludeId) =>
    round2(100 - sumWeights(criteria.filter((c) => c.round_id === roundId && c.id !== excludeId)));

  const openCreate = (roundId) => {
    const target = roundId || groups.find((g) => !g.complete)?.round.id || rounds[0]?.id || '';
    const remaining = target ? remainingFor(target) : 100;
    const fresh = { ...EMPTY_FORM, round_id: target, weight: remaining > 0 ? remaining : 0 };
    setEditing(null);
    setForm(fresh);
    setInitialForm(fresh);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (criterion) => {
    const values = {
      round_id: criterion.round_id || '',
      name: criterion.name || '',
      description: criterion.description || '',
      max_score: criterion.max_score ?? 100,
      weight: criterion.weight ?? 0,
    };
    setEditing(criterion);
    setForm(values);
    setInitialForm(values);
    setErrors({});
    setDrawerOpen(true);
  };

  const dirty = drawerOpen && JSON.stringify(form) !== JSON.stringify(initialForm);
  const set = (field) => (event) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const formRemaining = form.round_id ? remainingFor(form.round_id, editing?.id) : 100;

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.round_id) nextErrors.round_id = 'Choose the round this criterion belongs to.';
    if (!form.name.trim()) nextErrors.name = 'Give the criterion a name.';
    const maxScore = Number(form.max_score);
    if (form.max_score === '' || !Number.isFinite(maxScore) || maxScore <= 0) nextErrors.max_score = 'Use a number greater than 0.';
    const weight = Number(form.weight);
    if (form.weight === '' || !Number.isFinite(weight) || weight < 0) nextErrors.weight = 'Enter a weight of 0 or more.';
    else if (weight > formRemaining + 0.0001) nextErrors.weight = `Only ${formRemaining}% is left in this round.`;
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = toCriteriaPayload({ ...form, name: form.name.trim() });
    setSaving(true);
    try {
      if (editing) await adminAPI.updateCriteria(editing.id, payload);
      else await adminAPI.createCriteria(payload);
      toast.success(editing ? `Saved ${payload.name}.` : `Added ${payload.name}.`);
      setDrawerOpen(false);
      setEditing(null);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not save the criterion.'));
    } finally {
      setSaving(false);
    }
  };

  const handleWeight = async (criterion, weight) => {
    const remaining = remainingFor(criterion.round_id, criterion.id);
    if (weight > remaining + 0.0001) {
      toast.warning(`Only ${remaining}% is left in this round, so ${criterion.name} can be at most ${remaining}%.`);
      load();
      return;
    }
    try {
      await adminAPI.updateCriteria(criterion.id, toCriteriaPayload(criterion, { weight }));
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, `Could not update ${criterion.name}.`));
      load();
    }
  };

  const handleDelete = async (criterion) => {
    const ok = await confirm({
      title: `Delete ${criterion.name}?`,
      message: 'Judges will no longer see it. A criterion that already has scores can’t be deleted, so results never change. This can’t be undone.',
      confirmLabel: 'Delete criterion',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await adminAPI.deleteCriteria(criterion.id);
      toast.success(`Deleted ${criterion.name}.`);
      if (editing?.id === criterion.id) setDrawerOpen(false);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not delete the criterion.'));
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Criterion',
      render: (c) => (
        <div className="adm-stacked-text">
          <span className="adm-stacked-text__title">{c.name}</span>
          {c.description && <span className="adm-stacked-text__sub">{c.description}</span>}
        </div>
      ),
    },
    { key: 'max_score', header: 'Max points', align: 'right', width: 120, render: (c) => <span className="adm-num">{c.max_score}</span> },
    {
      key: 'weight',
      header: 'Weight',
      align: 'right',
      width: 150,
      render: (c) => (
        <WeightInput
          value={c.weight}
          label={`Weight of ${c.name}`}
          onCommit={(weight) => handleWeight(c, weight)}
          onInvalid={(message) => toast.warning(message)}
        />
      ),
    },
    {
      key: 'actions',
      actions: true,
      render: (c) => (
        <>
          <IconButton icon={Pencil} label={`Edit ${c.name}`} size="sm" onClick={() => openEdit(c)} />
          <IconButton icon={Trash2} label={`Delete ${c.name}`} size="sm" variant="danger" onClick={() => handleDelete(c)} />
        </>
      ),
    },
  ];

  return (
    <div className="adm-section">
      <PageHeader
        title="Criteria"
        description="What judges score in each round. Each round’s criteria weights must add up to exactly 100%."
        actions={
          <Button variant="primary" icon={Plus} onClick={() => openCreate()} disabled={rounds.length === 0}>
            New criterion
          </Button>
        }
      />

      {status === 'loading' ? (
        <SkeletonList rows={3} height={160} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      ) : rounds.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="Create a round first"
          description="Criteria belong to a round. Add your rounds, then define what judges score in each one."
          action={<Button as={Link} to="/admin/rounds" variant="primary">Go to rounds</Button>}
        />
      ) : (
        <>
          <Toolbar>
            <Segmented
              label="Show rounds"
              value={filter}
              onChange={setFilter}
              items={[
                { id: 'all', label: 'All rounds', count: groups.length },
                { id: 'attention', label: 'Needs attention', count: attentionCount },
              ]}
            />
          </Toolbar>

          <div className="adm-stack">
            {filter === 'attention' && visibleGroups.length === 0 && orphaned.length === 0 && (
              <EmptyState compact icon={ClipboardList} title="Every round adds up to 100%" description="All criteria weights are complete." />
            )}

            {visibleGroups.map(({ round, items, total, complete }) => (
              <Card key={round.id} aria-labelledby={`criteria-round-${round.id}`}>
                <CardHeader
                  id={`criteria-round-${round.id}`}
                  title={
                    <>
                      <span className="adm-muted">Stage {round.order} ·</span> {round.name}
                    </>
                  }
                  description={
                    complete
                      ? `${items.length} criteri${items.length === 1 ? 'on' : 'a'} · ready for scoring`
                      : items.length === 0
                        ? 'No criteria yet'
                        : `${round2(100 - total)}% still to allocate`
                  }
                  actions={
                    <>
                      <Badge tone={roundTone(round.status)}>{normalizeRoundStatus(round.status)}</Badge>
                      <Button size="sm" icon={Plus} onClick={() => openCreate(round.id)}>Add</Button>
                    </>
                  }
                />
                <div className="adm-criteria-summary">
                  <Meter label="Weight allocated" value={total} target={100} valueText={`${round2(total)}% of 100%`} />
                  <WeightDistribution items={items} />
                </div>
                {items.length === 0 ? (
                  <EmptyState
                    compact
                    icon={ClipboardList}
                    title="No criteria in this round"
                    description="Add what judges should score, such as Poise, Intelligence or Beauty."
                    action={<Button size="sm" variant="primary" icon={Plus} onClick={() => openCreate(round.id)}>Add criterion</Button>}
                  />
                ) : (
                  <DataTable columns={columns} rows={items} caption={`Criteria for ${round.name}`} dense flush />
                )}
              </Card>
            ))}

            {orphaned.length > 0 && (
              <Card aria-labelledby="criteria-orphaned">
                <CardHeader
                  id="criteria-orphaned"
                  icon={AlertTriangle}
                  title="Criteria without a round"
                  description="Their round was deleted. Edit them to move them to another round, or delete them."
                />
                <DataTable columns={columns} rows={orphaned} caption="Criteria without a round" dense flush />
              </Card>
            )}
          </div>
        </>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        dirty={dirty}
        title={editing ? `Edit ${editing.name}` : 'New criterion'}
        description="Judges score each contestant on every criterion in the round."
        footer={(requestClose) => (
          <>
            {editing && (
              <Button variant="danger-ghost" icon={Trash2} className="ui-drawer__footer-start" onClick={() => handleDelete(editing)}>
                Delete
              </Button>
            )}
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="criteria-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Add criterion'}
            </Button>
          </>
        )}
      >
        <form id="criteria-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <Field label="Round" required error={errors.round_id}>
            <Select value={form.round_id} onChange={set('round_id')}>
              <option value="">Choose a round</option>
              {rounds.map((round) => (
                <option key={round.id} value={round.id}>
                  Stage {round.order} · {round.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name" required error={errors.name}>
            <Input value={form.name} onChange={set('name')} placeholder="e.g. Stage presence" data-autofocus />
          </Field>
          <div className="adm-form__grid">
            <Field label="Max points" required error={errors.max_score} hint="The highest score a judge can give.">
              <Input type="number" min="1" step="any" inputMode="decimal" value={form.max_score} onChange={set('max_score')} />
            </Field>
            <Field
              label="Weight"
              required
              error={errors.weight}
              hint={form.round_id ? `${formRemaining}% available in this round.` : undefined}
            >
              <Input type="number" min="0" max="100" step="0.01" inputMode="decimal" suffix="%" value={form.weight} onChange={set('weight')} />
            </Field>
          </div>
          <Field label="Judging guidance" hint="Optional. Tell judges what to look for.">
            <Textarea value={form.description} onChange={set('description')} rows={4} />
          </Field>
        </form>
      </Drawer>
    </div>
  );
}

export default CriteriaManager;
