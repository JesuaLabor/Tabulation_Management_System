import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LayoutGrid, List, MapPin, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { getCategoryBadge, matchesDivision } from '../../utils/divisionPresets';
import { acceptsContestant, contestDivisions } from '../../utils/roundAccess';
import { errorMessage } from '../../utils/download';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  DataTable,
  DivisionBadge,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Menu,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  SkeletonList,
  Textarea,
  Toolbar,
  ToolbarSpacer,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { ImageDropzone } from './ImageDropzone';
import { CONTESTANT_STATUSES, contestantTone } from './status';
import './admin.css';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

function readView() {
  try {
    return localStorage.getItem('adminContestantView') === 'grid' ? 'grid' : 'table';
  } catch {
    return 'table';
  }
}

function emptyForm(number, category) {
  return {
    pageant_number: number,
    name: '',
    age: 18,
    description: '',
    category,
    status: 'Active',
    image_url: '',
    location: '',
    round_ids: [],
  };
}

function toPayload(contestant) {
  return {
    pageant_number: Number(contestant.pageant_number) || 0,
    name: contestant.name,
    age: Number(contestant.age) || 0,
    description: contestant.description || '',
    category: contestant.category || '',
    status: contestant.status || 'Active',
    image_url: contestant.image_url || '',
    location: contestant.location || '',
    round_ids: contestant.round_ids || [],
  };
}

function validate(form) {
  const errors = {};
  if (!form.name.trim()) errors.name = 'Enter the contestant’s name.';
  const number = Number(form.pageant_number);
  if (!Number.isInteger(number) || number < 1) errors.pageant_number = 'Use a whole number of 1 or more.';
  const age = Number(form.age);
  if (form.age === '' || !Number.isInteger(age) || age < 0 || age > 120) errors.age = 'Enter an age between 0 and 120.';
  return errors;
}

