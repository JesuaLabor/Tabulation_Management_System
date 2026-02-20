import React, { useState, useEffect, useMemo } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function AuditTrail() {
  const [auditLogs, setAuditLogs] = useState([]);
  const [filteredLogs, setFilteredLogs] = useState([]);
  const [filter, setFilter] = useState({
    entityType: '',
    action: '',
    userType: '',
    searchTerm: '',
    severity: '',
    focusedEntityID: ''
  });

  useEffect(() => {
    fetchAuditLogs();
    const interval = setInterval(fetchAuditLogs, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    applyFilters();
  }, [filter, auditLogs]);

  const fetchAuditLogs = async () => {
    try {
      const response = await adminAPI.getAuditLogs();
      setAuditLogs(response.data || []);
    } catch (error) {
      console.error('Error fetching audit logs:', error);
    }
  };

  const getSeverity = (log) => {
    const action = log.action?.toLowerCase();
    const entity = log.entity_type?.toLowerCase();

    if (action === 'delete') return 'CRITICAL';
    if (action === 'update' && (entity === 'score' || entity === 'judge')) return 'WARNING';
    if (entity === 'branding' || entity === 'criteria') return 'WARNING';

    return 'INFO';
  };

  const activityStats = useMemo(() => {
    if (!auditLogs.length) return Array(24).fill(0);

    // Group by hour for the pulse chart
    const hours = Array(24).fill(0);
    const now = new Date();

    auditLogs.forEach(log => {
      const logDate = new Date(log.timestamp);
      // Only count logs from the last 24 hours
      if (now - logDate < 24 * 60 * 60 * 1000) {
        const hour = logDate.getHours();
        hours[hour]++;
      }
    });

    return hours;
  }, [auditLogs]);

  const applyFilters = () => {
    let filtered = [...auditLogs];

    if (filter.focusedEntityID) {
      filtered = filtered.filter(log => log.entity_id === filter.focusedEntityID);
    }

    if (filter.entityType) {
      filtered = filtered.filter(log => log.entity_type === filter.entityType);
    }

    if (filter.action) {
      filtered = filtered.filter(log => log.action === filter.action);
    }

    if (filter.userType) {
      filtered = filtered.filter(log => log.user_type === filter.userType);
    }

    if (filter.severity) {
      filtered = filtered.filter(log => getSeverity(log) === filter.severity);
    }

    if (filter.searchTerm) {
      const term = filter.searchTerm.toLowerCase();
      filtered = filtered.filter(log =>
        log.entity_type?.toLowerCase().includes(term) ||
        log.action?.toLowerCase().includes(term) ||
        log.user_type?.toLowerCase().includes(term) ||
        log.user_name?.toLowerCase().includes(term) ||
        log.entity_id?.toLowerCase().includes(term) ||
        log.ip_address?.toLowerCase().includes(term)
      );
    }

    setFilteredLogs(filtered);
  };

  const handlePrint = async () => {
    try {
      const response = await adminAPI.downloadAuditLogsPDF(filter.entityType, '');
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const date = new Date().toISOString().split('T')[0];
      const filename = `audit-trail-${date}.pdf`;
      link.setAttribute('download', filename);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      alert('Error generating PDF: ' + error.message);
    }
  };

  const formatTimestamp = (timestamp) => {
    const date = new Date(timestamp);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatChanges = (changes) => {
    if (!changes || Object.keys(changes).length === 0) {
      return <span style={{ color: '#64748b', fontStyle: 'italic' }}>No data captured</span>;
    }
    return Object.entries(changes).map(([key, value]) => (
      <div key={key} className="change-item">
        <span className="change-key">{key}:</span>
        <span className="change-val">{String(value)}</span>
      </div>
    ));
  };

  const getActionBadgeClass = (action) => {
    switch (action?.toLowerCase()) {
      case 'create': return 'badge-success';
      case 'update': return 'badge-warning';
      case 'delete': return 'badge-danger';
      default: return 'badge-info';
    }
  };

  const focusOnEntity = (id) => {
    setFilter(prev => ({ ...prev, focusedEntityID: id, searchTerm: '' }));
  };

  const clearFocus = () => {
    setFilter(prev => ({ ...prev, focusedEntityID: '' }));
  };

  return (
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row no-print">
        <div>
          <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>System Integrity Logs</h2>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '5px' }}>
            <span style={{ color: '#10b981', fontSize: '0.8rem' }}>●</span>
            <p style={{ color: '#94a3b8', fontSize: '0.85rem', margin: 0 }}>
              Live Activity Monitor • {filteredLogs.length} matching events
            </p>
          </div>
        </div>

        <button onClick={handlePrint} className="add-btn" style={{ background: 'rgba(255, 255, 255, 0.05)', border: '1px solid rgba(255, 255, 255, 0.1)', boxShadow: 'none' }}>
          <span>📄</span>
          Export Audit PDF
        </button>
      </div>

      {/* Activity Pulse Section */}
      <div className="activity-pulse-container no-print">
        <div className="pulse-chart-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '1.2rem' }}>📊</span>
            <div>
              <h4 style={{ margin: 0, color: 'white', fontSize: '0.9rem' }}>Activity Pulse</h4>
              <p style={{ margin: 0, color: '#64748b', fontSize: '0.7rem' }}>Event volume over the last 24 hours</p>
            </div>
          </div>
          <div style={{ display: 'flex', gap: '15px' }}>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#ef4444' }}>
                {auditLogs.filter(l => getSeverity(l) === 'CRITICAL').length}
              </div>
              <div style={{ fontSize: '0.6rem', color: '#64748b', textTransform: 'uppercase' }}>Critical</div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#f59e0b' }}>
                {auditLogs.filter(l => getSeverity(l) === 'WARNING').length}
              </div>
              <div style={{ fontSize: '0.6rem', color: '#64748b', textTransform: 'uppercase' }}>Warnings</div>
            </div>
          </div>
        </div>
        <div className="pulse-bars">
          {activityStats.map((count, i) => {
            const max = Math.max(...activityStats, 1);
            const height = (count / max) * 100;
            return (
              <div
                key={i}
                className="pulse-bar"
                style={{ height: `${Math.max(height, 5)}%` }}
                title={`${count} activities at hour ${i}`}
              />
            );
          })}
        </div>
      </div>

      {/* Filter Section - Premium Style */}
      <div className="filter-section no-print" style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '20px', borderRadius: '16px', border: '1px solid rgba(255, 255, 255, 0.05)' }}>
        <div className="quick-filters-row">
          <div
            className={`quick-tag ${!filter.entityType && !filter.action && !filter.severity ? 'active' : ''}`}
            onClick={() => setFilter({ ...filter, entityType: '', action: '', severity: '', focusedEntityID: '' })}
          >
            All Events
          </div>
          <div
            className={`quick-tag ${filter.severity === 'CRITICAL' ? 'active' : ''}`}
            onClick={() => setFilter({ ...filter, severity: 'CRITICAL', entityType: '', action: '' })}
          >
            🔴 Critical Deletions
          </div>
          <div
            className={`quick-tag ${filter.entityType === 'score' ? 'active' : ''}`}
            onClick={() => setFilter({ ...filter, entityType: 'score', severity: '', action: '' })}
          >
            ⚖️ Scoring Activity
          </div>
          <div
            className={`quick-tag ${filter.userType === 'judge' ? 'active' : ''}`}
            onClick={() => setFilter({ ...filter, userType: 'judge', severity: '', entityType: '' })}
          >
            👥 Judge Tasks
          </div>
          {filter.focusedEntityID && (
            <div className="quick-tag active" onClick={clearFocus}>
              🔎 Focused: {filter.focusedEntityID.substring(filter.focusedEntityID.length - 8)} [X]
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '15px', marginTop: '15px' }}>
          <div className="premium-field" style={{ marginBottom: 0 }}>
            <label className="label" style={{ fontSize: '0.65rem' }}>Entity Type</label>
            <select
              className="premium-input"
              value={filter.entityType}
              onChange={(e) => setFilter({ ...filter, entityType: e.target.value })}
              style={{ padding: '8px 12px', fontSize: '0.85rem' }}
            >
              <option value="">All Entities</option>
              <option value="score">Scores</option>
              <option value="criteria">Criteria</option>
              <option value="contestant">Contestants</option>
              <option value="judge">Judges</option>
              <option value="round">Rounds</option>
            </select>
          </div>

          <div className="premium-field" style={{ marginBottom: 0 }}>
            <label className="label" style={{ fontSize: '0.65rem' }}>Severity</label>
            <select
              className="premium-input"
              value={filter.severity}
              onChange={(e) => setFilter({ ...filter, severity: e.target.value })}
              style={{ padding: '8px 12px', fontSize: '0.85rem' }}
            >
              <option value="">All Levels</option>
              <option value="CRITICAL">Critical</option>
              <option value="WARNING">Warning</option>
              <option value="INFO">Information</option>
            </select>
          </div>

          <div className="premium-field" style={{ marginBottom: 0 }}>
            <label className="label" style={{ fontSize: '0.65rem' }}>Action</label>
            <select
              className="premium-input"
              value={filter.action}
              onChange={(e) => setFilter({ ...filter, action: e.target.value })}
              style={{ padding: '8px 12px', fontSize: '0.85rem' }}
            >
              <option value="">All Actions</option>
              <option value="create">Created</option>
              <option value="update">Updated</option>
              <option value="delete">Deleted</option>
            </select>
          </div>

          <div className="premium-field" style={{ marginBottom: 0 }}>
            <label className="label" style={{ fontSize: '0.65rem' }}>Search Logs</label>
            <input
              type="text"
              className="premium-input"
              value={filter.searchTerm}
              onChange={(e) => setFilter({ ...filter, searchTerm: e.target.value })}
              placeholder="IP, Name, or ID..."
              style={{ padding: '8px 12px', fontSize: '0.85rem' }}
            />
          </div>
        </div>
      </div>

      {/* Modern Table Wrapper */}
      <div className="table-container" style={{ marginTop: '5px' }}>
        <table className="modern-table audit-table">
          <thead>
            <tr>
              <th className="timestamp-col">Last Active</th>
              <th className="severity-col">Severity</th>
              <th className="type-col">Entity</th>
              <th className="action-col">Action</th>
              <th className="user-col">Modifier</th>
              <th className="ip-col">Terminal IP</th>
              <th className="id-col">Record ID</th>
              <th className="changes-col">Modification Details</th>
            </tr>
          </thead>
          <tbody>
            {filteredLogs.length === 0 ? (
              <tr>
                <td colSpan="8" className="empty-state">No system activities matched your security parameters</td>
              </tr>
            ) : (
              filteredLogs.map((log) => {
                const severity = getSeverity(log);
                return (
                  <tr key={log.id}>
                    <td className="timestamp-col">{formatTimestamp(log.timestamp)}</td>
                    <td className="severity-col">
                      <span className={`severity-pill ${severity.toLowerCase()}`}>
                        {severity}
                      </span>
                    </td>
                    <td className="type-col">
                      <span className="badge badge-info" style={{ background: 'rgba(139, 92, 246, 0.1)', border: 'none' }}>
                        {log.entity_type}
                      </span>
                    </td>
                    <td className="action-col">
                      <span className={`badge ${getActionBadgeClass(log.action)}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="user-col">
                      <div style={{ fontWeight: 600 }}>{log.user_name || 'System Auto'}</div>
                      <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase' }}>{log.user_type}</div>
                    </td>
                    <td className="ip-col">
                      {log.ip_address || '127.0.0.1'}
                    </td>
                    <td
                      className="id-col"
                      onClick={() => focusOnEntity(log.entity_id)}
                      title="Click to view history of this specific entity"
                    >
                      {log.entity_id ? `...${log.entity_id.substring(log.entity_id.length - 8)}` : '-'}
                    </td>
                    <td className="changes-col">
                      {formatChanges(log.changes)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default AuditTrail;
