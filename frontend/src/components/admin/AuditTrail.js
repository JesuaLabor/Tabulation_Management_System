import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function AuditTrail() {
  const [auditLogs, setAuditLogs] = useState([]);
  const [filteredLogs, setFilteredLogs] = useState([]);
  const [filter, setFilter] = useState({
    entityType: '',
    action: '',
    userType: '',
    searchTerm: ''
  });

  useEffect(() => {
    fetchAuditLogs();
  }, []);

  useEffect(() => {
    applyFilters();
  }, [filter, auditLogs]);

  const fetchAuditLogs = async () => {
    try {
      const response = await adminAPI.getAuditLogs();
      setAuditLogs(response.data || []);
    } catch (error) {
      alert('Error fetching audit logs: ' + error.message);
    }
  };

  const applyFilters = () => {
    let filtered = [...auditLogs];

    if (filter.entityType) {
      filtered = filtered.filter(log => log.entity_type === filter.entityType);
    }

    if (filter.action) {
      filtered = filtered.filter(log => log.action === filter.action);
    }

    if (filter.userType) {
      filtered = filtered.filter(log => log.user_type === filter.userType);
    }

    if (filter.searchTerm) {
      const term = filter.searchTerm.toLowerCase();
      filtered = filtered.filter(log =>
        log.entity_type?.toLowerCase().includes(term) ||
        log.action?.toLowerCase().includes(term) ||
        log.user_type?.toLowerCase().includes(term) ||
        log.user_name?.toLowerCase().includes(term) ||
        log.entity_id?.toLowerCase().includes(term)
      );
    }

    setFilteredLogs(filtered);
  };

  const handlePrint = async () => {
    try {
      const response = await adminAPI.downloadAuditLogsPDF(filter.entityType, '');

      // Create a blob from the response and trigger download
      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;

      // Set filename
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
    return new Date(timestamp).toLocaleString();
  };

  const formatChanges = (changes) => {
    if (!changes || Object.keys(changes).length === 0) {
      return 'N/A';
    }
    return Object.entries(changes).map(([key, value]) => (
      <div key={key}>
        <strong>{key}:</strong> {value}
      </div>
    ));
  };

  const getActionBadgeClass = (action) => {
    switch (action) {
      case 'create':
        return 'badge-success';
      case 'update':
        return 'badge-warning';
      case 'delete':
        return 'badge-danger';
      default:
        return 'badge-info';
    }
  };

  return (
    <div className="manager-container">
      <div className="header no-print">
        <h2>Audit Trail</h2>
        <button onClick={handlePrint} className="btn-primary">
          Download PDF Report
        </button>
      </div>

      <div className="filter-section no-print">
        <div className="form-group-inline">
          <label>Entity Type:</label>
          <select
            value={filter.entityType}
            onChange={(e) => setFilter({ ...filter, entityType: e.target.value })}
          >
            <option value="">All</option>
            <option value="score">Score</option>
            <option value="criteria">Criteria</option>
            <option value="contestant">Contestant</option>
            <option value="judge">Judge</option>
            <option value="round">Round</option>
          </select>
        </div>

        <div className="form-group-inline">
          <label>Action:</label>
          <select
            value={filter.action}
            onChange={(e) => setFilter({ ...filter, action: e.target.value })}
          >
            <option value="">All</option>
            <option value="create">Create</option>
            <option value="update">Update</option>
            <option value="delete">Delete</option>
          </select>
        </div>

        <div className="form-group-inline">
          <label>User Type:</label>
          <select
            value={filter.userType}
            onChange={(e) => setFilter({ ...filter, userType: e.target.value })}
          >
            <option value="">All</option>
            <option value="admin">Admin</option>
            <option value="judge">Judge</option>
          </select>
        </div>

        <div className="form-group-inline">
          <label>Search:</label>
          <input
            type="text"
            value={filter.searchTerm}
            onChange={(e) => setFilter({ ...filter, searchTerm: e.target.value })}
            placeholder="Search..."
          />
        </div>

        <button
          onClick={() => setFilter({ entityType: '', action: '', userType: '', searchTerm: '' })}
          className="btn-secondary"
        >
          Clear Filters
        </button>
      </div>

      <div className="audit-summary no-print">
        <p>Showing {filteredLogs.length} of {auditLogs.length} records</p>
      </div>

      <div className="print-header">
        <h1>Audit Trail Report</h1>
        <p>Generated: {new Date().toLocaleString()}</p>
        <p>Total Records: {filteredLogs.length}</p>
      </div>

      <table className="data-table audit-table">
        <thead>
          <tr>
            <th>Timestamp</th>
            <th>Entity Type</th>
            <th>Action</th>
            <th>User Type</th>
            <th>User Name</th>
            <th>Entity ID</th>
            <th>Changes</th>
          </tr>
        </thead>
        <tbody>
          {filteredLogs.length === 0 ? (
            <tr>
              <td colSpan="7" className="no-data">No audit logs found</td>
            </tr>
          ) : (
            filteredLogs.map((log) => (
              <tr key={log.id}>
                <td>{formatTimestamp(log.timestamp)}</td>
                <td>
                  <span className="badge badge-info">{log.entity_type}</span>
                </td>
                <td>
                  <span className={`badge ${getActionBadgeClass(log.action)}`}>
                    {log.action}
                  </span>
                </td>
                <td>{log.user_type || 'N/A'}</td>
                <td>{log.user_name || 'N/A'}</td>
                <td style={{ fontSize: '0.85em', fontFamily: 'monospace' }}>
                  {log.entity_id}
                </td>
                <td style={{ fontSize: '0.9em' }}>
                  {formatChanges(log.changes)}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export default AuditTrail;
