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

  useEffect(() => {
    if (rounds.length > 0 && !selectedRoundId) {
      const firstRoundId = rounds[0].id;
      setSelectedRoundId(firstRoundId);
      setFormData(prev => ({ ...prev, round_id: firstRoundId }));
    }
  }, [rounds, selectedRoundId]);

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

    const payload = {
      name: formData.name,
      description: formData.description,
      max_score: parseFloat(formData.max_score),
      weight: parseFloat(formData.weight),
      round_id: selectedRoundId
    };

    if (!payload.round_id) {
      setError("Please select a Round first.");
      return;
    }

    try {
      if (editingId) {
        await adminAPI.updateCriteria(editingId, payload);
      } else {
        await adminAPI.createCriteria(payload);
      }
      resetForm();
      fetchCriteria();
    } catch (error) {
      const errorMessage = error.response?.data?.error || error.message || "Unknown error";
      setError('Failed to save: ' + errorMessage);
    }
  };

  const handleEdit = (criterion) => {
    setFormData({
      name: criterion.name,
      description: criterion.description || '',
      max_score: criterion.max_score,
      weight: criterion.weight,
      round_id: criterion.round_id || ''
    });
    setEditingId(criterion.id);
    setShowForm(true);
  };

  const handleDelete = (id, e) => {
    if (e) e.stopPropagation();
    setDeleteConfirmationId(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmationId) return;
    try {
      await adminAPI.deleteCriteria(deleteConfirmationId);
      setDeleteConfirmationId(null);
      fetchCriteria();
    } catch (error) {
      alert('Error deleting criterion: ' + error.message);
    }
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

  const getConicGradient = () => {
    let gradientString = 'conic-gradient(';
    let currentDeg = 0;

    if (currentRoundCriteria.length === 0) {
      return 'conic-gradient(rgba(255, 255, 255, 0.05) 0% 100%)';
    }

    currentRoundCriteria.forEach((item, index) => {
      const startDeg = currentDeg;
      const deg = (item.weight / 100) * 360;
      currentDeg += deg;
      const colors = ['#8b5cf6', '#06b6d4', '#ec4899', '#f59e0b', '#10b981'];
      const color = colors[index % colors.length];
      gradientString += `${color} ${startDeg}deg ${currentDeg}deg, `;
    });

    if (currentDeg < 360) {
      gradientString += `rgba(255, 255, 255, 0.05) ${currentDeg}deg 360deg)`;
    } else {
      gradientString = gradientString.slice(0, -2) + ')';
    }

    return gradientString;
  };

  return (
    <div className="criteria-manager-layout">
      {/* Left Column: List */}
      <div className="criteria-list-section">
        <div className="controls-row">
          <div className="round-selector" style={{ flex: 1 }}>
            <label className="label">Configure Criteria For Stage:</label>
            <select
              className="premium-input"
              value={selectedRoundId}
              onChange={(e) => setSelectedRoundId(e.target.value)}
              style={{ maxWidth: '400px' }}
            >
              {rounds.map(r => <option key={r.id} value={r.id}>{r.name} (Stage {r.order})</option>)}
            </select>
          </div>
          <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
            <span>+</span> New Criterion
          </button>
        </div>

        <div className="criteria-cards-container" style={{ marginTop: '20px' }}>
          <div className="criteria-list-header">
            <span>Criteria Definition</span>
            <span>Max Pts</span>
            <span>Weight</span>
            <span style={{ textAlign: 'right' }}>Actions</span>
          </div>

          {currentRoundCriteria.length === 0 ? (
            <div className="no-data-msg" style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '60px' }}>
              <div style={{ fontSize: '3rem', marginBottom: '15px' }}>📝</div>
              <h3>No Criteria Defined</h3>
              <p>Add scoring parameters for this competition stage.</p>
            </div>
          ) : (
            currentRoundCriteria.map((c) => (
              <div key={c.id} className="criteria-item-row">
                <div className="criterion-main">
                  <div className="criterion-icon-box">📊</div>
                  <div className="criterion-text">
                    <h4>{c.name}</h4>
                    <p>{c.description || 'No detailed rules provided'}</p>
                  </div>
                </div>
                <div className="criterion-pts">{c.max_score}</div>
                <div className="criterion-weight">{c.weight}%</div>
                <div className="criterion-actions">
                  <button onClick={() => handleEdit(c)} className="btn-icon">✏️</button>
                  <button onClick={(e) => handleDelete(c.id, e)} className="btn-icon delete">🗑️</button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Right Column: Visualization */}
      <div className="criteria-weight-card-premium">
        <div className="card-header-row">
          <h3 style={{ fontSize: '1.2rem', fontWeight: 800 }}>Weight Balance</h3>
          <span style={{ color: '#64748b' }}>ℹ️</span>
        </div>

        <div className="chart-wrapper" style={{ margin: '40px 0' }}>
          <div className="radial-chart" style={{
            background: getConicGradient(),
            width: '220px',
            height: '220px',
            transition: 'all 0.5s ease'
          }}>
            <div className="chart-inner" style={{ width: '160px', height: '160px', background: '#1e293b' }}>
              <div className="chart-content">
                <span className="chart-percentage" style={{ fontSize: '2.5rem' }}>{currentTotalWeight.toFixed(0)}%</span>
                <span className="chart-label">ALLOCATED</span>
              </div>
            </div>
          </div>
        </div>

        <div className={`status-message ${isBalanced ? 'success' : 'warning'}`} style={{ width: '100%', borderRadius: '16px' }}>
          {isBalanced ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', justifyContent: 'center' }}>
              <span style={{ fontSize: '1.2rem' }}>✨</span>
              <span>Perfect Weighting</span>
            </div>
          ) : (
            <div>
              <div style={{ fontWeight: 800 }}>Incomplete Weighting</div>
              <div style={{ fontSize: '0.75rem', marginTop: '4px' }}>Target: 100% (Delta: {(100 - currentTotalWeight).toFixed(1)}%)</div>
            </div>
          )}
        </div>

        <div style={{ marginTop: '30px', width: '100%' }}>
          <h4 style={{ color: '#94a3b8', fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: '15px' }}>Breakdown</h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {currentRoundCriteria.map((c, i) => (
              <div key={c.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 15px', background: 'rgba(0,0,0,0.2)', borderRadius: '10px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <div style={{ width: '8px', height: '8px', borderRadius: '2px', background: ['#8b5cf6', '#06b6d4', '#ec4899', '#f59e0b', '#10b981'][i % 5] }}></div>
                  <span style={{ fontSize: '0.85rem', color: '#cbd5e1', fontWeight: 600 }}>{c.name}</span>
                </div>
                <span style={{ fontSize: '0.85rem', color: 'white', fontWeight: 800 }}>{c.weight}%</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Premium Modal */}
      {showForm && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '800px' }}>
            <button className="modal-close-btn" onClick={resetForm}>✕</button>

            <div className="modal-image-sidebar" style={{ width: '280px', background: 'linear-gradient(180deg, #ffffff 0%, #f1f5f9 100%)' }}>
              <div style={{ padding: '20px', textAlign: 'center', width: '100%' }}>
                <div style={{ width: '100px', height: '100px', borderRadius: '30px', background: 'rgba(139, 92, 246, 0.1)', color: 'var(--accent-purple)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem', margin: '0 auto 20px', border: '2px solid rgba(139, 92, 246, 0.2)' }}>
                  📝
                </div>
                <h3 style={{ fontSize: '1.5rem', margin: '0' }}>{formData.name || 'New Criterion'}</h3>
                <p style={{ color: '#64748b', fontSize: '0.9rem' }}>Scoring Parameter</p>
              </div>

              <div style={{ marginTop: '30px', width: '100%', padding: '0 10px' }}>
                <div className="info-item">
                  <label>Impact on Score</label>
                  <div style={{ background: 'white', borderRadius: '16px', padding: '15px', border: '1px solid #e2e8f0', marginTop: '8px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
                      <span style={{ color: '#64748b', fontSize: '0.75rem', fontWeight: 700 }}>Weight</span>
                      <span style={{ color: 'var(--accent-purple)', fontWeight: 800 }}>{formData.weight}%</span>
                    </div>
                    <div style={{ height: '6px', background: '#f1f5f9', borderRadius: '3px', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${formData.weight}%`, background: 'var(--accent-purple)' }}></div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-fields-content">
              <div className="modal-header-text">
                <h2>{editingId ? 'Edit Scoring Rules' : 'Initialize New Criterion'}</h2>
                <p>Define how judges will evaluate contestants for this stage.</p>
              </div>

              <form onSubmit={handleSubmit} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>📋</span> BASIC DETAILS
                </div>

                <div className="premium-field">
                  <label className="label">Criterion Name</label>
                  <input
                    type="text"
                    className="premium-input"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Stage Presence & Carriage"
                    required
                  />
                </div>

                <div className="grid-2-col" style={{ marginTop: '15px' }}>
                  <div className="premium-field">
                    <label className="label">Max Points</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.max_score}
                      onChange={e => setFormData({ ...formData, max_score: parseFloat(e.target.value) })}
                      required
                      min="1"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Weight Percentage (%)</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.weight}
                      onChange={e => setFormData({ ...formData, weight: parseFloat(e.target.value) })}
                      required
                      min="0"
                      max="100"
                    />
                  </div>
                </div>

                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>📝</span> JUDGING INSTRUCTIONS
                </div>

                <div className="premium-field">
                  <label className="label">Detailed Description</label>
                  <textarea
                    className="premium-input textarea-premium"
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Provide instructions for judges on how to score this criterion..."
                    rows="4"
                  />
                </div>

                <div className="premium-modal-footer">
                  <div />
                  <div className="footer-actions-right">
                    <button type="button" onClick={resetForm} className="btn-premium-cancel">Cancel</button>
                    <button type="submit" className="btn-premium-save">
                      {editingId ? '💾 Update Criterion' : '➕ Create Criterion'}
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
            <h3 style={{ margin: '0 0 10px', fontSize: '1.4rem', color: '#1e293b' }}>Confirm Removal</h3>
            <p style={{ color: '#64748b', marginBottom: '25px', fontSize: '0.95rem', lineHeight: '1.5' }}>
              Are you sure you want to delete this criterion? <br />
              <span style={{ color: '#ef4444', fontWeight: 600 }}>This will also remove any scores already submitted for this criterion.</span>
            </p>
            <div style={{ display: 'flex', gap: '15px', justifyContent: 'center' }}>
              <button onClick={() => setDeleteConfirmationId(null)} className="btn-premium-cancel" style={{ flex: 1 }}>Cancel</button>
              <button
                onClick={confirmDelete}
                className="btn-premium-save"
                style={{ background: '#ef4444', flex: 1, boxShadow: '0 4px 12px rgba(239, 68, 68, 0.2)' }}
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
