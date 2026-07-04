import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function CutManager({ showConfirm }) {
  const [cuts, setCuts] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [deleteConfirmationId, setDeleteConfirmationId] = useState(null);
  const [error, setError] = useState('');
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    count: 1
  });

  useEffect(() => {
    fetchCuts();
    fetchRounds();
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
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      if (editingId) {
        await adminAPI.updateCut(editingId, formData);
      } else {
        await adminAPI.createCut(formData);
      }
      resetForm();
      fetchCuts();
    } catch (error) {
      const errorMessage = error.response?.data || error.message;
      setError('Failed to save cut: ' + errorMessage);
    }
  };

  const handleEdit = (cut) => {
    setFormData({
      name: cut.name,
      description: cut.description || '',
      count: cut.count
    });
    setEditingId(cut.id);
    setShowForm(true);
  };

  const handleRoundWeightUpdate = async (round, newWeight) => {
    const weightVal = parseFloat(newWeight);
    if (isNaN(weightVal) || round.weight === weightVal) return;

    try {
      await adminAPI.updateRound(round.id, { ...round, weight: weightVal });
      fetchRounds();
    } catch (error) {
      alert('Failed to update round weight: ' + error.message);
    }
  };

  const handleUnlinkRound = async (round) => {
    const unlinkAction = async () => {
      try {
        await adminAPI.updateRound(round.id, { ...round, cut_id: null });
        fetchRounds();
      } catch (error) {
        alert('Failed to unlink round: ' + error.message);
      }
    };

    if (showConfirm) {
      showConfirm(
        'Unlink Round',
        `Are you sure you want to remove round "${round.name}" from this cut?`,
        unlinkAction
      );
    } else if (window.confirm(`Are you sure you want to remove round "${round.name}" from this cut?`)) {
      unlinkAction();
    }
  };

  const confirmDelete = async () => {
    if (!deleteConfirmationId) return;
    try {
      await adminAPI.deleteCut(deleteConfirmationId);
      setDeleteConfirmationId(null);
      fetchCuts();
    } catch (error) {
      alert('Error deleting cut: ' + error.message);
    }
  };

  const resetForm = () => {
    setFormData({ name: '', description: '', count: 1 });
    setEditingId(null);
    setShowForm(false);
    setError('');
  };

  return (
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row">
        <div>
          <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>Cut Management</h2>
          <p style={{ color: '#94a3b8', fontSize: '0.9rem', margin: '5px 0 0' }}>Manage contestant elimination and stage advancement.</p>
        </div>

        <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
          <span style={{ fontSize: '1.2rem' }}>✂️</span>
          New Cut Rule
        </button>
      </div>

      {/* Grid of Cuts */}
      <div className="contestants-grid">
        {/* Add New Card */}
        <div className="contestant-card-modern add-contestant-card" onClick={() => { resetForm(); setShowForm(true); }}>
          <div className="plus-icon-circle">✂️</div>
          <span>Define New Cut</span>
        </div>

        {cuts.map((cut) => {
          const linkedRounds = rounds.filter(r => r.cut_id === cut.id);
          const totalWeight = linkedRounds.reduce((sum, r) => sum + (r.weight || 0), 0);
          const isWeightValid = Math.abs(totalWeight - 100) < 0.01;
          const weightStatusColor = isWeightValid ? '#10b981' : (totalWeight > 0 ? '#f59e0b' : '#64748b');

          return (
            <div key={cut.id} className="cut-card-premium">
              <div className="cut-header-row">
                <div className="cut-title-group">
                  <h3>{cut.name}</h3>
                  <div className="cut-subtitle">{cut.description || 'Rules for stage advancement'}</div>
                </div>
                <div className="advance-pill">{cut.count} Advance</div>
              </div>

              <div className="weight-summary-section">
                <div className="weight-label-row">
                  <span className="weight-title">Combined Weighting</span>
                  <span className="weight-percentage" style={{ color: weightStatusColor }}>
                    {totalWeight.toFixed(1)}%
                  </span>
                </div>

                <div className="weight-meter-track">
                  <div
                    className="weight-meter-fill"
                    style={{
                      width: `${Math.min(totalWeight, 100)}%`,
                      backgroundColor: weightStatusColor,
                      boxShadow: totalWeight > 0 ? `0 0 10px ${weightStatusColor}44` : 'none'
                    }}
                  />
                </div>

                <div className="rounds-stack">
                  {linkedRounds.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '10px', color: 'var(--text-secondary)', fontSize: '0.8rem', fontStyle: 'italic' }}>
                      No rounds linked yet
                    </div>
                  ) : (
                    linkedRounds.map(r => (
                      <div key={r.id} className="round-weight-row">
                        <div className="round-info-cell">
                          <button onClick={() => handleUnlinkRound(r)} className="unlink-btn-tiny" title="Unlink Round">✕</button>
                          <span className="round-name-text">{r.name}</span>
                        </div>
                        <div className="weight-input-container">
                          <input
                            type="number"
                            className="weight-tiny-input"
                            defaultValue={r.weight || 0}
                            onBlur={(e) => handleRoundWeightUpdate(r, e.target.value)}
                          />
                          <span className="weight-pct-sign">%</span>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {!isWeightValid && linkedRounds.length > 0 && (
                  <div style={{ marginTop: '12px', fontSize: '0.75rem', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '5px', fontWeight: 600 }}>
                    <span>⚠️</span> Weights must total 100%
                  </div>
                )}
              </div>

              <div className="judge-actions-footer">
                <button onClick={() => handleEdit(cut)} className="btn-premium-action secondary">
                  ✏️ Edit Rules
                </button>
                <button onClick={() => setDeleteConfirmationId(cut.id)} className="btn-premium-action secondary" style={{ color: '#ef4444', flex: '0 0 50px' }}>
                  🗑️
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Premium Modal */}
      {showForm && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '800px' }}>
            <button className="modal-close-btn" onClick={resetForm}>✕</button>

            <div className="modal-image-sidebar" style={{ width: '280px' }}>
              <div style={{ padding: '20px', textAlign: 'center', width: '100%' }}>
                <div style={{ width: '100px', height: '100px', borderRadius: '30px', background: 'rgba(139, 92, 246, 0.1)', color: 'var(--accent-purple)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '3rem', margin: '0 auto 20px', border: '2px solid rgba(139, 92, 246, 0.2)' }}>
                  ✂️
                </div>
                <h3 style={{ fontSize: '1.5rem', margin: '0' }}>{formData.name || 'New Cut'}</h3>
                <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Advancement Logic</p>
              </div>

              <div style={{ marginTop: '30px', width: '100%', padding: '0 10px' }}>
                <div className="info-item">
                  <label>Rule Definition</label>
                  <div style={{ background: 'var(--bg-card)', borderRadius: '16px', padding: '15px', border: '1px solid var(--border-color)', marginTop: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.03)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '1.5rem' }}>🏆</span>
                      <div>
                        <div style={{ fontWeight: 800, fontSize: '1.1rem' }}>{formData.count}</div>
                        <div style={{ fontSize: '0.7rem', color: '#94a3b8', textTransform: 'uppercase' }}>Qualifiers</div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-fields-content">
              <div className="modal-header-text">
                <h2>{editingId ? 'Refine Cut Rules' : 'Define Advancement Cut'}</h2>
                <p>Configure how many contestants move forward and the rules applied.</p>
              </div>

              <form onSubmit={handleSubmit} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>🛡️</span> CORE PARAMETERS
                </div>

                <div className="premium-field">
                  <label className="label">Cut Name</label>
                  <input
                    type="text"
                    className="premium-input"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Top 15 Semifinalists"
                    required
                  />
                </div>

                <div className="premium-field" style={{ marginTop: '15px' }}>
                  <label className="label">Number of Qualifiers</label>
                  <div className="prefix-input-wrapper">
                    <span className="input-prefix" style={{ fontSize: '1.2rem' }}>#</span>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.count}
                      onChange={e => setFormData({ ...formData, count: parseInt(e.target.value) || 1 })}
                      min="1"
                      required
                    />
                  </div>
                  <small style={{ color: '#94a3b8', fontSize: '0.75rem', marginTop: '6px', display: 'block' }}>
                    The number of top-scoring contestants that will advance under this rule.
                  </small>
                </div>

                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>📝</span> DOCUMENTATION
                </div>

                <div className="premium-field">
                  <label className="label">Description & Rules</label>
                  <textarea
                    className="premium-input textarea-premium"
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Describe relevant rules for this cut, e.g. 'Standard scores aggregated from preliminaries...'"
                    rows="4"
                  />
                </div>

                <div className="premium-modal-footer">
                  <div />
                  <div className="footer-actions-right">
                    <button type="button" onClick={resetForm} className="btn-premium-cancel">Cancel</button>
                    <button type="submit" className="btn-premium-save">
                      {editingId ? '💾 Update Cut' : '✨ Create Cut'}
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
            <h3 style={{ margin: '0 0 10px', fontSize: '1.4rem', color: 'var(--text-primary)' }}>Remove Cut Rule</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '25px', fontSize: '0.95rem', lineHeight: '1.5' }}>
              Are you sure you want to remove this cut? <br />
              <span style={{ color: '#ef4444', fontWeight: 600 }}>Rounds linked to this cut will be unlinked.</span>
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

export default CutManager;
