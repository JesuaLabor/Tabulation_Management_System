import React, { useRef, useState } from 'react';
import { AlertTriangle, DatabaseBackup, Download, Eraser, FileUp, RotateCcw } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { dateStamp, errorMessage, saveBlob } from '../../utils/download';
import { Button, Card, CardHeader, PageHeader, useConfirm, useToast } from '../ui';
import './admin.css';

const COLLECTION_LABELS = {
  contestants: 'contestants',
  judges: 'judges',
  rounds: 'rounds',
  criteria: 'criteria',
  cuts: 'cuts',
  scores: 'scores',
  awards: 'awards',
  branding: 'branding layouts',
  audit_logs: 'audit entries',
};

function describeCounts(counts) {
  return Object.entries(COLLECTION_LABELS)
    .filter(([key]) => counts[key])
    .map(([key, label]) => `${counts[key]} ${label}`)
    .join(', ');
}

function BackupRestore() {
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState('');
  const [pending, setPending] = useState(null); // { name, file } chosen for restore
  const fileRef = useRef(null);

  const downloadBackup = async () => {
    const res = await adminAPI.downloadBackup();
    saveBlob(res.data, `tabulation-backup-${dateStamp()}.json`, 'application/json');
  };

  const handleDownload = async () => {
    setBusy('download');
    try {
      await downloadBackup();
      toast.success('Backup downloaded. Keep it somewhere safe, such as a USB drive.');
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not create the backup.'));
    } finally {
      setBusy('');
    }
  };

  const handleFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (parsed?.format !== 'tabulation-backup' || !parsed.collections) throw new Error('not a backup');
      const counts = Object.fromEntries(Object.entries(parsed.collections).map(([k, v]) => [k, Array.isArray(v) ? v.length : 0]));
      setPending({ name: file.name, file: parsed, counts });
    } catch {
      toast.error('That file isn’t a tabulation backup.');
    }
  };

  const handleRestore = async () => {
    const ok = await confirm({
      title: 'Replace all event data with this backup?',
      message: `Everything currently in the system is replaced by ${pending.name} (${describeCounts(pending.counts) || 'no records'}). A safety copy of the current data is saved on the server first.`,
      confirmLabel: 'Restore backup',
      tone: 'danger',
      requireText: 'RESTORE',
    });
    if (!ok) return;
    setBusy('restore');
    try {
      const res = await adminAPI.restoreBackup(pending.file);
      toast.success(`Restored ${describeCounts(res.data.restored) || 'the backup'}. The previous data was saved to ${res.data.safety_copy}.`, { duration: 10000 });
      setPending(null);
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not restore the backup.'), { duration: 10000 });
    } finally {
      setBusy('');
    }
  };

  const handleReset = async (scope) => {
    const isEvent = scope === 'event';
    const ok = await confirm({
      title: isEvent ? 'Start a new event?' : 'Clear all scores?',
      message: isEvent
        ? 'Contestants, judges, rounds, criteria, cuts, scores, awards and tie-break rules are removed. Branding layouts and the audit trail stay. A backup downloads to this computer first.'
        : 'Every score is removed; contestants, judges, rounds and criteria stay. Use this after a rehearsal. A backup downloads to this computer first.',
      confirmLabel: isEvent ? 'Start new event' : 'Clear scores',
      tone: 'danger',
      requireText: isEvent ? 'NEW EVENT' : 'CLEAR SCORES',
    });
    if (!ok) return;
    setBusy(scope);
    try {
      await downloadBackup();
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not download a backup, so nothing was cleared.'));
      setBusy('');
      return;
    }
    try {
      const res = await adminAPI.resetEvent(scope);
      toast.success(
        `${isEvent ? 'Ready for a new event.' : 'All scores cleared.'} A backup was downloaded, and the server also kept ${res.data.safety_copy}.`,
        { duration: 10000 },
      );
    } catch (err) {
      toast.error(await errorMessage(err, 'Could not clear the data.'));
    } finally {
      setBusy('');
    }
  };

  return (
    <div className="adm-section">
      <PageHeader
        title="Backup & restore"
        description="Keep a copy of your event in one file, bring it back on any computer, and start fresh for the next event."
      />

      <div className="adm-stack">
        <Card>
          <CardHeader
            icon={DatabaseBackup}
            title="Download a backup"
            description="One file with contestants, judges, rounds, criteria, scores, branding, awards and the audit trail. Download one before and after every event."
            actions={
              <Button variant="primary" icon={Download} onClick={handleDownload} loading={busy === 'download'} disabled={Boolean(busy)}>
                Download backup
              </Button>
            }
          />
        </Card>

        <Card>
          <CardHeader
            icon={RotateCcw}
            title="Restore from a backup"
            description="Replaces everything in the system with the contents of a backup file."
            actions={
              <>
                <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={handleFile} />
                <Button icon={FileUp} onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
                  Choose backup file
                </Button>
              </>
            }
          />
          {pending && (
            <div className="adm-restore">
              <div className="adm-stacked-text">
                <span className="adm-stacked-text__title">{pending.name}</span>
                <span className="adm-stacked-text__sub">
                  {pending.file.created_at ? `Made ${new Date(pending.file.created_at).toLocaleString()} · ` : ''}
                  {describeCounts(pending.counts) || 'No records'}
                </span>
              </div>
              <div className="adm-restore__actions">
                <Button variant="ghost" onClick={() => setPending(null)} disabled={busy === 'restore'}>Cancel</Button>
                <Button variant="danger" icon={RotateCcw} onClick={handleRestore} loading={busy === 'restore'}>
                  Restore this backup
                </Button>
              </div>
            </div>
          )}
        </Card>

        <Card className="adm-danger-zone">
          <CardHeader
            icon={Eraser}
            title="Start fresh"
            description="A backup downloads to this computer before anything is cleared, and the server keeps its own copy."
          />
          <div className="adm-danger-zone__rows">
            <div className="adm-danger-zone__row">
              <div className="adm-stacked-text">
                <span className="adm-stacked-text__title">Clear scores only</span>
                <span className="adm-stacked-text__sub">After a rehearsal: keep the contestants, judges and rounds, remove every score.</span>
              </div>
              <Button variant="danger-ghost" onClick={() => handleReset('scores')} loading={busy === 'scores'} disabled={Boolean(busy)}>
                Clear scores
              </Button>
            </div>
            <div className="adm-danger-zone__row">
              <div className="adm-stacked-text">
                <span className="adm-stacked-text__title">Start a new event</span>
                <span className="adm-stacked-text__sub">For your next client: remove everything except branding layouts and the audit trail.</span>
              </div>
              <Button variant="danger" icon={AlertTriangle} onClick={() => handleReset('event')} loading={busy === 'event'} disabled={Boolean(busy)}>
                Start new event
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
}

export default BackupRestore;
