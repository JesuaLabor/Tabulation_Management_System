import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function ContestantManager() {
  const [contestants, setContestants] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');

  // Status & Filter
  const [filterStatus, setFilterStatus] = useState('All'); // All, Active, Eliminated

  const [formData, setFormData] = useState({
    pageant_number: 0,
    name: '',
    age: 0,
    description: '',
    category: '',
    status: 'Active'
  });

  // Modal helpers
  const [deleteConfirmationId, setDeleteConfirmationId] = useState(null);

  useEffect(() => {
    fetchContestants();
  }, []);

  const fetchContestants = async (search = '') => {
    try {
      const response = await adminAPI.getContestants(search);
      setContestants(response.data || []);
    } catch (error) {
      console.error('Error fetching contestants:', error);
      // alert('Error fetching contestants: ' + error.message);
    }
  };

  const handleSearch = (e) => {
    const value = e.target.value;
    setSearchTerm(value);
    fetchContestants(value);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      // Basic validation
      if (!formData.name || !formData.pageant_number) {
        alert("Please fill in required fields");
        return;
      }

      if (editingId) {
        await adminAPI.updateContestant(editingId, formData);
        alert('Contestant updated successfully');
      } else {
        await adminAPI.createContestant(formData);
        alert('Contestant created successfully');
      }
      resetForm();
      fetchContestants();
    } catch (error) {
      alert('Error saving contestant: ' + error.message);
    }
  };

  const handleEdit = (contestant) => {
    setFormData({
      pageant_number: contestant.pageant_number,
      name: contestant.name,
      age: contestant.age,
      description: contestant.description || '',
      category: contestant.category || '',
      status: contestant.status || 'Active'
    });
    setEditingId(contestant.id);
    setShowForm(true);
  };

  const handleDelete = (id) => {
    setDeleteConfirmationId(id);
  };

  const confirmDelete = async () => {
    if (!deleteConfirmationId) return;
    try {
      await adminAPI.deleteContestant(deleteConfirmationId);
      setDeleteConfirmationId(null);
      fetchContestants();
    } catch (error) {
      alert('Error deleting contestant: ' + error.message);
    }
  };

  const resetForm = () => {
    setFormData({
      pageant_number: 0,
      name: '',
      age: 0,
      description: '',
      category: '',
      status: 'Active'
    });
    setEditingId(null);
    setShowForm(false);
  };

  // Filtering logic
  const filteredContestants = contestants.filter(c => {
    if (filterStatus === 'All') return true;
    return c.status === filterStatus;
  });

  return (
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row">
        <div className="search-bar-wrapper">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search by name or ID..."
            value={searchTerm}
            onChange={handleSearch}
            className="search-input-modern"
          />
        </div>

        <button className="filter-btn" onClick={() => {
          // Simple toggle for demo, or open a dropdown in future
          const nextState = filterStatus === 'All' ? 'Active' : (filterStatus === 'Active' ? 'Eliminated' : 'All');
          setFilterStatus(nextState);
        }}>
          <span style={{ fontSize: '1rem' }}>⚡</span>
          Filter: {filterStatus}
        </button>

        <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
          <span style={{ fontSize: '1.2rem' }}>+</span>
          Add Contestant
        </button>
      </div>

      {/* Contestant List Card */}
      <div className="contestants-list-card">
        <div className="list-header-row">
          <div>CONTESTANT</div>
          <div>CATEGORY</div>
          <div>STATUS</div>
          <div style={{ textAlign: 'right' }}>ACTIONS</div>
        </div>

        <div className="list-body">
          {filteredContestants.length === 0 ? (
            <div className="no-data-msg" style={{ border: 'none', padding: '60px' }}>
              No contestants found matching criteria.
            </div>
          ) : (
            filteredContestants.map((c) => (
              <div key={c.id} className="contestant-row">
                {/* Contestant Column */}
                <div className="col-contestant">
                  <div className="avatar-circle">
                    {/* Placeholder avatar based on ID hash or just generic */}
                    <span role="img" aria-label="avatar">👤</span>
                  </div>
                  <div className="info-block">
                    <h4>{c.name}</h4>
                    <div className="meta-text">
                      <span className="id-badge">#{String(c.pageant_number).padStart(3, '0')}</span>
                      ID: {c.id.substring(c.id.length - 6).toUpperCase()}
                    </div>
                  </div>
                </div>

                {/* Category Column */}
                <div>
                  {c.category ? (
                    <span className="badge-category">{c.category}</span>
                  ) : (
                    <span className="meta-text">-</span>
                  )}
                </div>

                {/* Status Column */}
                <div>
                  <span className={`badge-status ${c.status?.toLowerCase() || 'active'}`}>
                    {c.status === 'Active' ? '◎ Active' : (c.status === 'Eliminated' ? '⊘ Eliminated' : c.status)}
                  </span>
                </div>

                {/* Actions Column */}
                <div className="actions-cell">
                  <button onClick={() => handleEdit(c)} className="btn-icon">✏️</button>
                  <button
                    onClick={() => handleDelete(c.id)}
                    className="btn-icon delete"
                    title="Delete Contestant"
                  >
                    🗑️
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Add/Edit Modal */}
      {showForm && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ width: '500px' }}>
            <h3>{editingId ? 'Edit Contestant' : 'New Contestant'}</h3>
            <form onSubmit={handleSubmit}>
              <div className="form-row">
                <div className="form-group half" style={{ flex: '0 0 100px' }}>
                  <label>Number</label>
                  <input
                    type="number"
                    value={formData.pageant_number}
                    onChange={e => setFormData({ ...formData, pageant_number: parseInt(e.target.value) })}
                    required
                    min="1"
                  />
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label>Full Name</label>
                  <input
                    type="text"
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="form-row">
                <div className="form-group half">
                  <label>Category</label>
                  <input
                    type="text"
                    placeholder="e.g. Vocal Solo"
                    value={formData.category}
                    onChange={e => setFormData({ ...formData, category: e.target.value })}
                  />
                </div>
                <div className="form-group half">
                  <label>Age</label>
                  <input
                    type="number"
                    value={formData.age}
                    onChange={e => setFormData({ ...formData, age: parseInt(e.target.value) })}
                    required
                  />
                </div>
              </div>

              <div className="form-group">
                <label>Description / Bio</label>
                <textarea
                  value={formData.description}
                  onChange={e => setFormData({ ...formData, description: e.target.value })}
                  rows="3"
                />
              </div>

              <div className="form-group">
                <label>Status</label>
                <select
                  value={formData.status}
                  onChange={e => setFormData({ ...formData, status: e.target.value })}
                  style={{ width: '100%', padding: '10px', background: 'rgba(15,23,42,0.6)', border: '1px solid rgba(255,255,255,0.1)', color: 'white', borderRadius: '8px' }}
                >
                  <option value="Active">Active</option>
                  <option value="Eliminated">Eliminated</option>
                  <option value="Withdrawn">Withdrawn</option>
                </select>
              </div>

              <div className="modal-actions">
                {editingId && (
                  <button
                    type="button"
                    onClick={() => handleDelete(editingId)}
                    className="btn-secondary"
                    style={{ marginRight: 'auto', color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.3)' }}
                  >
                    Delete
                  </button>
                )}
                <button type="button" onClick={resetForm} className="btn-secondary">Cancel</button>
                <button type="submit" className="btn-primary">Save Changes</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteConfirmationId && (
        <div className="modal-overlay">
          <div className="modal-content glass-panel" style={{ maxWidth: '400px', textAlign: 'center' }}>
            <h3 style={{ color: '#ef4444' }}>Delete Contestant</h3>
            <p style={{ color: '#cbd5e1', marginBottom: '25px' }}>
              Are you sure you want to delete this contestant? This will remove all their scores and history.
            </p>
            <div className="modal-actions" style={{ justifyContent: 'center' }}>
              <button onClick={() => setDeleteConfirmationId(null)} className="btn-secondary">Cancel</button>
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

export default ContestantManager;
