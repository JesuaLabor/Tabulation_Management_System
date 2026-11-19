import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link2, Pencil, Plus, Scale, Scissors, Trash2, Unlink } from 'lucide-react';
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
  Meter,
  PageHeader,
  Select,
  SkeletonList,
  Textarea,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { isFullWeight, sumWeights } from './nav';
import { evenWeights, roundTone, normalizeRoundStatus, toRoundPayload } from './status';
import { WeightInput } from './WeightInput';
import './admin.css';

const EMPTY_FORM = { name: '', count: 10, description: '' };

function Funnel({ total, cuts }) {
  const rows = [{ id: 'all', label: 'All contestants', value: total }, ...cuts.map((c) => ({ id: c.id, label: c.name, value: c.count }))];
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  return (
    <Card>
      <CardHeader title="Advancement funnel" description="How the field narrows from one cut to the next." />
      <ol className="adm-funnel">
        {rows.map((row) => (
          <li key={row.id} className="adm-funnel__row">
            <span className="adm-funnel__label" title={row.label}>{row.label}</span>
            <span className="adm-funnel__track" aria-hidden="true">
              <span className="adm-funnel__bar" style={{ width: `${Math.max(2, ((row.value || 0) / max) * 100)}%` }} />
            </span>
            <span className="adm-funnel__value">{row.id === 'all' ? row.value : `Top ${row.value}`}</span>
          </li>
        ))}
      </ol>
      {cuts.some((c) => c.count > total) && total > 0 && (
        <p className="adm-form__note adm-form__note--warning">
          A cut advances more contestants than are registered ({total}).
        </p>
      )}
    </Card>
  );
}

