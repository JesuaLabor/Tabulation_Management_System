import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function JudgeManager({ showConfirm }) {
  const [judges, setJudges] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteConfirmationId, setDeleteConfirmationId] = useState(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    role: 'Judge',
    status: 'Pending',
    round_ids: [],
    access_key: ''
  });

  useEffect(() => {
    fetchJudges();
    fetchRounds();
  }, []);

  const fetchJudges = async () => {
    try {
      const response = await adminAPI.getJudges();
      setJudges(response.data || []);
    } catch (error) {
      console.error('Error fetching judges:', error);
    }
  };

  const fetchRounds = async () => {
    try {
      const response = await adminAPI.getRounds();
      setRounds(response.data || []);
    } catch (error) {
      console.error('Error fetching rounds:', error);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      if (editingId) {
        await adminAPI.updateJudge(editingId, formData);
      } else {
        await adminAPI.createJudge(formData);
      }
      resetForm();
      fetchJudges();
    } catch (error) {
      alert('Error saving judge: ' + error.message);
    }
  };

  const handleEdit = (judge) => {
    setFormData({
      name: judge.name,
      email: judge.email,
      role: judge.role || 'Judge',
      status: judge.status || 'Pending',
      round_ids: judge.round_ids || [],
      access_key: judge.access_key || ''
    });
    setEditingId(judge.id);
    setShowForm(true);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmationId) return;
    try {
      await adminAPI.deleteJudge(deleteConfirmationId);
      setDeleteConfirmationId(null);
      fetchJudges();
    } catch (error) {
      alert('Error deleting judge: ' + error.message);
    }
  };

  const handleRegenerateKey = async (id) => {
    const regenAction = async () => {
      try {
        const response = await adminAPI.regenerateAccessKey(id);
        alert(`New Access Key: ${response.data.access_key}`);
        fetchJudges();
      } catch (error) {
        alert('Error regenerating key: ' + error.message);
      }
    };
    if (showConfirm) {
      showConfirm(
        'Regenerate Access Key',
        'Are you sure you want to regenerate the access key?',
        regenAction
      );
    } else if (window.confirm('Are you sure you want to regenerate the access key?')) {
      regenAction();
    }
  };

  const resetForm = () => {
    setFormData({ name: '', email: '', role: 'Judge', status: 'Pending', round_ids: [], access_key: '' });
    setEditingId(null);
    setShowForm(false);
  };

  const toggleRoundSelection = (roundId) => {
    setFormData(prev => {
      const currentRounds = prev.round_ids || [];
      if (currentRounds.includes(roundId)) {
        return { ...prev, round_ids: currentRounds.filter(id => id !== roundId) };
      } else {
        return { ...prev, round_ids: [...currentRounds, roundId] };
      }
    });
  };

  const getRoundNames = (roundIds) => {
    if (!roundIds || roundIds.length === 0) return [];
    return roundIds.map(id => {
      const round = rounds.find(r => r.id === id);
      return round ? round.name : 'Unknown';
    }).filter(Boolean);
  };

  const copyToClipboard = async (text) => {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      alert('Copied to clipboard!');
    } else {
      prompt('Copy manually:', text);
    }
  };

  const activeCount = judges.filter(j => j.status === 'Active').length;
  const acceptedCount = judges.filter(j => j.status === 'Accepted').length;
  const pendingCount = judges.filter(j => j.status === 'Pending').length;

  return (
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row">
        <div>
          <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>Judges</h2>
          <div className="judge-stats" style={{ marginTop: '5px' }}>
            <div className="subtitle" style={{ fontSize: '0.85rem', display: 'flex', gap: '15px' }}>
              <span className="stat-item active">● <strong>{activeCount}</strong> Active</span>
              <span className="stat-item accepted">✓ <strong>{acceptedCount}</strong> Accepted</span>
              <span className="stat-item pending">⧖ <strong>{pendingCount}</strong> Pending</span>
            </div>
          </div>
        </div>

        <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
          <span style={{ fontSize: '1.2rem' }}>+</span>
          Invite Judge
        </button>
      </div>

      {/* Grid of Judges */}
      <div className="contestants-grid">
        {/* Add New Card */}
        <div className="contestant-card-modern add-contestant-card" onClick={() => { resetForm(); setShowForm(true); }}>
          <div className="plus-icon-circle">+</div>
          <span>Invite New Judge</span>
        </div>

        {judges.map((judge) => (
          <div key={judge.id} className="judge-card-premium">
            <span className={`status-pill ${judge.status?.toLowerCase() || 'pending'}`}>
              {judge.status === 'Active' && '● ACTIVE'}
              {judge.status === 'Accepted' && '✓ ACCEPTED'}
              {judge.status === 'Pending' && '⧖ PENDING'}
              {judge.status === 'Declined' && '⨯ DECLINED'}
              {!['Active', 'Accepted', 'Pending', 'Declined'].includes(judge.status) && '⧖ PENDING'}
            </span>

            <div className="judge-profile-header">
              <div className="avatar-wrapper-premium">
                <div className="avatar-main" style={{ backgroundColor: `hsl(${judge.name.length * 45}, 65%, 45%)` }}>
                  {judge.name.charAt(0)}
                </div>
              </div>
              <h3>{judge.name}</h3>
              <span className="role-badge">{judge.role || 'JUDGE'}</span>
            </div>

            <div className="judge-info-section">
              <div className="info-item">
                <label>Access Key</label>
                <div
                  className="access-key-pill"
                  onClick={() => copyToClipboard(judge.access_key)}
                  title="Click to Copy"
                  style={{ width: '100%', boxSizing: 'border-box', textAlign: 'center', marginTop: '5px' }}
                >
                  🔑 {judge.access_key}
                </div>
              </div>
              <div className="info-item" style={{ marginTop: '15px' }}>
                <label>Assigned Rounds</label>
                <div className="round-tags" style={{ marginTop: '8px' }}>
                  {(judge.round_ids && judge.round_ids.length > 0) ? (
                    getRoundNames(judge.round_ids).map((name, idx) => (
                      <span key={idx} className="round-tag">{name}</span>
                    ))
                  ) : (
                    <span className="no-rounds">No rounds assigned</span>
                  )}
                </div>
              </div>
            </div>

            <div className="judge-actions-footer">
              <button onClick={() => handleRegenerateKey(judge.id)} className="btn-premium-action secondary" title="Regenerate Key">
                🔄 Key
              </button>
              <button onClick={() => handleEdit(judge)} className="btn-premium-action secondary" title="Edit">
                ✏️ Edit
              </button>
              <button onClick={() => setDeleteConfirmationId(judge.id)} className="btn-premium-action secondary" style={{ color: '#ef4444' }} title="Delete">
                🗑️
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* Premium Invite/Edit Modal */}
      {showForm && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '800px' }}>
            <button className="modal-close-btn" onClick={resetForm}>✕</button>

            <div className="modal-image-sidebar" style={{ width: '280px', background: 'linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)' }}>
              <div className="avatar-main" style={{ width: '120px', height: '120px', fontSize: '3.5rem', marginBottom: '20px', backgroundColor: formData.name ? `hsl(${formData.name.length * 45}, 65%, 45%)` : '#e2e8f0' }}>
                {formData.name.charAt(0) || '👤'}
              </div>
              <div style={{ textAlign: 'center' }}>
                <h3 style={{ margin: '0', fontSize: '1.4rem' }}>{formData.name || 'New Judge'}</h3>
                <p style={{ color: '#94a3b8', fontSize: '0.85rem' }}>{formData.role || 'Official'}</p>
              </div>

              <div style={{ marginTop: '40px', width: '100%' }}>
                <div className="info-item">
                  <label style={{ color: 'var(--text-secondary)' }}>Status Info</label>
                  <div style={{ padding: '12px', background: '#f1f5f9', borderRadius: '12px', marginTop: '8px' }}>
                    <span style={{ fontSize: '0.85rem', color: 'var(--text-primary)', fontWeight: 600 }}>
                      {formData.status}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-fields-content">
              <div className="modal-header-text">
                <h2>{editingId ? 'Edit Judge Profile' : 'Invite New Judge'}</h2>
                <p>Configure credentials and round permissions.</p>
              </div>

              <form onSubmit={handleSubmit} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>👤</span> IDENTITY & ROLE
                </div>

                <div className="grid-2-col">
                  <div className="premium-field">
                    <label className="label">Full Name</label>
                    <input
                      type="text"
                      className="premium-input"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      required
                      placeholder="e.g. Dr. Eleanor Rigby"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Title / Role</label>
                    <input
                      type="text"
                      className="premium-input"
                      value={formData.role}
                      onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                      placeholder="e.g. Chief Adjudicator"
                    />
                  </div>
                </div>

                <div className="grid-2-col" style={{ marginTop: '15px' }}>
                  <div className="premium-field">
                    <label className="label">Email Address</label>
                    <input
                      type="email"
                      className="premium-input"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      required
                      placeholder="judge@example.com"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Current Status</label>
                    <select
                      className="premium-input"
                      value={formData.status}
                      onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                    >
                      <option value="Pending">Pending</option>
                      <option value="Accepted">Accepted</option>
                      <option value="Active">Active</option>
                      <option value="Declined">Declined</option>
                    </select>
                  </div>
                </div>

                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>⚖️</span> ROUND PERMISSIONS
                </div>

                <div className="multi-round-selector">
                  {rounds.length === 0 ? (
                    <p style={{ color: '#94a3b8', fontSize: '0.85rem', fontStyle: 'italic' }}>No rounds available to assign.</p>
                  ) : (
                    rounds.map(round => (
                      <div
                        key={round.id}
                        className={`round-chip ${formData.round_ids.includes(round.id) ? 'selected' : ''}`}
                        onClick={() => toggleRoundSelection(round.id)}
                      >
                        {round.name}
                      </div>
                    ))
                  )}
                </div>

                <div className="premium-modal-footer">
                  <div></div>
                  <div className="footer-actions-right">
                    <button type="button" onClick={resetForm} className="btn-premium-cancel">Cancel</button>
                    <button type="submit" className="btn-premium-save">
                      {editingId ? '💾 Save Changes' : '✉️ Send Invite'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmationId && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '400px', flexDirection: 'column', padding: '30px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '15px' }}>⚠️</div>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.4rem', color: 'var(--text-primary)' }}>Remove Judge</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '25px', fontSize: '0.95rem', lineHeight: '1.5' }}>
              Are you sure you want to remove this judge? <br />
              <span style={{ color: '#ef4444', fontWeight: 600 }}>Their scores and access will be revoked.</span>
            </p>
            <div style={{ display: 'flex', gap: '15px', justifyContent: 'center' }}>
              <button onClick={() => setDeleteConfirmationId(null)} className="btn-premium-cancel" style={{ flex: 1 }}>Cancel</button>
              <button
                onClick={confirmDelete}
                className="btn-premium-save"
                style={{ background: '#ef4444', flex: 1, boxShadow: '0 4px 12px rgba(239, 68, 68, 0.2)' }}
              >
                Remove
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default JudgeManager;
