import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function CriteriaManager() {
  const [criteria, setCriteria] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [error, setError] = useState('');
  const [deleteConfirmationId, setDeleteConfirmationId] = useState(null);
  const [selectedRoundId, setSelectedRoundId] = useState('');

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    max_score: 100,
    weight: 0,
    round_id: ''
  });

  useEffect(() => {
    fetchCriteria();
    fetchRounds();
  }, []);

  // Update selected round when rounds are loaded
  useEffect(() => {
    if (rounds.length > 0 && !selectedRoundId) {
      const firstRoundId = rounds[0].id;
      setSelectedRoundId(firstRoundId);
      setFormData(prev => ({ ...prev, round_id: firstRoundId }));
    }
  }, [rounds, selectedRoundId]);

  // When selectedRoundId changes, update the form data too so new entries go to this round
  useEffect(() => {
    if (selectedRoundId) {
      setFormData(prev => ({ ...prev, round_id: selectedRoundId }));
    }
  }, [selectedRoundId]);

  const fetchCriteria = async () => {
    try {
      const response = await adminAPI.getCriteria();
      setCriteria(response.data || []);
    } catch (error) {
      console.error("Error fetching criteria:", error);
      // specific error handling if needed
    }
  };

  const fetchRounds = async () => {
    try {
      const response = await adminAPI.getRounds();
      setRounds(response.data || []);
    } catch (error) {
      console.error("Error fetching rounds:", error);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    // Payload validation and preparation
    const payload = {
      name: formData.name,
      description: formData.description,
      max_score: parseFloat(formData.max_score),
      weight: parseFloat(formData.weight),
      round_id: selectedRoundId // Enforce the selected round ID
    };

    if (!payload.round_id) {
      setError("Please create and select a Round first.");
      return;
    }

    if (isNaN(payload.max_score) || isNaN(payload.weight)) {
      setError("Max Score and Weight must be valid numbers.");
      return;
    }

    try {
      if (editingId) {
        await adminAPI.updateCriteria(editingId, payload);
        alert('Criteria updated successfully');
      } else {
        await adminAPI.createCriteria(payload);
        alert('Criteria created successfully');
      }
      resetForm();
      fetchCriteria();
    } catch (error) {
      console.error("Save Error:", error);
      const errorMessage = error.response?.data?.error || error.message || "Unknown error";
      setError('Failed to save: ' + errorMessage);
    }
  };

  const handleEdit = (criterion) => {
    setFormData({
      name: criterion.name,
      description: criterion.description,
      max_score: criterion.max_score,
      weight: criterion.weight,
      round_id: criterion.round_id || ''
    });
    setEditingId(criterion.id);
    setShowForm(true);
  };

  const handleDelete = (id, e) => {
    if (e) {
      e.stopPropagation();
      // e.preventDefault(); // Removed based on debugging
    }
    setDeleteConfirmationId(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmationId) return;

    try {
      await adminAPI.deleteCriteria(deleteConfirmationId);
      // alert('Criterion deleted successfully'); // Optional, removed for smoother UX
      setDeleteConfirmationId(null);
      fetchCriteria();
    } catch (error) {
      console.error("Delete Error:", error);
      alert('Error deleting criterion: ' + error.message);
    }
  };

  const cancelDelete = () => {
    setDeleteConfirmationId(null);
  };

  const resetForm = () => {
    setFormData({ name: '', description: '', max_score: 100, weight: 0, round_id: selectedRoundId });
    setEditingId(null);
    setShowForm(false);
    setError('');
  };

  const currentRoundCriteria = criteria.filter(c => c.round_id === selectedRoundId);
  const currentTotalWeight = currentRoundCriteria.reduce((sum, c) => sum + c.weight, 0);
  const isBalanced = Math.abs(currentTotalWeight - 100) < 0.1;

  // Chart Logic
  const getConicGradient = () => {
    let gradientString = 'conic-gradient(';
    let currentDeg = 0;

    if (currentRoundCriteria.length === 0) {
      return 'conic-gradient(#334155 0% 100%)';
    }

    currentRoundCriteria.forEach((item, index) => {
      const startDeg = currentDeg;
      const deg = (item.weight / 100) * 360;
      currentDeg += deg;

      const colors = ['#06b6d4', '#8b5cf6', '#ec4899', '#f59e0b', '#10b981'];
      const color = colors[index % colors.length];

      gradientString += `${color} ${startDeg}deg ${currentDeg}deg, `;
    });

    if (currentDeg < 360) {
      gradientString += `#334155 ${currentDeg}deg 360deg)`;
    } else {
      gradientString = gradientString.slice(0, -2) + ')';
    }

    return gradientString;
  };

  return (
    <div className="criteria-manager-layout">
      {/* Left Column: Criteria List */}
      <div className="criteria-list-section">
        <div className="section-header">
          <div className="round-selector">
            <label>Configure Round:</label>
            <select
              value={selectedRoundId}
              onChange={(e) => setSelectedRoundId(e.target.value)}
              className="round-select-input"
            >
              {rounds.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
        </div>

        <div className="criteria-cards-container">
          <div className="criteria-list-header">
            <span>Criterion Name</span>
            <span>Max Points</span>
            <span>Weight</span>
            <span>Actions</span>
          </div>

          {currentRoundCriteria.length === 0 ? (
            <div className="no-data-msg">No criteria defined for this round.</div>
          ) : (
            currentRoundCriteria.map((c, idx) => (
              <div key={c.id} className="params-row">
                <div className="param-info">
                  <div className="param-icon">📄</div>
                  <div className="param-text">
                    <h4>{c.name}</h4>
                    <p>{c.description || 'No description'}</p>
                  </div>
                </div>
                <div className="param-value">{c.max_score} pts</div>
                <div className="param-weight">{c.weight}%</div>
                <div className="param-actions">
                  <button onClick={() => handleEdit(c)} className="btn-icon">✏️</button>
                  <button
                    onClick={(e) => handleDelete(c.id, e)}
                    className="btn-icon delete"
                    title="Delete Criterion"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))
          )}

          <button
            className="add-new-btn-dashed"
            onClick={() => {
              setFormData({
                name: '',
                description: '',
                max_score: 100,
                weight: 0,
                round_id: selectedRoundId
              });
              setEditingId(null);
              setShowForm(true);
            }}
          >
            + Add New Criterion
          </button>
        </div>
      </div>

      {/* Right Column: Weight Distribution Chart */}
      <div className="weight-distribution-card">
        <div className="card-header-row">
          <h3>Weight Distribution</h3>
          <span className="info-icon">ℹ️</span>
        </div>

        <div className="chart-wrapper">
          <div className="radial-chart" style={{ background: getConicGradient() }}>
            <div className="chart-inner">
              <div className="chart-content">
                <span className="chart-percentage">{currentTotalWeight.toFixed(0)}%</span>
                <span className="chart-label">ALLOCATED</span>
              </div>
            </div>
          </div>
        </div>

        <div className={`status-message ${isBalanced ? 'success' : 'warning'}`}>
          {isBalanced ? (
            <>✓ Perfect! Total weight equals 100%.</>
          ) : (
            <>⚠ Total weight must equal 100% (Current: {currentTotalWeight}%)</>
          )}
        </div>

        <button className="save-config-btn" onClick={() => fetchCriteria()}>
          Refresh Configuration →
        </button>
      </div>

      {/* Add/Edit Modal (Simplified Overlay) */}
      {showForm && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel">
            <h3>{editingId ? 'Edit Criterion' : 'Add Criterion'}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-group">
                <label>Name</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={e => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Description (Optional)</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                />
              </div>
              <div className="form-row">
                <div className="form-group half">
                  <label>Max Score</label>
                  <input
                    type="number"
                    value={formData.max_score}
                    onChange={e => setFormData({ ...formData, max_score: parseFloat(e.target.value) })}
                    required
                    min="1"
                    step="0.1"
                  />
                </div>
                <div className="form-group half">
                  <label>Weight (%)</label>
                  <input
                    type="number"
                    value={formData.weight}
                    onChange={e => setFormData({ ...formData, weight: parseFloat(e.target.value) })}
                    required
                    min="0"
                    max="100"
                    step="0.1"
                  />
                </div>
              </div>

              <div className="modal-actions">
                <button type="button" onClick={resetForm} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Criterion</button>
              </div>
            </form>
            {error && <div className="error-message" style={{ color: '#ef4444', marginTop: '10px' }}>{error}</div>}
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmationId && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '400px', textAlign: 'center' }}>
            <h3 style={{ color: '#ef4444' }}>Confirm Deletion</h3>
            <p style={{ color: '#cbd5e1', marginBottom: '25px' }}>
              Are you sure you want to delete this criterion? This action cannot be undone.
            </p>
            <div className="modal-actions" style={{ justifyContent: 'center' }}>
              <button onClick={cancelDelete} className="btn-secondary">Cancel</button>
              <button
                onClick={confirmDelete}
                className="btn-primary"
                style={{ background: '#ef4444', borderColor: '#ef4444' }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default CriteriaManager;
