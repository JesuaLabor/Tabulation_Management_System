import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Award, Pencil, Plus, Printer, Trash2, Trophy } from 'lucide-react';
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
  PageHeader,
  Select,
  SkeletonList,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin, useLiveEvents } from './AdminContext';
import { formatNumber } from './status';
import './admin.css';

const EMPTY_FORM = { name: '', source: '', division: 'All' };

const PLACE_NAMES = ['Winner', 'Runner-up', 'Third'];

function AwardCard({ result, onEdit, onDelete }) {
  const { award, standings, missing, source_name: sourceName } = result;
  const winners = standings.filter((s) => s.rank === 1);
  const others = standings.filter((s) => s.rank > 1);
  const decidedBy = award.source_type === 'round' ? `Round: ${sourceName}` : `Criterion: ${sourceName}`;

  return (
    <Card className="adm-award">
      <CardHeader
        icon={Award}
        title={award.name}
        description={missing ? 'Its criterion or round was deleted' : decidedBy}
        actions={
          <span className="adm-no-print">
            <IconButton icon={Pencil} label={`Edit ${award.name}`} size="sm" onClick={onEdit} />
            <IconButton icon={Trash2} label={`Delete ${award.name}`} size="sm" onClick={onDelete} />
          </span>
        }
      />
      {award.division && award.division !== 'All' && <Badge tone="neutral">{award.division} division</Badge>}
      {missing ? (
        <p className="adm-form__note adm-form__note--warning">
          <AlertTriangle size={14} aria-hidden="true" /> Choose another criterion or round for this award.
        </p>
      ) : winners.length === 0 ? (
        <p className="adm-muted adm-award__empty">No scores yet.</p>
      ) : (
        <>
          <div className="adm-award__winner">
            <Trophy size={20} aria-hidden="true" />
            <div className="adm-stacked-text">
              <span className="adm-award__winner-name">{winners.map((w) => w.contestant_name).join(' and ')}</span>
              <span className="adm-stacked-text__sub">
                {winners.map((w) => `#${w.pageant_number}`).join(', ')} · {formatNumber(winners[0].weighted_score)} points
              </span>
            </div>
            {winners.length > 1 && <Badge tone="warning">Tied</Badge>}
          </div>
          {winners.length > 1 && (
            <p className="adm-form__note adm-form__note--warning">
              <AlertTriangle size={14} aria-hidden="true" /> A tie for a special award is the organizer’s decision.
            </p>
          )}
          {others.length > 0 && (
            <ol className="adm-award__others">
              {others.map((s) => (
                <li key={s.contestant_id}>
                  <span className="adm-muted">{PLACE_NAMES[s.rank - 1] || `#${s.rank}`}</span>
                  <span>{s.contestant_name} <span className="adm-muted">#{s.pageant_number}</span></span>
                  <span className="adm-num">{formatNumber(s.weighted_score)}</span>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </Card>
  );
}

function Awards() {
  const { setup, divisions } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const requestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      const res = await adminAPI.getAwardResults();
      if (requestId !== requestRef.current) return;
      setResults(res.data || []);
      setError(null);
    } catch (err) {
      if (requestId === requestRef.current) setError(err);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useLiveEvents((type) => {
    if (type === 'scores_updated') load();
  });

  const rounds = useMemo(() => [...(setup.rounds || [])].sort((a, b) => (a.order || 0) - (b.order || 0)), [setup.rounds]);
  const criteriaByRound = useMemo(() => {
    const map = new Map();
    (setup.criteria || []).forEach((c) => {
      if (!map.has(c.round_id)) map.set(c.round_id, []);
      map.get(c.round_id).push(c);
    });
    return map;
  }, [setup.criteria]);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (award) => {
    setEditing(award);
    setForm({ name: award.name, source: `${award.source_type}:${award.source_id}`, division: award.division || 'All' });
    setErrors({});
    setDrawerOpen(true);
  };

  const dirty = editing
    ? form.name !== editing.name || form.source !== `${editing.source_type}:${editing.source_id}` || form.division !== (editing.division || 'All')
    : form.name !== '' || form.source !== '';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Give the award a name.';
    if (!form.source) nextErrors.source = 'Choose what decides the award.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const [sourceType, sourceId] = form.source.split(':');
    const payload = { name: form.name.trim(), source_type: sourceType, source_id: sourceId, division: form.division };
    setSaving(true);
    try {
      if (editing) await adminAPI.updateAward(editing.id, payload);
      else await adminAPI.createAward(payload);
      toast.success(editing ? 'Award saved.' : `Added “${payload.name}”.`);
      setDrawerOpen(false);
      setEditing(null);
      load();
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not save the award.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (award) => {
    const ok = await confirm({
      title: `Delete “${award.name}”?`,
      message: 'Only the award is removed. Scores are not affected.',
      confirmLabel: 'Delete award',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await adminAPI.deleteAward(award.id);
      toast.success('Award deleted.');
      load();
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not delete the award.'));
    }
  };

  const actions = (
    <>
      <Button icon={Printer} onClick={() => window.print()} disabled={!results?.length}>
        Print winners
      </Button>
      <Button variant="primary" icon={Plus} onClick={openNew}>
        Add award
      </Button>
    </>
  );

  let body;
  if (error && !results) body = <Card><ErrorState onRetry={load} /></Card>;
  else if (!results) body = <Card><SkeletonList rows={4} height={72} /></Card>;
  else if (results.length === 0) {
    body = (
      <Card>
        <EmptyState
          icon={Award}
          title="No special awards yet"
          description="Awards like Best in Gown or Best in Talent go to the highest score in one criterion or one round."
          action={<Button variant="primary" icon={Plus} onClick={openNew}>Add award</Button>}
        />
      </Card>
    );
  } else {
    body = (
      <div className="adm-card-grid">
        {results.map((result) => (
          <AwardCard
            key={result.award.id}
            result={result}
            onEdit={() => openEdit(result.award)}
            onDelete={() => handleDelete(result.award)}
          />
        ))}
      </div>
    );
  }

  return (
    <div className="adm-section adm-awards">
      <PageHeader
        title="Awards"
        description="Special awards and their current leaders. Each one goes to the highest score in a criterion or a round."
        actions={actions}
      />
      {body}

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        dirty={dirty}
        title={editing ? `Edit ${editing.name}` : 'New award'}
        description="The contestant with the most points in the chosen criterion or round wins."
        footer={(requestClose) => (
          <>
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="award-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Add award'}
            </Button>
          </>
        )}
      >
        <form id="award-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <Field label="Name" required error={errors.name}>
            <Input
              value={form.name}
              maxLength={80}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Best in Evening Gown"
              data-autofocus
            />
          </Field>
          <Field label="Decided by" required error={errors.source} hint="A round award compares weighted round scores; a criterion award compares the points judges gave.">
            <Select value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
              <option value="">Choose a round or criterion…</option>
              {rounds.length > 0 && (
                <optgroup label="Rounds">
                  {rounds.map((r) => <option key={r.id} value={`round:${r.id}`}>{r.name}</option>)}
                </optgroup>
              )}
              {rounds.map((r) => (criteriaByRound.get(r.id) || []).length > 0 && (
                <optgroup key={r.id} label={`Criteria in ${r.name}`}>
                  {criteriaByRound.get(r.id).map((c) => <option key={c.id} value={`criterion:${c.id}`}>{c.name}</option>)}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Division">
            <Select value={form.division} onChange={(e) => setForm({ ...form, division: e.target.value })}>
              <option value="All">All divisions</option>
              {divisions.map((d) => <option key={d.id || d.name} value={d.name}>{d.name}</option>)}
            </Select>
          </Field>
        </form>
      </Drawer>
    </div>
  );
}

export default Awards;
