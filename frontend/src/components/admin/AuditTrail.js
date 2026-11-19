import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FileDown, History, ShieldCheck, X } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { dateStamp, errorMessage, saveBlob } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  Dialog,
  EmptyState,
  ErrorState,
  PageHeader,
  SearchInput,
  Segmented,
  Select,
  SkeletonList,
  Toolbar,
  useToast,
} from '../ui';
import { relativeTime } from './status';
import './admin.css';

const REFRESH_MS = 30000;
const ENTITY_TYPES = ['score', 'criteria', 'contestant', 'judge', 'round', 'cut', 'branding', 'award', 'projector', 'tiebreak', 'system'];
const ENTITY_LABELS = { criteria: 'Criterion', tiebreak: 'Tie-break rules', system: 'Event data' };
const ACTION_LABELS = {
  create: 'Create',
  update: 'Update',
  delete: 'Delete',
  lock: 'Lock',
  unlock: 'Unlock',
  activate: 'Activate',
  'regenerate-key': 'New key',
  reveal: 'Reveal',
  restore: 'Restore',
  reset: 'Clear',
};
const ACTION_PAST = {
  create: 'created',
  update: 'updated',
  delete: 'deleted',
  lock: 'locked',
  unlock: 'unlocked',
  activate: 'activated',
  'regenerate-key': 'given a new key',
  reveal: 'place revealed',
  restore: 'restored from a backup',
  reset: 'cleared',
};
const ACTION_TONES = {
  create: 'success',
  update: 'info',
  delete: 'danger',
  lock: 'warning',
  unlock: 'warning',
  'regenerate-key': 'warning',
  reveal: 'info',
  restore: 'danger',
  reset: 'danger',
};
const SEVERITY_TONES = { CRITICAL: 'danger', WARNING: 'warning', INFO: 'neutral' };
const SEVERITY_LABELS = { CRITICAL: 'Critical', WARNING: 'Warning', INFO: 'Info' };

const QUICK_FILTERS = [
  { id: 'all', label: 'All activity' },
  { id: 'critical', label: 'Deletions' },
  { id: 'scores', label: 'Scoring' },
  { id: 'judges', label: 'By judges' },
];

function severityOf(log) {
  const action = log.action?.toLowerCase();
  const entity = log.entity_type?.toLowerCase();
  if (action === 'delete' || action === 'restore' || action === 'reset') return 'CRITICAL';
  if (action === 'lock' || action === 'unlock' || action === 'regenerate-key' || entity === 'tiebreak') return 'WARNING';
  if (action === 'update' && (entity === 'score' || entity === 'judge')) return 'WARNING';
  if (entity === 'branding' || entity === 'criteria') return 'WARNING';
  return 'INFO';
}

const capitalize = (value = '') => value.charAt(0).toUpperCase() + value.slice(1);
const entityLabel = (type) => ENTITY_LABELS[type] || capitalize(type);
const actionLabel = (action) => ACTION_LABELS[action] || capitalize(action);

// Settings and whole-event actions have no single record; the server stores a zero id for them.
const recordId = (log) => (log.entity_id && !/^0+$/.test(log.entity_id) ? log.entity_id : '');

function actorName(log) {
  if (log.user_name) return log.user_name;
  if (log.user_type) return `${capitalize(log.user_type)} (name not recorded)`;
  return 'System';
}

function displayValue(value) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'string') {
    if (value.startsWith('data:')) return '[image data]';
    return value.length > 160 ? `${value.slice(0, 157)}…` : value;
  }
  if (typeof value === 'object') {
    const text = JSON.stringify(value);
    return text.length > 160 ? `${text.slice(0, 157)}…` : text;
  }
  return String(value);
}

function diffRows(oldValue, newValue) {
  const before = oldValue && typeof oldValue === 'object' ? oldValue : {};
  const after = newValue && typeof newValue === 'object' ? newValue : {};
  const keys = Array.from(new Set([...Object.keys(before), ...Object.keys(after)])).filter((k) => k !== '_id' && k !== 'id');
  return keys
    .map((key) => ({
      key,
      before: before[key],
      after: after[key],
      changed: JSON.stringify(before[key]) !== JSON.stringify(after[key]),
    }))
    .sort((a, b) => Number(b.changed) - Number(a.changed) || a.key.localeCompare(b.key));
}