function ContestantManager() {
  const { divisions, refreshSetup, setup } = useAdmin();
  const roundName = (id) => setup.rounds.find((round) => round.id === id)?.name;
  const entryBadge = (c) =>
    c.round_ids?.length ? <Badge tone="info">Only: {c.round_ids.map(roundName).filter(Boolean).join(', ')}</Badge> : null;
  const toast = useToast();
  const confirm = useConfirm();

  const [contestants, setContestants] = useState([]);
  const [status, setStatus] = useState('loading');
  const [search, setSearch] = useState('');
  const [division, setDivision] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [view, setView] = useState(readView);
  const [selected, setSelected] = useState(() => new Set());
  const [bulkBusy, setBulkBusy] = useState(false);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(() => emptyForm(1, ''));
  const [initialForm, setInitialForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const singleDivision = divisions.length === 1;

  const loadedRef = useRef(false);
  const load = useCallback(
    async (query = '') => {
      try {
        const response = await adminAPI.getContestants(query);
        setContestants(response.data || []);
        setStatus('ready');
        loadedRef.current = true;
      } catch (error) {
        console.error('Error fetching contestants:', error);
        if (loadedRef.current) toast.error(await errorMessage(error, 'Could not refresh contestants.'));
        else setStatus('error');
      }
    },
    [toast],
  );

  useEffect(() => {
    const timer = setTimeout(() => load(search.trim()), search ? 250 : 0);
    return () => clearTimeout(timer);
  }, [search, load]);

  useEffect(() => {
    setDivision('All');
  }, [divisions]);

  useEffect(() => {
    try {
      localStorage.setItem('adminContestantView', view);
    } catch {
      // preference only
    }
  }, [view]);

  const divisionCounts = useMemo(() => {
    const counts = {};
    divisions.forEach((d) => {
      counts[d.name] = contestants.filter((c) => matchesDivision(c.category, d.name, divisions)).length;
    });
    return counts;
  }, [contestants, divisions]);

  const visible = useMemo(
    () =>
      contestants.filter(
        (c) =>
          matchesDivision(c.category, division, divisions) &&
          (statusFilter === 'All' || String(c.status || 'Active') === statusFilter),
      ),
    [contestants, division, divisions, statusFilter],
  );

  useEffect(() => {
    setSelected((current) => {
      const ids = new Set(visible.map((c) => c.id));
      const next = new Set([...current].filter((id) => ids.has(id)));
      return next.size === current.size ? current : next;
    });
  }, [visible]);

  const nextNumber = useMemo(
    () => contestants.reduce((max, c) => Math.max(max, Number(c.pageant_number) || 0), 0) + 1,
    [contestants],
  );

  const defaultCategory = divisions[0]?.name || 'Female';

  const openCreate = () => {
    const fresh = emptyForm(nextNumber, division !== 'All' ? division : defaultCategory);
    setEditing(null);
    setForm(fresh);
    setInitialForm(fresh);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (contestant) => {
    const values = {
      pageant_number: contestant.pageant_number,
      name: contestant.name || '',
      age: contestant.age ?? '',
      description: contestant.description || '',
      category: contestant.category || defaultCategory,
      status: contestant.status || 'Active',
      image_url: contestant.image_url || '',
      location: contestant.location || '',
      round_ids: contestant.round_ids || [],
    };
    setEditing(contestant);
    setForm(values);
    setInitialForm(values);
    setErrors({});
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setEditing(null);
  };

  const dirty = drawerOpen && initialForm !== null && JSON.stringify(form) !== JSON.stringify(initialForm);

  const toggleRound = (roundId) =>
    setForm((current) => ({
      ...current,
      round_ids: current.round_ids.includes(roundId)
        ? current.round_ids.filter((id) => id !== roundId)
        : [...current.round_ids, roundId],
    }));

  const update = (field) => (value) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const duplicateNumber = useMemo(() => {
    const number = Number(form.pageant_number);
    if (!number) return null;
    return contestants.find(
      (c) =>
        c.id !== editing?.id &&
        Number(c.pageant_number) === number &&
        matchesDivision(c.category, form.category, divisions),
    );
  }, [form.pageant_number, form.category, contestants, editing, divisions]);

  // What saving will do: with nothing ticked, the rounds that accept the contestant's division
  // (open rounds and rounds for that division, not rounds reserved for another division).
  const entrySummary = useMemo(() => {
    if (form.round_ids.length > 0) return `Scored only in: ${form.round_ids.map(roundName).filter(Boolean).join(', ')}.`;
    const category = singleDivision ? divisions[0].name : form.category || defaultCategory;
    const contests = contestDivisions(setup.rounds);
    const open = setup.rounds.filter((round) => acceptsContestant(round, { category, round_ids: [] }, contests));
    if (open.length === 0) {
      return `No rounds ticked, and no round accepts the ${category} division yet. Tick rounds above, or open a round to every division.`;
    }
    return `No rounds ticked: scored in ${open.map((round) => round.name).join(', ')}.`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.round_ids, form.category, setup.rounds, divisions, singleDivision, defaultCategory]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = validate(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = toPayload({
      ...form,
      category: singleDivision ? divisions[0].name : form.category || defaultCategory,
    });

    setSaving(true);
    try {
      if (editing) {
        await adminAPI.updateContestant(editing.id, payload);
        toast.success(`Saved #${payload.pageant_number} ${payload.name}.`);
      } else {
        await adminAPI.createContestant(payload);
        toast.success(`Added #${payload.pageant_number} ${payload.name}.`);
      }
      closeDrawer();
      load(search.trim());
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not save the contestant.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (contestant) => {
    const ok = await confirm({
      title: `Delete #${contestant.pageant_number} ${contestant.name}?`,
      message: 'This permanently removes the contestant. Anyone who already has scores can’t be deleted, so results never change; set them to Withdrawn instead. This can’t be undone.',
      confirmLabel: 'Delete contestant',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await adminAPI.deleteContestant(contestant.id);
      toast.success(`Deleted #${contestant.pageant_number} ${contestant.name}.`);
      if (editing?.id === contestant.id) closeDrawer();
      load(search.trim());
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not delete the contestant.'));
    }
  };

  const selectedContestants = visible.filter((c) => selected.has(c.id));

  const applyStatuses = async (changes) => {
    const results = await Promise.allSettled(
      changes.map(({ contestant, status: nextStatus }) =>
        adminAPI.updateContestant(contestant.id, toPayload({ ...contestant, status: nextStatus })),
      ),
    );
    return results.filter((r) => r.status === 'rejected').length;
  };

  const handleBulkStatus = async (nextStatus) => {
    const targets = selectedContestants.filter((c) => (c.status || 'Active') !== nextStatus);
    if (targets.length === 0) {
      toast.info(`All selected contestants are already ${nextStatus.toLowerCase()}.`);
      return;
    }
    setBulkBusy(true);
    const failed = await applyStatuses(targets.map((contestant) => ({ contestant, status: nextStatus })));
    setBulkBusy(false);
    setSelected(new Set());
    await load(search.trim());
    refreshSetup();
    if (failed) {
      toast.error(`${failed} of ${targets.length} updates failed. Try again for the rest.`);
      return;
    }
    toast.success(`Marked ${targets.length} contestant${targets.length === 1 ? '' : 's'} as ${nextStatus.toLowerCase()}.`, {
      action: {
        label: 'Undo',
        onClick: async () => {
          const undoFailed = await applyStatuses(targets.map((contestant) => ({ contestant, status: contestant.status || 'Active' })));
          await load(search.trim());
          refreshSetup();
          if (undoFailed) toast.error('Some changes could not be undone.');
          else toast.info('Status change undone.');
        },
      },
    });
  };

  const handleBulkDelete = async () => {
    const count = selectedContestants.length;
    const ok = await confirm({
      title: `Delete ${count} contestant${count === 1 ? '' : 's'}?`,
      message: 'This permanently removes them. Contestants who already have scores are kept, so results never change; set those to Withdrawn instead. This can’t be undone.',
      confirmLabel: `Delete ${count}`,
      tone: 'danger',
      requireText: count >= 5 ? 'DELETE' : undefined,
    });
    if (!ok) return;
    setBulkBusy(true);
    const results = await Promise.allSettled(selectedContestants.map((c) => adminAPI.deleteContestant(c.id)));
    setBulkBusy(false);
    const rejected = results.filter((r) => r.status === 'rejected');
    const kept = rejected.filter((r) => r.reason?.response?.status === 409).length;
    const failed = rejected.length - kept;
    const deleted = count - rejected.length;
    setSelected(new Set());
    load(search.trim());
    refreshSetup();
    if (kept) {
      toast.warning(
        `${deleted ? `Deleted ${deleted}. ` : ''}${kept} contestant${kept === 1 ? ' has' : 's have'} scores and ${kept === 1 ? 'was' : 'were'} kept, so results don’t change. Set ${kept === 1 ? 'it' : 'them'} to Withdrawn instead.`,
        { duration: 8000 },
      );
    }
    if (failed) toast.error(`${failed} of ${count} deletions failed.`);
    if (!kept && !failed) toast.success(`Deleted ${count} contestant${count === 1 ? '' : 's'}.`);
  };

  const divisionItems = [
    { id: 'All', label: 'All', count: contestants.length },
    ...divisions.map((d) => ({ id: d.name, label: d.name, swatch: d.color, count: divisionCounts[d.name] ?? 0 })),
  ];

  const filtersActive = search || division !== 'All' || statusFilter !== 'All';

  const columns = [
    {
      key: 'name',
      header: 'Contestant',
      render: (c) => (
        <div className="adm-person">
          <Avatar name={c.name} src={c.image_url} size={36} />
          <div className="adm-person__text">
            <span className="adm-person__name">{c.name}</span>
            {c.location && (
              <span className="adm-person__meta">
                <MapPin size={12} aria-hidden="true" /> {c.location}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'pageant_number',
      header: 'No.',
      width: 80,
      sortValue: (c) => Number(c.pageant_number) || 0,
      render: (c) => <span className="adm-number">#{c.pageant_number}</span>,
    },
    ...(singleDivision
      ? []
      : [
          {
            key: 'category',
            header: 'Division',
            render: (c) => <DivisionBadge division={getCategoryBadge(c.category, divisions)} />,
          },
        ]),
    { key: 'age', header: 'Age', width: 72, hideOnMobile: true, sortValue: (c) => Number(c.age) || 0 },
    {
      key: 'status',
      header: 'Status',
      render: (c) => (
        <>
          <Badge tone={contestantTone(c.status)} dot>
            {c.status || 'Active'}
          </Badge>{' '}
          {entryBadge(c)}
        </>
      ),
    },
    {
      key: 'actions',
      actions: true,
      srHeader: 'Actions',
      render: (c) => (
        <>
          <IconButton icon={Pencil} label={`Edit ${c.name}`} size="sm" onClick={() => openEdit(c)} />
          <IconButton icon={Trash2} label={`Delete ${c.name}`} size="sm" variant="danger" onClick={() => handleDelete(c)} />
        </>
      ),
    },
  ];

  const emptyState =
    contestants.length === 0 && !search ? (
      <EmptyState
        icon={Users}
        title="No contestants yet"
        description="Add each contestant with their number and division. Judges score everyone listed here."
        action={<Button variant="primary" icon={UserPlus} onClick={openCreate}>Add contestant</Button>}
      />
    ) : (
      <EmptyState
        compact
        icon={Users}
        title="No contestants match these filters"
        description="Try a different search, division or status."
        action={
          filtersActive && (
            <Button
              size="sm"
              icon={X}
              onClick={() => {
                setSearch('');
                setDivision('All');
                setStatusFilter('All');
              }}
            >
              Clear filters
            </Button>
          )
        }
      />
    );

  return (
    <div className="adm-section">
      <PageHeader
        title="Contestants"
        description="Everyone competing in this event. Numbers and divisions appear on score sheets, the projector and reports."
        actions={<Button variant="primary" icon={Plus} onClick={openCreate}>Add contestant</Button>}
      />

      <Toolbar>
        <SearchInput value={search} onChange={setSearch} placeholder="Search name or number" label="Search contestants" />
        {singleDivision ? (
          <DivisionBadge division={divisions[0]} />
        ) : (
          <Segmented items={divisionItems} value={division} onChange={setDivision} label="Filter by division" />
        )}
        <div className="adm-inline-field">
          <label htmlFor="contestant-status-filter" className="ui-sr-only">Filter by status</label>
          <Select id="contestant-status-filter" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="All">All statuses</option>
            {CONTESTANT_STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </Select>
        </div>
        <ToolbarSpacer />
        <Segmented
          size="sm"
          label="Layout"
          value={view}
          onChange={setView}
          items={[
            { id: 'table', label: 'Table view', icon: List, hideLabel: true },
            { id: 'grid', label: 'Photo grid', icon: LayoutGrid, hideLabel: true },
          ]}
        />
      </Toolbar>

      {selected.size > 0 && view === 'table' && (
        <div className="adm-bulkbar" role="region" aria-label="Bulk actions">
          <span className="adm-bulkbar__count">{selected.size} selected</span>
          <Menu
            align="start"
            label="Set status"
            trigger={<Button size="sm" loading={bulkBusy}>Set status</Button>}
            items={CONTESTANT_STATUSES.map((s) => ({ id: s, label: s, onSelect: () => handleBulkStatus(s) }))}
          />
          <Button size="sm" variant="danger-ghost" icon={Trash2} onClick={handleBulkDelete} disabled={bulkBusy}>
            Delete
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      )}

      {status === 'loading' ? (
        <SkeletonList rows={6} height={56} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load(search.trim()); }} />
      ) : view === 'table' ? (
        <DataTable
          columns={columns}
          rows={visible}
          caption="Contestants"
          defaultSort={{ key: 'pageant_number', dir: 'asc' }}
          onRowClick={openEdit}
          selectable
          selected={selected}
          onSelectedChange={setSelected}
          empty={emptyState}
        />
      ) : visible.length === 0 ? (
        emptyState
      ) : (
        <ul className="adm-photo-grid">
          {[...visible]
            .sort((a, b) => (Number(a.pageant_number) || 0) - (Number(b.pageant_number) || 0))
            .map((c) => (
              <li key={c.id} className="adm-photo-card">
                <button type="button" className="adm-photo-card__media" onClick={() => openEdit(c)} aria-label={`Edit ${c.name}`}>
                  {c.image_url ? <img src={c.image_url} alt="" /> : <Avatar name={c.name} size={72} />}
                  <span className="adm-photo-card__number">#{c.pageant_number}</span>
                </button>
                <div className="adm-photo-card__body">
                  <p className="adm-photo-card__name" title={c.name}>{c.name}</p>
                  <div className="adm-photo-card__meta">
                    {!singleDivision && <DivisionBadge division={getCategoryBadge(c.category, divisions)} />}
                    <Badge tone={contestantTone(c.status)} dot>{c.status || 'Active'}</Badge>
                    {entryBadge(c)}
                  </div>
                </div>
                <div className="adm-photo-card__actions">
                  <IconButton icon={Pencil} label={`Edit ${c.name}`} size="sm" onClick={() => openEdit(c)} />
                  <IconButton icon={Trash2} label={`Delete ${c.name}`} size="sm" variant="danger" onClick={() => handleDelete(c)} />
                </div>
              </li>
            ))}
        </ul>
      )}

      <Drawer
        open={drawerOpen}
        onClose={closeDrawer}
        dirty={dirty}
        title={editing ? `Edit #${editing.pageant_number} ${editing.name}` : 'Add contestant'}
        description={editing ? 'Changes apply everywhere this contestant appears.' : 'They will appear for judges as soon as you save.'}
        footer={(requestClose) => (
          <>
            {editing && (
              <Button variant="danger-ghost" icon={Trash2} className="ui-drawer__footer-start" onClick={() => handleDelete(editing)}>
                Delete
              </Button>
            )}
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="contestant-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Add contestant'}
            </Button>
          </>
        )}
      >
        <form id="contestant-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <ImageDropzone
            label="Photo"
            shape="portrait"
            value={form.image_url}
            onChange={update('image_url')}
            maxBytes={MAX_PHOTO_BYTES}
            hint="Portrait or square image, up to 5 MB."
            onError={(message) => toast.error(message)}
            onWarning={(message) => toast.warning(message)}
          />

          <div className="adm-form__grid adm-form__grid--3">
            <Field label="Number" required error={errors.pageant_number}>
              <Input
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                prefix="#"
                value={form.pageant_number}
                onChange={(e) => update('pageant_number')(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </Field>
            <Field label="Full name" required error={errors.name} className="adm-span-2">
              <Input value={form.name} onChange={(e) => update('name')(e.target.value)} placeholder="e.g. Maria Santos" autoComplete="off" data-autofocus />
            </Field>
          </div>
          {duplicateNumber && (
            <p className="adm-form__note adm-form__note--warning" role="status">
              #{form.pageant_number} is already used by {duplicateNumber.name} in this division.
            </p>
          )}

          <div className="adm-form__grid">
            <Field label="Age" required error={errors.age}>
              <Input
                type="number"
                min="0"
                max="120"
                inputMode="numeric"
                value={form.age}
                onChange={(e) => update('age')(e.target.value === '' ? '' : Number(e.target.value))}
              />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => update('status')(e.target.value)}>
                {CONTESTANT_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </div>

          <div className="ui-field">
            <span className="ui-field__label" id="contestant-division-label">Division</span>
            {singleDivision ? (
              <div>
                <DivisionBadge division={divisions[0]} />
                <p className="ui-field__hint">This event has a single division.</p>
              </div>
            ) : (
              <div role="radiogroup" aria-labelledby="contestant-division-label" className="adm-choice-row">
                {divisions.map((d) => {
                  const checked =
                    (form.category || '').toLowerCase() === d.name.toLowerCase() ||
                    (form.category || '').toLowerCase() === (d.id || '').toLowerCase();
                  return (
                    <label key={d.id || d.name} className={`adm-choice${checked ? ' is-checked' : ''}`}>
                      <input
                        type="radio"
                        name="contestant-division"
                        value={d.name}
                        checked={checked}
                        onChange={() => update('category')(d.name)}
                      />
                      <span className="ui-swatch" style={{ '--swatch': d.color }} aria-hidden="true" />
                      <span aria-hidden="true">{d.icon}</span>
                      {d.name}
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <fieldset className="adm-fieldset">
            <legend className="ui-field__label">Entered in</legend>
            <p className="ui-field__hint">
              Leave all unticked to enter them in every round for their division. Tick rounds to enter them in those only, for
              example just the singing contest.
            </p>
            {setup.rounds.length > 0 && (
              <div className="adm-check-list">
                {setup.rounds.map((round) => (
                  <Checkbox
                    key={round.id}
                    label={
                      <>
                        {round.name} <span className="adm-muted">· Stage {round.order}</span>
                      </>
                    }
                    checked={form.round_ids.includes(round.id)}
                    onChange={() => toggleRound(round.id)}
                  />
                ))}
              </div>
            )}
            <p className="adm-form__note" role="status">{entrySummary}</p>
          </fieldset>

          <Field label="Location">
            <Input value={form.location} onChange={(e) => update('location')(e.target.value)} placeholder="e.g. Cebu City" />
          </Field>

          <Field label="Image URL" hint="Optional. Paste a link instead of uploading a file.">
            <Input
              type="url"
              value={form.image_url.startsWith('data:') ? '' : form.image_url}
              onChange={(e) => update('image_url')(e.target.value)}
              placeholder="https://"
            />
          </Field>

          <Field label="Biography" hint={`${form.description.length}/500 characters`}>
            <Textarea
              value={form.description}
              onChange={(e) => update('description')(e.target.value)}
              maxLength={500}
              rows={4}
              placeholder="A short introduction shown with their profile."
            />
          </Field>
        </form>
      </Drawer>
    </div>
  );
}

export default ContestantManager;
