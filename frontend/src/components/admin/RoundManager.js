import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function RoundManager() {
  const [rounds, setRounds] = useState([]);
  const [cuts, setCuts] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    order: 1,
    weight: 0,
    qualification: '',
    status: 'Upcoming',
    scheduled_date: '',
    contestant_count: 0,
    cut_id: ''
  });

  useEffect(() => {
    fetchRounds();
    fetchCuts();
  }, []);

  const fetchCuts = async () => {
    try {
      const response = await adminAPI.getCuts();
      setCuts(response.data || []);
    } catch (error) {
      console.error('Error fetching cuts:', error);
    }
  };

  const fetchRounds = async () => {
    try {
      const response = await adminAPI.getRounds();
      setRounds(response.data || []);
    } catch (error) {
      console.error('Error fetching rounds:', error);
      // alert('Error fetching rounds: ' + error.message);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...formData,
        order: parseInt(formData.order),
        weight: parseFloat(formData.weight),
        contestant_count: parseInt(formData.contestant_count),
        scheduled_date: formData.scheduled_date ? new Date(formData.scheduled_date).toISOString() : null,
        cut_id: formData.cut_id || null
      };

      if (editingId) {
        await adminAPI.updateRound(editingId, payload);
        alert('Round updated successfully');
      } else {
        await adminAPI.createRound(payload);
        alert('Round created successfully');
      }
      resetForm();
      fetchRounds();
    } catch (error) {
      const errorMessage = error.response?.data || error.message;
      setError('Failed to save round: ' + errorMessage);
    }
  };

  const handleEdit = (round) => {
    setFormData({
      name: round.name,
      description: round.description || '',
      order: round.order,
      weight: round.weight || 0,
      qualification: round.qualification || '',
      status: round.status || 'Upcoming',
      scheduled_date: round.scheduled_date ? round.scheduled_date.split('T')[0] : '', // Format for date input
      contestant_count: round.contestant_count || 0,
      cut_id: round.cut_id || ''
    });
    setEditingId(round.id);
    setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this round?')) {
      try {
        await adminAPI.deleteRound(id);
        fetchRounds();
      } catch (error) {
        alert('Error deleting round: ' + error.message);
      }
    }
  };

  const resetForm = () => {
    setFormData({
      name: '',
      description: '',
      order: rounds.length + 1,
      weight: 0,
      qualification: '',
      status: 'Upcoming',
      scheduled_date: '',
      contestant_count: 0,
      cut_id: ''
    });
    setEditingId(null);
    setShowForm(false);
    setError('');
  };

  return (
    <div className="manager-container">
      <div className="header">
        <div>
          <h2>Rounds</h2>
          <p className="subtitle">Configure the flow of your competition stages.</p>
        </div>
        <button onClick={() => { resetForm(); setShowForm(!showForm); }} className="btn-primary">
          {showForm ? 'Cancel' : '+ Add Round'}
        </button>
      </div>

      <div className="timeline-view">
        <div className="timeline-line"></div>
        {rounds.length === 0 ? (
          <div className="no-data-msg" style={{ marginLeft: '40px' }}>
            No rounds configured. Click "Add Round" to start.
          </div>
        ) : (
          rounds.map((round, index) => (
            <div key={round.id} className="timeline-item">
              <div className="timeline-marker"></div>
              <div className="timeline-content card-glass">
                <div className="round-header">
                  <div>
                    <h3>{round.name}</h3>
                    <div className="round-meta">
                      {round.scheduled_date && (
                        <span>📅 {new Date(round.scheduled_date).toLocaleDateString()}</span>
                      )}
                      <span>👥 {round.contestant_count || 0} Contestants</span>
                    </div>
                  </div>
                  <div className="round-status">
                    <span className={`status-badge ${round.status?.toLowerCase()}`}>
                      {round.status === 'Live' ? 'LIVE NOW' : round.status}
                    </span>
                  </div>
                </div>

                <div className="round-details">
                  <div className="qualification-box">
                    <span className="label">QUALIFICATION</span>
                    <div className="value">🏆 {round.qualification || 'All Advance'}</div>
                    {round.cut_id && cuts.find(c => c.id === round.cut_id) && (
                      <div className="linked-cut" style={{ marginTop: '8px', fontSize: '0.9em', color: '#4f46e5', display: 'flex', alignItems: 'center', gap: '5px' }}>
                        <span>✂️</span>
                        <strong>{cuts.find(c => c.id === round.cut_id).name}</strong>
                      </div>
                    )}
                  </div>

                  <div className="round-actions">
                    <button onClick={() => handleEdit(round)} className="btn-text">Configure →</button>
                  </div>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {showForm && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ width: '500px' }}>
            <h3>{editingId ? 'Edit Round' : 'New Round'}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label>Round Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  placeholder="e.g. Preliminary Round"
                  required
                />
              </div>

              <div className="form-row">
                <div className="form-group half">
                  <label>Order</label>
                  <input
                    type="number"
                    value={formData.order}
                    onChange={e => setFormData({ ...formData, order: e.target.value })}
                    required
                  />
                </div>
                <div className="form-group half">
                  <label>Status</label>
                  <select
                    value={formData.status}
                    onChange={e => setFormData({ ...formData, status: e.target.value })}
                    className="select-input"
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Live">Live</option>
                    <option value="Completed">Completed</option>
                  </select>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group half">
                  <label>Weight (%)</label>
                  <input
                    type="number"
                    value={formData.weight}
                    onChange={e => setFormData({ ...formData, weight: parseFloat(e.target.value) })}
                    min="0"
                    max="100"
                    step="0.01"
                    placeholder="e.g. 50"
                  />
                  <small className="help-text">Contribution to Cut score</small>
                </div>
              </div>

              <div className="form-row">
                <div className="form-group half">
                  <label>Start Date</label>
                  <input
                    type="date"
                    value={formData.scheduled_date}
                    onChange={e => setFormData({ ...formData, scheduled_date: e.target.value })}
                  />
                </div>
                <div className="form-group half">
                  <label>Est. Contestants</label>
                  <input
                    type="number"
                    value={formData.contestant_count}
                    onChange={e => setFormData({ ...formData, contestant_count: e.target.value })}
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Qualification Rule</label>
                <input
                  type="text"
                  value={formData.qualification}
                  onChange={e => setFormData({ ...formData, qualification: e.target.value })}
                  placeholder="e.g. Top 12 Advance"
                />
              </div>

              <div className="form-group">
                <label>Associated Cut (Optional)</label>
                <select
                  value={formData.cut_id}
                  onChange={e => setFormData({ ...formData, cut_id: e.target.value })}
                  className="select-input"
                >
                  <option value="">-- No Cut Association --</option>
                  {cuts.map(cut => (
                    <option key={cut.id} value={cut.id}>
                      {cut.name} ({cut.count} advance)
                    </option>
                  ))}
                </select>
                <small className="help-text">
                  Link this round to a Cut to enable cut-specific reporting.
                </small>
              </div>

              <div className="form-group">
                <label>Description</label>
                <textarea
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  rows="2"
                />
              </div>

              <div className="modal-actions">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => {
                      handleDelete(editingId);
                      setShowForm(false); // Close form immediately to prevent errors
                    }}
                    className="btn-danger"
                    style={{ marginRight: 'auto', backgroundColor: '#fee2e2', color: '#dc2626', border: '1px solid #fecaca' }}
                  >
                    Delete Round
                  </button>
                )}
                <button type="button" onClick={resetForm} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Round</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default RoundManager;
