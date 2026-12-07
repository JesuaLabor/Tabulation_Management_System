import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import { AlertTriangle, Copy, Download, Ellipsis, Pencil, QrCode, RefreshCw, Scale, Trash2, UserPlus } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { copyText } from '../../utils/clipboard';
import { errorMessage } from '../../utils/download';
import {
  Avatar,
  Badge,
  Button,
  Checkbox,
  DataTable,
  Dialog,
  Drawer,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  Input,
  Menu,
  PageHeader,
  Select,
  SkeletonList,
  Tabs,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { JUDGE_STATUSES, judgeTone } from './status';
import './admin.css';

// Keys issued now look like K7QM-2XRP-9HDT. Older keys were the judge's name plus four digits,
// which anyone who heard the name announced could guess.
const STRONG_KEY = /^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/;
export const hasWeakKey = (judge) => Boolean(judge.access_key) && !STRONG_KEY.test(judge.access_key);

const EMPTY_FORM = { name: '', email: '', role: 'Judge', status: 'Pending', round_ids: [], access_key: '' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function signInUrl(key) {
  // In the fragment, which browsers never send to the server, so the key stays out of its logs.
  return `${window.location.origin}/judge#key=${encodeURIComponent(key)}`;
}

function isLoopbackHost() {
  return ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname);
}

function JudgeAccessDialog({ judge, accessKey, open, onClose, fresh = false }) {
  const toast = useToast();
  const [qr, setQr] = useState('');
  const url = accessKey ? signInUrl(accessKey) : '';

  useEffect(() => {
    setQr('');
    if (!open || !url) return undefined;
    let cancelled = false;
    QRCode.toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: 'M', color: { dark: '#0b0b0b', light: '#ffffff' } })
      .then((data) => {
        if (!cancelled) setQr(data);
      })
      .catch(() => {
        if (!cancelled) setQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [open, url]);

  const copy = async (text, what) => {
    if (await copyText(text)) toast.success(`${what} copied.`);
    else toast.error(`Couldn't copy automatically. Select the ${what.toLowerCase()} and copy it manually.`);
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={fresh ? `New access key for ${judge?.name}` : `Sign-in for ${judge?.name}`}
      description={fresh ? 'The previous key no longer works. Share this one with the judge.' : 'Scan with the judge’s device or share the key.'}
      footer={<Button variant="primary" onClick={onClose}>Done</Button>}
    >
      <div className="adm-access">
        <div className="adm-access__qr">
          {qr ? <img src={qr} alt={`QR code that signs ${judge?.name} in to the judge portal`} /> : <SkeletonList rows={1} height={200} />}
        </div>
        <div className="adm-access__details">
          <Field label="Access key">
            <div className="adm-copy-row">
              <Input value={accessKey || ''} readOnly className="adm-mono" onFocus={(e) => e.target.select()} />
              <IconButton icon={Copy} label="Copy access key" variant="secondary" onClick={() => copy(accessKey, 'Access key')} />
            </div>
          </Field>
          <Field label="Sign-in link">
            <div className="adm-copy-row">
              <Input value={url} readOnly className="adm-mono" onFocus={(e) => e.target.select()} />
              <IconButton icon={Copy} label="Copy sign-in link" variant="secondary" onClick={() => copy(url, 'Link')} />
            </div>
          </Field>
          {isLoopbackHost() && (
            <p className="adm-form__note adm-form__note--warning">
              <AlertTriangle size={14} aria-hidden="true" />
              This link uses {window.location.hostname}, which other devices can’t reach. Open the admin from your network
              address (for example http://192.168.x.x:3000) to get a link phones can use.
            </p>
          )}
          {qr && (
            <Button as="a" href={qr} download={`judge-${(judge?.name || 'signin').replace(/\s+/g, '-').toLowerCase()}-qr.png`} size="sm" icon={Download}>
              Download QR image
            </Button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function JudgeManager() {
  const { setup, refreshSetup } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [judges, setJudges] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [status, setStatus] = useState('loading');
  const [tab, setTab] = useState('All');

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [initialForm, setInitialForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const [access, setAccess] = useState(null);

  const load = useCallback(async () => {
    try {
      const [judgesRes, roundsRes] = await Promise.all([adminAPI.getJudges(), adminAPI.getRounds()]);
      setJudges(judgesRes.data || []);
      setRounds((roundsRes.data || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)));
      setStatus('ready');
    } catch (error) {
      console.error('Error fetching judges:', error);
      setStatus('error');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const result = { All: judges.length };
    JUDGE_STATUSES.forEach((s) => {
      result[s] = judges.filter((j) => (j.status || 'Pending') === s).length;
    });
    return result;
  }, [judges]);

  const visible = tab === 'All' ? judges : judges.filter((j) => (j.status || 'Pending') === tab);
  const roundName = (id) => rounds.find((r) => r.id === id)?.name;

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setInitialForm(EMPTY_FORM);
    setErrors({});
    setDrawerOpen(true);
  };

  const openEdit = (judge) => {
    const values = {
      name: judge.name || '',
      email: judge.email || '',
      role: judge.role || 'Judge',
      status: judge.status || 'Pending',
      round_ids: judge.round_ids || [],
      access_key: judge.access_key || '',
    };
    setEditing(judge);
    setForm(values);
    setInitialForm(values);
    setErrors({});
    setDrawerOpen(true);
  };

  const dirty = drawerOpen && JSON.stringify(form) !== JSON.stringify(initialForm);

  const update = (field, value) => {
    setForm((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const toggleRound = (roundId) => {
    setForm((current) => ({
      ...current,
      round_ids: current.round_ids.includes(roundId)
        ? current.round_ids.filter((id) => id !== roundId)
        : [...current.round_ids, roundId],
    }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) nextErrors.name = 'Enter the judge’s name.';
    if (!EMAIL_RE.test(form.email.trim())) nextErrors.email = 'Enter a valid email address.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;

    const payload = { ...form, name: form.name.trim(), email: form.email.trim(), role: form.role.trim() || 'Judge' };
    setSaving(true);
    try {
      if (editing) {
        await adminAPI.updateJudge(editing.id, payload);
        toast.success(`Saved ${payload.name}.`);
      } else {
        await adminAPI.createJudge(payload);
        toast.success(`Added ${payload.name}. Share their sign-in from the judges list.`);
      }
      setDrawerOpen(false);
      setEditing(null);
      load();
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not save the judge.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (judge) => {
    const ok = await confirm({
      title: `Remove ${judge.name}?`,
      message: 'Their access key stops working immediately. A judge who has already submitted scores can’t be removed, so results never change; set them to Declined instead. This can’t be undone.',
      confirmLabel: 'Remove judge',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await adminAPI.deleteJudge(judge.id);
      toast.success(`Removed ${judge.name}.`);
      if (editing?.id === judge.id) {
        setDrawerOpen(false);
        setEditing(null);
      }
      load();
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not remove the judge.'));
    }
  };

  const handleRegenerate = async (judge) => {
    const ok = await confirm({
      title: `Issue a new key for ${judge.name}?`,
      message: 'Their current key stops working right away. They’ll need the new key or QR code to sign in again.',
      confirmLabel: 'Issue new key',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      const response = await adminAPI.regenerateAccessKey(judge.id);
      setAccess({ judge, key: response.data?.access_key, fresh: true });
      load();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not issue a new key.'));
    }
  };

  const weakKeyJudges = judges.filter(hasWeakKey);
  const [replacingKeys, setReplacingKeys] = useState(false);

  const handleReplaceWeakKeys = async () => {
    const count = weakKeyJudges.length;
    const ok = await confirm({
      title: `Issue new keys for ${count} judge${count === 1 ? '' : 's'}?`,
      message: 'Their current keys stop working right away. Share the new QR codes or keys with them before scoring starts.',
      confirmLabel: 'Issue new keys',
      tone: 'danger',
    });
    if (!ok) return;
    setReplacingKeys(true);
    const results = await Promise.allSettled(weakKeyJudges.map((j) => adminAPI.regenerateAccessKey(j.id)));
    setReplacingKeys(false);
    const failed = results.filter((r) => r.status === 'rejected').length;
    load();
    if (failed) toast.error(`${failed} of ${count} keys could not be replaced. Try again.`);
    else toast.success(`Issued ${count} new key${count === 1 ? '' : 's'}. Use the QR button next to each judge to share them.`, { duration: 8000 });
  };

  const columns = [
    {
      key: 'name',
      header: 'Judge',
      render: (j) => (
        <div className="adm-person">
          <Avatar name={j.name} size={36} />
          <div className="adm-person__text">
            <span className="adm-person__name">{j.name}</span>
            <span className="adm-person__meta">{j.email || 'No email'}</span>
          </div>
        </div>
      ),
    },
    { key: 'role', header: 'Role', hideOnMobile: true, render: (j) => j.role || 'Judge' },
    {
      key: 'status',
      header: 'Status',
      render: (j) => (
        <Badge tone={judgeTone(j.status)} dot>
          {j.status || 'Pending'}
        </Badge>
      ),
    },
    {
      key: 'rounds',
      header: 'Rounds',
      sortValue: (j) => j.round_ids?.length || 0,
      render: (j) =>
        j.round_ids?.length ? (
          <div className="adm-chips">
            {j.round_ids.map((id) => (
              <span key={id} className="adm-chip">{roundName(id) || 'Deleted round'}</span>
            ))}
          </div>
        ) : (
          <Badge tone="warning" icon={AlertTriangle}>No rounds</Badge>
        ),
    },
    {
      key: 'access_key',
      header: 'Access key',
      sortable: false,
      hideOnMobile: true,
      render: (j) => <code className="adm-key">{j.access_key}</code>,
    },
    {
      key: 'actions',
      actions: true,
      render: (j) => (
        <>
          <IconButton icon={QrCode} label={`Show sign-in for ${j.name}`} size="sm" onClick={() => setAccess({ judge: j, key: j.access_key })} />
          <IconButton icon={Pencil} label={`Edit ${j.name}`} size="sm" onClick={() => openEdit(j)} />
          <Menu
            label={`More actions for ${j.name}`}
            trigger={<IconButton icon={Ellipsis} label={`More actions for ${j.name}`} size="sm" />}
            items={[
              { id: 'regen', label: 'Issue new access key', icon: RefreshCw, onSelect: () => handleRegenerate(j) },
              { type: 'separator' },
              { id: 'delete', label: 'Remove judge', icon: Trash2, tone: 'danger', onSelect: () => handleDelete(j) },
            ]}
          />
        </>
      ),
    },
  ];

  const tabs = [
    { id: 'All', label: 'All', count: counts.All },
    ...JUDGE_STATUSES.map((s) => ({ id: s, label: s, count: counts[s] })),
  ];

  const noRounds = setup.loaded && setup.rounds.length === 0;

  return (
    <div className="adm-section">
      <PageHeader
        title="Judges"
        description="Panel members, their status and the rounds they can score. Judges only see rounds that are live or completed and assigned to them."
        actions={<Button variant="primary" icon={UserPlus} onClick={openCreate}>Add judge</Button>}
      />

      {noRounds && (
        <div className="adm-callout adm-callout--warning" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>Create rounds first so you can assign judges to them.</span>
        </div>
      )}

      {weakKeyJudges.length > 0 && (
        <div className="adm-callout adm-callout--warning adm-callout--action" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>
            {weakKeyJudges.length === 1 ? '1 judge uses' : `${weakKeyJudges.length} judges use`} an older access key made from
            their name, which is easy to guess. Issue new keys before your event.
          </span>
          <Button size="sm" icon={RefreshCw} onClick={handleReplaceWeakKeys} loading={replacingKeys}>
            Issue new keys
          </Button>
        </div>
      )}

      <Tabs items={tabs} value={tab} onChange={setTab} idBase="judges" label="Filter judges by status" className="adm-section__tabs" />

      <div role="tabpanel" id={`judges-panel-${tab}`} aria-labelledby={`judges-tab-${tab}`}>
        {status === 'loading' ? (
          <SkeletonList rows={4} height={56} />
        ) : status === 'error' ? (
          <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
        ) : (
          <DataTable
            columns={columns}
            rows={visible}
            caption="Judges"
            defaultSort={{ key: 'name', dir: 'asc' }}
            onRowClick={openEdit}
            empty={
              judges.length === 0 ? (
                <EmptyState
                  icon={Scale}
                  title="No judges yet"
                  description="Add each panel member, assign their rounds, then share their QR code or access key."
                  action={<Button variant="primary" icon={UserPlus} onClick={openCreate}>Add judge</Button>}
                />
              ) : (
                <EmptyState compact icon={Scale} title={`No ${tab.toLowerCase()} judges`} description="Judges with this status will appear here." />
              )
            }
          />
        )}
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => {
          setDrawerOpen(false);
          setEditing(null);
        }}
        dirty={dirty}
        title={editing ? `Edit ${editing.name}` : 'Add judge'}
        description={editing ? 'Update their details, status and round access.' : 'An access key is generated when you save.'}
        footer={(requestClose) => (
          <>
            {editing && (
              <Button variant="danger-ghost" icon={Trash2} className="ui-drawer__footer-start" onClick={() => handleDelete(editing)}>
                Remove
              </Button>
            )}
            <Button onClick={requestClose}>Cancel</Button>
            <Button type="submit" form="judge-form" variant="primary" loading={saving}>
              {editing ? 'Save changes' : 'Add judge'}
            </Button>
          </>
        )}
      >
        <form id="judge-form" className="adm-form" onSubmit={handleSubmit} noValidate>
          <Field label="Full name" required error={errors.name}>
            <Input value={form.name} onChange={(e) => update('name', e.target.value)} placeholder="e.g. Dr. Ana Reyes" autoComplete="off" data-autofocus />
          </Field>
          <Field label="Email" required error={errors.email}>
            <Input type="email" value={form.email} onChange={(e) => update('email', e.target.value)} placeholder="judge@example.com" autoComplete="off" />
          </Field>
          <div className="adm-form__grid">
            <Field label="Role" hint="Shown on score sheets.">
              <Input value={form.role} onChange={(e) => update('role', e.target.value)} list="judge-role-options" />
            </Field>
            <Field label="Status">
              <Select value={form.status} onChange={(e) => update('status', e.target.value)}>
                {JUDGE_STATUSES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </Select>
            </Field>
          </div>
          <datalist id="judge-role-options">
            <option value="Judge" />
            <option value="Chief Adjudicator" />
            <option value="Guest Judge" />
          </datalist>

          <fieldset className="adm-fieldset">
            <legend className="ui-field__label">Rounds this judge can score</legend>
            {rounds.length === 0 ? (
              <p className="ui-field__hint">No rounds yet. Create rounds, then come back to assign them.</p>
            ) : (
              <>
                <div className="adm-check-list">
                  {rounds.map((round) => (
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
                {form.round_ids.length === 0 && (
                  <p className="adm-form__note adm-form__note--warning">
                    <AlertTriangle size={14} aria-hidden="true" />
                    Without at least one round, this judge has nothing to score.
                  </p>
                )}
              </>
            )}
          </fieldset>
        </form>
      </Drawer>

      <JudgeAccessDialog
        open={Boolean(access)}
        judge={access?.judge}
        accessKey={access?.key}
        fresh={access?.fresh}
        onClose={() => setAccess(null)}
      />
    </div>
  );
}

export default JudgeManager;