function ActivityStrip({ logs }) {
  const buckets = useMemo(() => {
    const now = Date.now();
    const hours = Array.from({ length: 24 }, () => 0);
    logs.forEach((log) => {
      const hoursAgo = Math.floor((now - new Date(log.timestamp).getTime()) / 3600000);
      if (hoursAgo >= 0 && hoursAgo < 24) hours[23 - hoursAgo] += 1;
    });
    return hours;
  }, [logs]);
  const max = Math.max(1, ...buckets);
  const total = buckets.reduce((a, b) => a + b, 0);

  if (total === 0) {
    return <p className="adm-muted adm-activity__empty">No activity in the last 24 hours.</p>;
  }

  return (
    <div className="adm-activity">
      <div className="adm-activity__bars" role="img" aria-label={`${total} events in the last 24 hours`}>
        {buckets.map((count, i) => (
          <span
            key={i}
            className="adm-activity__bar"
            style={{ height: `${count ? Math.max(8, (count / max) * 100) : 3}%` }}
            title={`${count} event${count === 1 ? '' : 's'} · ${23 - i === 0 ? 'this hour' : `${23 - i} h ago`}`}
          />
        ))}
      </div>
      <div className="adm-activity__axis" aria-hidden="true">
        <span>24 h ago</span>
        <span>12 h ago</span>
        <span>Now</span>
      </div>
    </div>
  );
}

