import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function RoundManager({ showConfirm }) {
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
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const payload = {
        ...formData,
        order: parseInt(formData.order) || 1,
        weight: parseFloat(formData.weight) || 0,
        contestant_count: parseInt(formData.contestant_count) || 0,
        scheduled_date: formData.scheduled_date ? new Date(formData.scheduled_date).toISOString() : null,
        cut_id: formData.cut_id || null
      };

      if (editingId) {
        await adminAPI.updateRound(editingId, payload);
      } else {
        await adminAPI.createRound(payload);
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
      scheduled_date: round.scheduled_date ? round.scheduled_date.split('T')[0] : '',
      contestant_count: round.contestant_count || 0,
      cut_id: round.cut_id || ''
    });
    setEditingId(round.id);
    setShowForm(true);
  };

  const handleLockToggle = async (round) => {
    try {
      if (round.is_locked) {
        await adminAPI.unlockRound(round.id);
      } else {
        await adminAPI.lockRound(round.id);
      }
      fetchRounds();
    } catch (error) {
      alert('Failed to update round lock status: ' + (error.response?.data || error.message));
    }
  };

  const handleDeleteConfirm = async () => {
    const deleteAction = async () => {
      try {
        await adminAPI.deleteRound(editingId);
        resetForm();
        fetchRounds();
      } catch (error) {
        alert('Error deleting round: ' + error.message);
      }
    };
    if (showConfirm) {
      showConfirm(
        'Delete Round',
        'Are you sure you want to delete this round? This will remove all associated scoring rules.',
        deleteAction
      );
    } else if (window.confirm('Are you sure you want to delete this round? This will remove all associated scoring rules.')) {
      deleteAction();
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
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row">
        <div>
          <h2 style={{ color: 'white', margin: 0, fontSize: '1.8rem' }}>Competition Rounds</h2>
          <p style={{ color: '#94a3b8', fontSize: '0.9rem', margin: '5px 0 0' }}>Manage the progression and stages of your event.</p>
        </div>

        <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
          <span style={{ fontSize: '1.2rem' }}>+</span>
          New Round
        </button>
      </div>

      {/* Timeline View */}
      <div className="timeline-premium">
        {rounds.length === 0 ? (
          <div className="no-data-msg" style={{ marginLeft: '80px', padding: '100px 0' }}>
            <div style={{ fontSize: '3rem', marginBottom: '20px', opacity: 0.5 }}>🔄</div>
            <h3>No Rounds Configured</h3>
            <p>Define your first competition stage to get started.</p>
          </div>
        ) : (
          (() => {
            const getStatusWeight = (status) => {
              const s = status?.toLowerCase();
              if (s === 'completed') return 1;
              if (s === 'live') return 2;
              return 3;
            };

            const sortedRounds = [...rounds].sort((a, b) => {
              const wA = getStatusWeight(a.status);
              const wB = getStatusWeight(b.status);
              if (wA !== wB) return wA - wB;
              return a.order - b.order;
            });

            return sortedRounds.map((round, index) => {
              const isFirst = index === 0;
              const isLast = index === sortedRounds.length - 1;
              const status = round.status?.toLowerCase();

              // Top Connector Class
              let topConnectorClass = '';
              if (!isFirst) {
                if (status === 'completed' || status === 'live') {
                  topConnectorClass = 'connector-solid-green';
                } else {
                  topConnectorClass = 'connector-dashed-gray';
                }
              }

              // Bottom Connector Class
              let bottomConnectorClass = '';
              if (!isLast) {
                if (status === 'completed') {
                  bottomConnectorClass = 'connector-solid-green';
                } else {
                  bottomConnectorClass = 'connector-dashed-gray';
                }
              }

              return (
                <div key={round.id} className="round-card-premium">
                  {!isFirst && <div className={`timeline-connector-top ${topConnectorClass}`}></div>}
                  {!isLast && <div className={`timeline-connector-bottom ${bottomConnectorClass}`}></div>}
                  <div className="round-number-label">STAGE {round.order || (index + 1)}</div>
                  <div className={`timeline-dot-premium ${status}`}></div>
                  <div className="round-card-body-wrapper">
                    <div className="round-main-info">
                    <h3>{round.name}</h3>
                    <div className="round-stats-row">
                      <span className={`round-badge-status ${round.status?.toLowerCase()}`}>
                        {round.status === 'Live' ? '● LIVE' : round.status?.toUpperCase()}
                      </span>
                      {round.is_locked && (
                        <span style={{ padding: '3px 10px', borderRadius: '12px', background: 'rgba(239,68,68,0.1)', color: '#ef4444', fontSize: '0.7rem', fontWeight: 700, border: '1px solid rgba(239,68,68,0.2)' }}>
                          🔒 LOCKED
                        </span>
                      )}
                      <span>👥 {round.contestant_count || 0} Contestants</span>
                      {round.scheduled_date && (
                        <span>📅 {new Date(round.scheduled_date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                      )}
                    </div>
                    <div style={{ marginTop: '10px', color: '#cbd5e1', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ color: 'var(--accent-purple)' }}>🏆</span>
                      {round.qualification || 'Standard Advancement'}
                    </div>
                  </div>

                  <div className="round-right-section">
                    <div className="round-weight-pill">
                      <span>WEIGHT</span>
                      <span>{round.weight}%</span>
                    </div>
                    <button
                      onClick={() => handleLockToggle(round)}
                      className="btn-premium-action secondary"
                      style={{
                        width: '110px',
                        background: round.is_locked ? 'rgba(239,68,68,0.1)' : 'rgba(34,197,94,0.1)',
                        borderColor: round.is_locked ? 'rgba(239,68,68,0.3)' : 'rgba(34,197,94,0.3)',
                        color: round.is_locked ? '#ef4444' : '#22c55e',
                      }}
                    >
                      {round.is_locked ? '🔓 Unlock' : '🔒 Lock'}
                    </button>
                    <button onClick={() => handleEdit(round)} className="btn-premium-action secondary" style={{ width: '120px' }}>
                      ⚙️ Configure
                    </button>
                  </div>
                </div>
              </div>
              );
            });
          })()
        )}
      </div>

      {/* Premium Modal */}
      {showForm && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '850px' }}>
            <button className="modal-close-btn" onClick={resetForm}>✕</button>

            <div className="modal-image-sidebar" style={{ width: '300px' }}>
              <div style={{ padding: '20px', textAlign: 'center' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '20px', background: 'var(--accent-purple)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2.5rem', margin: '0 auto 20px', boxShadow: '0 10px 20px rgba(139, 92, 246, 0.3)' }}>
                  🔄
                </div>
                <h3 style={{ fontSize: '1.4rem', margin: '0' }}>Stage {formData.order}</h3>
                <p style={{ color: '#64748b', fontSize: '0.9rem' }}>{editingId ? 'Updating Stage' : 'Defining New Stage'}</p>
              </div>

              <div style={{ marginTop: '30px', width: '100%', padding: '0 10px' }}>
                <div className="info-item">
                  <label>Quick Summary</label>
                  <div style={{ background: 'white', borderRadius: '12px', padding: '15px', border: '1px solid #e2e8f0', marginTop: '8px' }}>
                    <p style={{ margin: '0 0 10px', fontSize: '0.85rem' }}><strong>Name:</strong> {formData.name || '-'}</p>
                    <p style={{ margin: '0', fontSize: '0.85rem' }}><strong>Status:</strong> {formData.status}</p>
                  </div>
                </div>
              </div>
            </div>

            <div className="modal-fields-content">
              <div className="modal-header-text">
                <h2>{editingId ? 'Edit Round Details' : 'Initialize New Round'}</h2>
                <p>Configure how scores and qualifications are handled for this stage.</p>
              </div>

              <form onSubmit={handleSubmit} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                {error && <div style={{ background: '#fef2f2', color: '#ef4444', padding: '12px', borderRadius: '8px', marginBottom: '20px', fontSize: '0.85rem', border: '1px solid #fee2e2' }}>{error}</div>}

                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>📋</span> GENERAL SETTINGS
                </div>

                <div className="premium-field">
                  <label className="label">Round Name</label>
                  <input
                    type="text"
                    className="premium-input"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="e.g. Preliminary Swimsuit Round"
                    required
                  />
                </div>

                <div className="premium-field" style={{ marginTop: '15px' }}>
                  <label className="label">Round Description / Guidelines</label>
                  <textarea
                    className="premium-input"
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Provide details or instructions for judges in this round..."
                    style={{ minHeight: '80px', resize: 'vertical', paddingTop: '10px', lineHeight: '1.5' }}
                  />
                </div>

                <div className="grid-2-col" style={{ marginTop: '15px' }}>
                  <div className="premium-field">
                    <label className="label">Sequence Order</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.order}
                      onChange={e => setFormData({ ...formData, order: e.target.value })}
                      required
                      min="1"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Current Status</label>
                    <select
                      className="premium-input"
                      value={formData.status}
                      onChange={e => setFormData({ ...formData, status: e.target.value })}
                    >
                      <option value="Upcoming">Upcoming</option>
                      <option value="Live">Live</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                </div>

                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>⚙️</span> LOGISTICS & WEIGHTING
                </div>

                <div className="grid-3-col">
                  <div className="premium-field">
                    <label className="label">Weight (%)</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.weight}
                      onChange={e => setFormData({ ...formData, weight: e.target.value })}
                      min="0"
                      max="100"
                      step="0.01"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Date</label>
                    <input
                      type="date"
                      className="premium-input"
                      value={formData.scheduled_date}
                      onChange={e => setFormData({ ...formData, scheduled_date: e.target.value })}
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Contestants</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.contestant_count}
                      onChange={e => setFormData({ ...formData, contestant_count: e.target.value })}
                      min="0"
                    />
                  </div>
                </div>

                <div className="grid-2-col" style={{ marginTop: '15px' }}>
                  <div className="premium-field">
                    <label className="label">Qualification Goal</label>
                    <input
                      type="text"
                      className="premium-input"
                      value={formData.qualification}
                      onChange={e => setFormData({ ...formData, qualification: e.target.value })}
                      placeholder="e.g. Top 15 to Semis"
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Linked Cut (Optional)</label>
                    <select
                      className="premium-input"
                      value={formData.cut_id}
                      onChange={e => setFormData({ ...formData, cut_id: e.target.value })}
                    >
                      <option value="">No Cut Association</option>
                      {cuts.map(cut => (
                        <option key={cut.id} value={cut.id}>{cut.name} ({cut.count} advance)</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="premium-modal-footer">
                  {editingId ? (
                    <button type="button" onClick={handleDeleteConfirm} className="btn-delete-premium">
                      🗑️ Delete
                    </button>
                  ) : <div />}
                  <div className="footer-actions-right">
                    <button type="button" onClick={resetForm} className="btn-premium-cancel">Cancel</button>
                    <button type="submit" className="btn-premium-save">
                      {editingId ? '💾 Save Changes' : '➕ Create Round'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RoundManager;