function CutManager() {
  const { setup, refreshSetup } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [cuts, setCuts] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [status, setStatus] = useState('loading');
  const [busyCut, setBusyCut] = useState(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [cutsRes, roundsRes] = await Promise.all([adminAPI.getCuts(), adminAPI.getRounds()]);
      setCuts(cutsRes.data || []);
      setRounds((roundsRes.data || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)));
      setStatus('ready');
    } catch (error) {
      console.error('Error fetching cuts:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const orderedCuts = useMemo(
    () => [...cuts].sort((a, b) => (b.count || 0) - (a.count || 0) || a.name.localeCompare(b.name)),
    [cuts],
  );

  const cutIds = useMemo(() => new Set(cuts.map((c) => c.id)), [cuts]);
  const unassignedRounds = rounds.filter((r) => !r.cut_id || !cutIds.has(r.cut_id));
  const totalContestants = setup.contestants.length;

  const afterChange = () => {
    load();
    refreshSetup();
  };

  const updateRound = (round, overrides) => adminAPI.updateRound(round.id, toRoundPayload(round, overrides));

  const handleWeight = async (round, weight) => {
    try {
      await updateRound(round, { weight });
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, `Could not update ${round.name}.`));
      load();
    }
  };

  const handleLink = async (cut, roundId) => {
    const round = rounds.find((r) => r.id === roundId);
    if (!round) return;
    setBusyCut(cut.id);
    try {
      await updateRound(round, { cut_id: cut.id });
      toast.success(`Linked ${round.name} to ${cut.name}.`);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not link the round.'));
    } finally {
      setBusyCut(null);
    }
  };

  const handleUnlink = async (cut, round) => {
    const ok = await confirm({
      title: `Unlink ${round.name}?`,
      message: `It will no longer count toward ${cut.name}. The round and its scores are kept.`,
      confirmLabel: 'Unlink round',
    });
    if (!ok) return;
    try {
      await updateRound(round, { cut_id: null });
      toast.success(`Unlinked ${round.name}.`);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not unlink the round.'));
    }
  };

  const handleSplitEvenly = async (cut, linked) => {
    const weights = evenWeights(linked.length);
    setBusyCut(cut.id);
    const results = await Promise.allSettled(linked.map((round, i) => updateRound(round, { weight: weights[i] })));
    setBusyCut(null);
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) toast.error(`${failed} round weight${failed === 1 ? '' : 's'} could not be updated.`);
    else toast.success(`Split ${cut.name} evenly across ${linked.length} round${linked.length === 1 ? '' : 's'}.`);
    afterChange();
  };

  const handleDelete = async (cut) => {
    const linked = rounds.filter((r) => r.cut_id === cut.id);
    const ok = await confirm({
      title: `Delete ${cut.name}?`,
      message: linked.length
        ? `Its ${linked.length} linked round${linked.length === 1 ? '' : 's'} will be unlinked first. The rounds and their scores are kept.`
        : 'This cut has no linked rounds. This can’t be undone.',
      confirmLabel: 'Delete cut',
      tone: 'danger',
      requireText: linked.length ? cut.name : undefined,
    });
    if (!ok) return;
    setBusyCut(cut.id);
    try {
      const results = await Promise.allSettled(linked.map((round) => updateRound(round, { cut_id: null })));
      if (results.some((r) => r.status === 'rejected')) {
        toast.error('Some rounds could not be unlinked, so the cut was not deleted. Try again.');
        afterChange();
        return;
      }
      await adminAPI.deleteCut(cut.id);
      toast.success(`Deleted ${cut.name}.`);
      if (editing?.id === cut.id) setDrawerOpen(false);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not delete the cut.'));
    } finally {
      setBusyCut(null);
    }
  };

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setInitialForm(EMPTY_FORM);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (cut) => {
    const values = { name: cut.name || '', count: cut.count ?? 1, description: cut.description || '' };
    setEditing(cut);
    setForm(values);
    setInitialForm(values);
    setErrors({});
    setDrawerOpen(true);
  };

  const dirty = drawerOpen && JSON.stringify(form) !== JSON.stringify(initialForm);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Give the cut a name, such as “Top 15”.';
    const count = Number(form.count);
    if (!Number.isInteger(count) || count < 1) nextErrors.count = 'Use a whole number of 1 or more.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = { name: form.name.trim(), count, description: form.description.trim() };
    setSaving(true);
    try {
      if (editing) await adminAPI.updateCut(editing.id, payload);
      else await adminAPI.createCut(payload);
      toast.success(editing ? `Saved ${payload.name}.` : `Created ${payload.name}.`);
      setDrawerOpen(false);
      setEditing(null);
      afterChange();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not save the cut.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="adm-section">
      <PageHeader
        title="Cuts"
        description="Elimination stages. Each cut advances its top contestants, and the rounds linked to a cut must weigh 100% in total."
        actions={<Button variant="primary" icon={Plus} onClick={openCreate}>New cut</Button>}
      />

      {status === 'loading' ? (
        <SkeletonList rows={3} height={140} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      ) : cuts.length === 0 ? (
        <EmptyState
          icon={Scissors}
          title="No cuts yet"
          description="A cut decides how many contestants advance, for example Top 15, then Top 5. Link rounds to it to decide how its ranking is calculated."
          action={<Button variant="primary" icon={Plus} onClick={openCreate}>New cut</Button>}
        />
      ) : (
        <div className="adm-stack">
          <Funnel total={totalContestants} cuts={orderedCuts} />

          <div className="adm-card-grid">
            {orderedCuts.map((cut) => {
              const linked = rounds.filter((r) => r.cut_id === cut.id);
              const total = sumWeights(linked);
              const complete = isFullWeight(total);
              return (
                <Card key={cut.id} className="adm-cut-card" aria-labelledby={`cut-${cut.id}-title`}>
                  <CardHeader
                    id={`cut-${cut.id}-title`}
                    as="h2"
                    title={cut.name}
                    description={cut.description || 'No description'}
                    actions={<Badge tone="neutral">Top {cut.count}</Badge>}
                  />

                  <Meter
                    label="Round weights"
                    value={total}
                    target={linked.length ? 100 : undefined}
                    tone={linked.length ? undefined : 'accent'}
                    valueText={`${Math.round(total * 100) / 100}% of 100%`}
                  />

                  {linked.length === 0 ? (
                    <p className="adm-muted adm-cut-card__empty">No rounds linked. Link the rounds whose scores decide this cut.</p>
                  ) : (
                    <ul className="adm-weight-list">
                      {linked.map((round) => (
                        <li key={round.id} className="adm-weight-list__row">
                          <div className="adm-weight-list__name">
                            <span>{round.name}</span>
                            <Badge tone={roundTone(round.status)}>{normalizeRoundStatus(round.status)}</Badge>
                          </div>
                          <WeightInput
                            value={round.weight || 0}
                            label={`Weight of ${round.name} in ${cut.name}`}
                            onCommit={(weight) => handleWeight(round, weight)}
                            onInvalid={(message) => toast.warning(message)}
                          />
                          <IconButton icon={Unlink} label={`Unlink ${round.name}`} size="sm" onClick={() => handleUnlink(cut, round)} />
                        </li>
                      ))}
                    </ul>
                  )}

                  {linked.length > 1 && !complete && (
                    <Button size="sm" variant="ghost" icon={Scale} onClick={() => handleSplitEvenly(cut, linked)} disabled={busyCut === cut.id}>
                      Split evenly
                    </Button>
                  )}

                  {unassignedRounds.length > 0 && (
                    <div className="adm-link-row">
                      <Link2 size={15} aria-hidden="true" className="adm-muted" />
                      <label htmlFor={`link-round-${cut.id}`} className="ui-sr-only">Link a round to {cut.name}</label>
                      <Select
                        id={`link-round-${cut.id}`}
                        value=""
                        disabled={busyCut === cut.id}
                        onChange={(event) => event.target.value && handleLink(cut, event.target.value)}
                      >
                        <option value="">Link a round…</option>
                        {unassignedRounds.map((round) => (
                          <option key={round.id} value={round.id}>
                            {round.name} (Stage {round.order})
                          </option>
                        ))}
                      </Select>
                    </div>
                  )}

                  <div className="adm-card-footer">
                    <Button size="sm" icon={Pencil} onClick={() => openEdit(cut)}>Edit</Button>
                    <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={() => handleDelete(cut)} disabled={busyCut === cut.id}>
                      Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        dirty={dirty}
        title={editing ? `Edit ${editing.name}` : 'New cut'}
        description="A cut ranks contestants using its linked rounds and advances the top ones."
        footer={(requestClose) => (
          <>
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="cut-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Create cut'}
            </Button>
          </>
        )}
      >
        <form id="cut-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <Field label="Name" required error={errors.name}>
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Top 15 semifinalists"
              data-autofocus
            />
          </Field>
          <Field
            label="Contestants who advance"
            required
            error={errors.count}
            hint={totalContestants ? `${totalContestants} contestants are registered.` : 'The number of top-ranked contestants who move on.'}
          >
            <Input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              prefix="Top"
              value={form.count}
              onChange={(e) => setForm({ ...form, count: e.target.value === '' ? '' : Number(e.target.value) })}
            />
          </Field>
          <Field label="Description" hint="Optional notes, such as which rounds feed this cut.">
            <Textarea value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} rows={3} />
          </Field>
        </form>
      </Drawer>
    </div>
  );
}

export default CutManager;