function AuditTrail() {
  const toast = useToast();
  const [logs, setLogs] = useState([]);
  const [status, setStatus] = useState('loading');
  const [quick, setQuick] = useState('all');
  const [entity, setEntity] = useState('');
  const [action, setAction] = useState('');
  const [severity, setSeverity] = useState('');
  const [search, setSearch] = useState('');
  const [focusId, setFocusId] = useState('');
  const [detail, setDetail] = useState(null);
  const [exporting, setExporting] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await adminAPI.getAuditLogs();
      setLogs(response.data || []);
      setStatus('ready');
    } catch (error) {
      console.error('Error fetching audit logs:', error);
      setStatus((current) => (current === 'ready' ? current : 'error'));
    }
  }, []);

  useEffect(() => {
    load();
    const interval = setInterval(load, REFRESH_MS);
    return () => clearInterval(interval);
  }, [load]);

  const counts = useMemo(
    () => ({
      critical: logs.filter((l) => severityOf(l) === 'CRITICAL').length,
      warning: logs.filter((l) => severityOf(l) === 'WARNING').length,
    }),
    [logs],
  );

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return logs.filter((log) => {
      if (focusId && log.entity_id !== focusId) return false;
      if (quick === 'critical' && severityOf(log) !== 'CRITICAL') return false;
      if (quick === 'scores' && log.entity_type !== 'score') return false;
      if (quick === 'judges' && log.user_type !== 'judge') return false;
      if (entity && log.entity_type !== entity) return false;
      if (action && log.action !== action) return false;
      if (severity && severityOf(log) !== severity) return false;
      if (term) {
        const haystack = [log.entity_type, log.action, log.user_type, log.user_name, log.entity_id, log.ip_address]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [logs, focusId, quick, entity, action, severity, search]);

  const filtersActive = quick !== 'all' || entity || action || severity || search || focusId;
  const clearFilters = () => {
    setQuick('all');
    setEntity('');
    setAction('');
    setSeverity('');
    setSearch('');
    setFocusId('');
  };

  const exportPdf = async () => {
    setExporting(true);
    try {
      const response = await adminAPI.downloadAuditLogsPDF(entity, focusId);
      saveBlob(response.data, `audit-trail-${dateStamp()}.pdf`, 'application/pdf');
      toast.success('Audit PDF downloaded.');
    } catch (error) {
      toast.error(`PDF export failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(false);
    }
  };

  const columns = [
    {
      key: 'timestamp',
      header: 'When',
      width: 130,
      sortValue: (l) => new Date(l.timestamp).getTime(),
      render: (l) => (
        <time dateTime={l.timestamp} title={new Date(l.timestamp).toLocaleString()}>
          {relativeTime(l.timestamp)}
        </time>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      sortValue: (l) => ['CRITICAL', 'WARNING', 'INFO'].indexOf(severityOf(l)),
      render: (l) => {
        const sev = severityOf(l);
        return <Badge tone={SEVERITY_TONES[sev]} dot>{SEVERITY_LABELS[sev]}</Badge>;
      },
    },
    {
      key: 'event',
      header: 'Event',
      sortValue: (l) => `${l.entity_type} ${l.action}`,
      render: (l) => (
        <span className="adm-audit-event">
          <Badge tone={ACTION_TONES[l.action] || 'neutral'}>{actionLabel(l.action)}</Badge>
          <span>{entityLabel(l.entity_type)}</span>
        </span>
      ),
    },
    {
      key: 'user',
      header: 'By',
      sortValue: (l) => l.user_name || '',
      render: (l) => (
        <div className="adm-stacked-text">
          <span className="adm-stacked-text__title">{actorName(l)}</span>
          {l.user_name && l.user_type && <span className="adm-stacked-text__sub">{capitalize(l.user_type)}</span>}
        </div>
      ),
    },
    {
      key: 'entity_id',
      header: 'Record',
      sortable: false,
      render: (l) =>
        recordId(l) ? (
          <button
            type="button"
            className="adm-link-button adm-mono"
            onClick={() => setFocusId(l.entity_id)}
            title="Show only this record’s history"
          >
            …{l.entity_id.slice(-8)}
          </button>
        ) : (
          '—'
        ),
    },
    {
      key: 'changes',
      header: 'Changes',
      sortable: false,
      hideOnMobile: true,
      render: (l) => {
        const changed = l.changes ? Object.keys(l.changes) : [];
        if (changed.length === 0) return <span className="adm-muted">{l.old_value || l.new_value ? 'View details' : 'Not recorded'}</span>;
        return (
          <span className="adm-audit-changes" title={changed.join(', ')}>
            {changed.slice(0, 3).join(', ')}
            {changed.length > 3 && ` +${changed.length - 3}`}
          </span>
        );
      },
    },
    { key: 'ip_address', header: 'IP address', hideOnMobile: true, render: (l) => <span className="adm-mono adm-muted">{l.ip_address || '—'}</span> },
  ];

  const detailDiff = detail ? diffRows(detail.old_value, detail.new_value) : [];
  const detailChanges = detail?.changes ? Object.entries(detail.changes) : [];

  return (
    <div className="adm-section">
      <PageHeader
        title="Audit trail"
        description="Every change made by admins and judges, newest first. Select an entry to see exactly what changed."
        actions={<Button icon={FileDown} onClick={exportPdf} loading={exporting}>Export PDF</Button>}
      />

      {status === 'loading' ? (
        <SkeletonList rows={6} height={48} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      ) : (
        <>
          <Card className="adm-audit-summary">
            <CardHeader
              icon={History}
              title="Activity in the last 24 hours"
              description={`${logs.length.toLocaleString()} events recorded in total. Refreshes every 30 seconds.`}
              actions={
                <>
                  <Badge tone="danger" dot>{counts.critical} critical</Badge>
                  <Badge tone="warning" dot>{counts.warning} warnings</Badge>
                </>
              }
            />
            <ActivityStrip logs={logs} />
          </Card>

          <Toolbar>
            <Segmented label="Quick filter" value={quick} onChange={setQuick} items={QUICK_FILTERS} />
            <SearchInput value={search} onChange={setSearch} placeholder="Search name, record or IP" label="Search audit log" />
          </Toolbar>
          <Toolbar>
            <div className="adm-inline-field">
              <label htmlFor="audit-entity" className="ui-sr-only">Entity</label>
              <Select id="audit-entity" value={entity} onChange={(e) => setEntity(e.target.value)}>
                <option value="">All records</option>
                {ENTITY_TYPES.map((t) => <option key={t} value={t}>{entityLabel(t)}</option>)}
              </Select>
            </div>
            <div className="adm-inline-field">
              <label htmlFor="audit-action" className="ui-sr-only">Action</label>
              <Select id="audit-action" value={action} onChange={(e) => setAction(e.target.value)}>
                <option value="">All actions</option>
                <option value="create">Created</option>
                <option value="update">Updated</option>
                <option value="delete">Deleted</option>
                <option value="lock">Locked</option>
                <option value="unlock">Unlocked</option>
                <option value="regenerate-key">New judge key</option>
                <option value="reveal">Winner reveal</option>
                <option value="restore">Restored</option>
                <option value="reset">Cleared</option>
              </Select>
            </div>
            <div className="adm-inline-field">
              <label htmlFor="audit-severity" className="ui-sr-only">Severity</label>
              <Select id="audit-severity" value={severity} onChange={(e) => setSeverity(e.target.value)}>
                <option value="">All severities</option>
                <option value="CRITICAL">Critical</option>
                <option value="WARNING">Warning</option>
                <option value="INFO">Info</option>
              </Select>
            </div>
            {focusId && (
              <Button size="sm" variant="secondary" iconRight={X} onClick={() => setFocusId('')} title="Show all records again">
                Record …{focusId.slice(-8)}
                <span className="ui-sr-only">, clear record filter</span>
              </Button>
            )}
            {filtersActive && (
              <Button size="sm" variant="ghost" onClick={clearFilters}>Clear filters</Button>
            )}
            <span className="adm-muted adm-toolbar-count">{filtered.length.toLocaleString()} shown</span>
          </Toolbar>

          <DataTable
            columns={columns}
            rows={filtered}
            caption="Audit log entries"
            defaultSort={{ key: 'timestamp', dir: 'desc' }}
            onRowClick={setDetail}
            pageSize={50}
            dense
            rowClassName={(l) => (severityOf(l) === 'CRITICAL' ? 'adm-row--critical' : undefined)}
            empty={
              <EmptyState
                icon={ShieldCheck}
                title={logs.length ? 'No entries match these filters' : 'No activity recorded yet'}
                description={logs.length ? 'Try clearing a filter.' : 'Every score and every change made in the admin console appears here.'}
                action={filtersActive && <Button size="sm" onClick={clearFilters}>Clear filters</Button>}
              />
            }
          />
        </>
      )}

      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        size="lg"
        title={detail ? `${entityLabel(detail.entity_type)} ${ACTION_PAST[detail.action] || detail.action}` : ''}
        description={
          detail
            ? `${new Date(detail.timestamp).toLocaleString()} · ${actorName(detail)}${detail.ip_address ? ` · ${detail.ip_address}` : ''}`
            : ''
        }
        footer={
          <>
            {detail && recordId(detail) && (
              <Button
                variant="ghost"
                onClick={() => {
                  setFocusId(detail.entity_id);
                  setDetail(null);
                }}
              >
                Show this record’s history
              </Button>
            )}
            <Button onClick={() => setDetail(null)}>Close</Button>
          </>
        }
      >
        {detail && (
          <div className="adm-stack adm-stack--tight">
            <p className="adm-dialog-meta">
              <Badge tone={SEVERITY_TONES[severityOf(detail)]} dot>{SEVERITY_LABELS[severityOf(detail)]}</Badge>
              {recordId(detail) && <span className="adm-mono adm-muted">Record {detail.entity_id}</span>}
            </p>

            {detailDiff.length > 0 ? (
              <div className="adm-simple-table-wrap">
                <table className="adm-simple-table adm-diff">
                  <caption className="ui-sr-only">Before and after values</caption>
                  <thead>
                    <tr>
                      <th scope="col">Field</th>
                      <th scope="col">Before</th>
                      <th scope="col">After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailDiff.map((row) => (
                      <tr key={row.key} className={row.changed ? 'is-changed' : undefined}>
                        <th scope="row">{row.key}</th>
                        <td className="adm-diff__before">{displayValue(row.before)}</td>
                        <td className="adm-diff__after">{displayValue(row.after)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : detailChanges.length > 0 ? (
              <dl className="adm-change-list">
                {detailChanges.map(([key, value]) => (
                  <div key={key}>
                    <dt>{key}</dt>
                    <dd>{displayValue(value)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="adm-muted">No field-level details were recorded for this event.</p>
            )}
          </div>
        )}
      </Dialog>
    </div>
  );
}

export default AuditTrail;
