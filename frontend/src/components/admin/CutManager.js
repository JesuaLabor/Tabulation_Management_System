import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function CutManager() {
  const [cuts, setCuts] = useState([]);
  const [rounds, setRounds] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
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
      alert('Error fetching cuts: ' + error.message);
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
        alert('Cut updated successfully');
      } else {
        await adminAPI.createCut(formData);
        alert('Cut created successfully');
      }
      resetForm();
      fetchCuts();
    } catch (error) {
      const errorMessage = error.response?.data || error.message;
      setError(errorMessage);
    }
  };

  const handleEdit = (cut) => {
    setFormData({
      name: cut.name,
      description: cut.description,
      count: cut.count
    });
    setEditingId(cut.id);
    setShowForm(true);
  };

  const handleRoundWeightUpdate = async (round, newWeight) => {
    const weightVal = parseFloat(newWeight);
    if (isNaN(weightVal) || round.weight === weightVal) return;

    try {
      // Ensure we send the full object to avoid overwriting fields with defaults
      await adminAPI.updateRound(round.id, { ...round, weight: weightVal });
      fetchRounds(); // Refresh to ensure sync
    } catch (error) {
      alert('Failed to update round weight: ' + error.message);
    }
  };

  const handleUnlinkRound = async (round) => {
    if (window.confirm(`Are you sure you want to remove round "${round.name}" from this cut?`)) {
      try {
        await adminAPI.updateRound(round.id, { ...round, cut_id: null });
        fetchRounds();
      } catch (error) {
        alert('Failed to unlink round: ' + error.message);
      }
    }
  };

  const handleDelete = async (id) => {
    if (window.confirm('Are you sure you want to delete this cut?')) {
      try {
        await adminAPI.deleteCut(id);
        alert('Cut deleted successfully');
        fetchCuts();
      } catch (error) {
        alert('Error deleting cut: ' + error.message);
      }
    }
  };



  const resetForm = () => {
    setFormData({ name: '', description: '', count: 1 });
    setEditingId(null);
    setShowForm(false);
    setError('');
  };

  return (
    <div className="manager-container">
      <div className="header">
        <h2>Cut Management</h2>
        <button onClick={() => setShowForm(!showForm)} className="btn-primary">
          {showForm ? 'Cancel' : 'Add New Cut'}
        </button>
      </div>

      {error && (
        <div style={{
          padding: '10px',
          marginBottom: '10px',
          backgroundColor: '#fee',
          border: '1px solid #c33',
          borderRadius: '4px',
          color: '#c33'
        }}>
          <strong>Error:</strong> {error}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleSubmit} className="form-container">
          <div className="form-group">
            <label>Name:</label>
            <input
              type="text"
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g., Top 10, Top 5, Finalists"
              required
            />
          </div>
          <div className="form-group">
            <label>Description:</label>
            <textarea
              value={formData.description}
              onChange={(e) => setFormData({ ...formData, description: e.target.value })}
              rows="3"
              placeholder="Describe this cut..."
            />
          </div>
          <div className="form-group">
            <label>Number of Contestants:</label>
            <input
              type="number"
              value={formData.count}
              onChange={(e) => setFormData({ ...formData, count: parseInt(e.target.value) || 1 })}
              min="1"
              required
            />
            <small style={{ color: '#666', fontSize: '0.85em' }}>
              How many contestants advance to this cut
            </small>
          </div>
          <button type="submit" className="btn-primary">
            {editingId ? 'Update Cut' : 'Create Cut'}
          </button>
        </form>
      )}

      <div className="list-container" style={{ marginTop: '20px' }}>
        {cuts.length === 0 ? (
          <p className="no-data">No cuts found. Create one to get started!</p>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(350px, 1fr))', gap: '20px' }}>
            {cuts.map((cut) => {
              const linkedRounds = rounds.filter(r => r.cut_id === cut.id);
              const totalWeight = linkedRounds.reduce((sum, r) => sum + (r.weight || 0), 0);
              const isWeightValid = Math.abs(totalWeight - 100) < 0.01;

              return (
                <div key={cut.id} className="cut-card" style={{
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.05)',
                  borderRadius: '16px',
                  padding: '20px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '16px',
                  boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)'
                }}>
                  {/* Card Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: '1.25em', color: '#fff', fontWeight: '600' }}>{cut.name}</h3>
                      <div style={{ fontSize: '0.85em', color: '#9ca3af', marginTop: '4px' }}>
                        {cut.description || 'No description'}
                      </div>
                    </div>
                    <div className="badge" style={{
                      background: 'rgba(99, 102, 241, 0.1)',
                      color: '#818cf8',
                      padding: '4px 10px',
                      borderRadius: '50px',
                      fontSize: '0.8em',
                      fontWeight: '500',
                      whiteSpace: 'nowrap'
                    }}>
                      {cut.count} Advance
                    </div>
                  </div>

                  {/* Linked Rounds Section */}
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <label style={{ fontSize: '0.75em', textTransform: 'uppercase', letterSpacing: '0.05em', color: '#6b7280', fontWeight: '600' }}>
                        Linked Rounds
                      </label>
                      <div style={{ fontSize: '0.8em', fontWeight: '500', color: isWeightValid ? '#10b981' : (totalWeight > 0 ? '#f59e0b' : '#6b7280') }}>
                        {totalWeight.toFixed(1)}% Total
                      </div>
                    </div>

                    <div style={{
                      background: 'rgba(0, 0, 0, 0.2)',
                      borderRadius: '8px',
                      padding: '2px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '2px'
                    }}>
                      {linkedRounds.length === 0 ? (
                        <div style={{ padding: '15px', textAlign: 'center', color: '#6b7280', fontSize: '0.9em', fontStyle: 'italic' }}>
                          No rounds linked yet.
                        </div>
                      ) : (
                        linkedRounds.map(r => (
                          <div key={r.id} style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '8px 12px',
                            background: 'rgba(255, 255, 255, 0.03)',
                            borderRadius: '6px'
                          }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <button
                                onClick={() => handleUnlinkRound(r)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#ef4444',
                                  cursor: 'pointer',
                                  padding: '4px',
                                  display: 'flex',
                                  opacity: 0.7
                                }}
                                title="Unlink Round"
                              >
                                ✕
                              </button>
                              <span style={{ color: '#e5e7eb', fontSize: '0.9em' }}>{r.name}</span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center' }}>
                              <input
                                type="number"
                                defaultValue={r.weight || 0}
                                onBlur={(e) => handleRoundWeightUpdate(r, e.target.value)}
                                style={{
                                  width: '45px',
                                  background: 'transparent',
                                  border: 'none',
                                  borderBottom: '1px solid #4b5563',
                                  color: '#fff',
                                  textAlign: 'right',
                                  fontSize: '0.9em',
                                  padding: '2px'
                                }}
                              />
                              <span style={{ color: '#6b7280', fontSize: '0.8em', marginLeft: '2px' }}>%</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Weight Progress Bar */}
                    {linkedRounds.length > 0 && (
                      <div style={{ marginTop: '8px', height: '4px', background: '#374151', borderRadius: '2px', overflow: 'hidden' }}>
                        <div style={{
                          width: `${Math.min(totalWeight, 100)}%`,
                          height: '100%',
                          background: isWeightValid ? '#10b981' : '#f59e0b',
                          transition: 'width 0.3s ease'
                        }} />
                      </div>
                    )}

                    {!isWeightValid && linkedRounds.length > 0 && (
                      <div style={{ marginTop: '6px', fontSize: '0.8em', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '4px' }}>
                        ⚠️ Weights must total 100%
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div style={{ display: 'flex', gap: '10px', marginTop: 'auto', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
                    <button
                      onClick={() => handleEdit(cut)}
                      className="btn-secondary"
                      style={{ flex: 1, justifyContent: 'center', fontSize: '0.9em' }}
                    >
                      ✏️ Edit Info
                    </button>
                    <button
                      onClick={() => handleDelete(cut.id)}
                      className="btn-danger"
                      style={{ flex: 1, justifyContent: 'center', fontSize: '0.9em', background: 'rgba(239, 68, 68, 0.1)', color: '#fda4af', border: '1px solid rgba(239, 68, 68, 0.2)' }}
                    >
                      🗑️ Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

export default CutManager;
