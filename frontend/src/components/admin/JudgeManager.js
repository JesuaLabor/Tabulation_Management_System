import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function JudgeManager() {
  const [judges, setJudges] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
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
        alert('Judge updated successfully');
      } else {
        await adminAPI.createJudge(formData);
        alert('Judge created successfully');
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
      round_ids: judge.round_ids || [], // Ensure array
      access_key: ''
    });
    setEditingId(judge.id);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this judge?')) {
      try {
        await adminAPI.deleteJudge(id);
        fetchJudges();
      } catch (error) {
        alert('Error deleting judge: ' + error.message);
      }
    }
  };

  const handleRegenerateKey = async (id) => {
    if (window.confirm('Are you sure you want to regenerate the access key?')) {
      try {
        const response = await adminAPI.regenerateAccessKey(id);
        alert(`New Access Key: ${response.data.access_key}`);
        fetchJudges();
      } catch (error) {
        alert('Error regenerating key: ' + error.message);
      }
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
  const declinedCount = judges.filter(j => j.status === 'Declined').length;

  return (
    <div className="manager-container">
      <div className="header">
        <div>
          <h2>Judges</h2>
          <div className="judge-stats">
            <div className="avatars-preview">
              {judges.slice(0, 3).map((j, i) => (
                <div key={j.id} className="avatar-mini" style={{ backgroundColor: `hsl(${200 + i * 40}, 70%, 50%)` }}>
                  {j.name.charAt(0)}
                </div>
              ))}
              {judges.length > 3 && <div className="avatar-mini count">+{judges.length - 3}</div>}
            </div>
            <p className="subtitle">
              <span className="stat-item active"><strong>{activeCount}</strong> Active</span> •
              <span className="stat-item accepted"><strong>{acceptedCount}</strong> Accepted</span> •
              <span className="stat-item pending"><strong>{pendingCount}</strong> Pending</span> •
              <span className="stat-item declined"><strong>{declinedCount}</strong> Declined</span>
            </p>
          </div>
        </div>
        <button onClick={() => { resetForm(); setShowForm(!showForm); }} className="btn-primary">
          {showForm ? 'Cancel' : 'Invite Judge'}
        </button>
      </div>

      <div className="judge-grid">
        {judges.length === 0 ? (
          <div className="no-data-msg">No judges found. Invite one to get started!</div>
        ) : (
          judges.map((judge) => (
            <div key={judge.id} className="judge-card">
              <div className="judge-card-header">
                <span className={`status-pill ${judge.status?.toLowerCase() || 'pending'}`}>
                  {judge.status === 'Active' && '● ACTIVE'}
                  {judge.status === 'Accepted' && '✓ ACCEPTED'}
                  {judge.status === 'Pending' && '⧖ PENDING'}
                  {judge.status === 'Declined' && '⨯ DECLINED'}
                  {!['Active', 'Accepted', 'Pending', 'Declined'].includes(judge.status) && '⧖ PENDING'}
                </span>
                <div className="card-actions">
                  <button onClick={() => handleEdit(judge)} className="btn-icon">✏️</button>
                  <button onClick={() => handleDelete(judge.id)} className="btn-icon delete">🗑️</button>
                </div>
              </div>

              <div className="judge-profile">
                <div className="avatar-large" style={{ backgroundColor: `hsl(${judge.name.length * 40}, 70%, 50%)` }}>
                  {judge.name.charAt(0)}
                </div>
                <h3>{judge.name}</h3>
                <span className="judge-role">{judge.role || 'Judge'}</span>
                <div className="access-key-pill" onClick={() => copyToClipboard(judge.access_key)} title="Click to Copy">
                  🔑 {judge.access_key}
                </div>
              </div>

              <div className="assigned-rounds">
                <label>ASSIGNED ROUNDS</label>
                <div className="round-tags">
                  {(judge.round_ids && judge.round_ids.length > 0) ? (
                    getRoundNames(judge.round_ids).map((name, idx) => (
                      <span key={idx} className="round-tag">{name}</span>
                    ))
                  ) : (
                    <span className="no-rounds">No rounds assigned</span>
                  )}
                </div>
              </div>

              <div className="card-footer">
                <button onClick={() => handleRegenerateKey(judge.id)} className="btn-text">
                  Regenerate Key
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {showForm && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ width: '600px' }}>
            <h3>{editingId ? 'Edit Judge' : 'Invite Judge'}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-row">
                <div className="form-group half">
                  <label>Full Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    required
                    placeholder="e.g. Dr. Eleanor Rigby"
                  />
                </div>
                <div className="form-group half">
                  <label>Role / Title</label>
                  <input
                    type="text"
                    value={formData.role}
                    onChange={(e) => setFormData({ ...formData, role: e.target.value })}
                    placeholder="e.g. Chief Adjudicator"
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group half">
                  <label>Email Address</label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                    required
                    placeholder="judge@example.com"
                  />
                </div>
                <div className="form-group half">
                  <label>Status</label>
                  <select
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

              <div className="form-group">
                <label>Assign Rounds</label>
                <div className="round-selection-grid">
                  {rounds.map(round => (
                    <div
                      key={round.id}
                      className={`round-select-item ${formData.round_ids.includes(round.id) ? 'selected' : ''}`}
                      onClick={() => toggleRoundSelection(round.id)}
                    >
                      {round.name}
                    </div>
                  ))}
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" onClick={resetForm} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">
                  {editingId ? 'Save Changes' : 'Send Invite'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default JudgeManager;
