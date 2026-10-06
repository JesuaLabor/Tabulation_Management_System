import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './AdminStyles.css';

function ContestantManager({ showConfirm, categoryMode = 'both' }) {
  const [contestants, setContestants] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [viewMode, setViewMode] = useState('grid'); // 'grid' or 'list'

  // Status & Filter
  const [filterStatus, setFilterStatus] = useState('All'); // All, Active, Eliminated
  const [filterCategory, setFilterCategory] = useState('All'); // All, Male, Female

  const getDefaultCategory = () => {
    if (categoryMode === 'male_only') return 'Male';
    if (categoryMode === 'female_only') return 'Female';
    return 'Female';
  };

  const [formData, setFormData] = useState({
    pageant_number: 1,
    name: '',
    age: 18,
    description: '',
    category: getDefaultCategory(),
    status: 'Active',
    image_url: '',
    location: ''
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
      category: contestant.category || getDefaultCategory(),
      status: contestant.status || 'Active',
      image_url: contestant.image_url || '',
      location: contestant.location || ''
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
      pageant_number: contestants.length + 1,
      name: '',
      age: 18,
      description: '',
      category: getDefaultCategory(),
      status: 'Active',
      image_url: '',
      location: ''
    });
    setEditingId(null);
    setShowForm(false);
  };

  // Filtering logic
  const filteredContestants = contestants.filter(c => {
    if (filterStatus !== 'All' && c.status !== filterStatus) return false;
    if (categoryMode === 'both' && filterCategory !== 'All') {
      return (c.category || '').toLowerCase() === filterCategory.toLowerCase();
    }
    return true;
  });

  return (
    <div className="contestant-manager-layout">
      {/* Controls Header */}
      <div className="controls-row">
        <div className="search-bar-wrapper">
          <span className="search-icon">🔍</span>
          <input
            type="text"
            placeholder="Search by name, ID or #..."
            value={searchTerm}
            onChange={handleSearch}
            className="search-input-modern"
          />
        </div>

        {/* Division Filter Pills (Dual Category Mode) */}
        {categoryMode === 'both' && (
          <div className="division-filter-pills">
            <button
              className={`division-pill ${filterCategory === 'All' ? 'active' : ''}`}
              onClick={() => setFilterCategory('All')}
            >
              All <span className="pill-count">{contestants.length}</span>
            </button>
            <button
              className={`division-pill male ${filterCategory === 'Male' ? 'active' : ''}`}
              onClick={() => setFilterCategory('Male')}
            >
              👨 Male <span className="pill-count">{contestants.filter(c => (c.category || '').toLowerCase() === 'male').length}</span>
            </button>
            <button
              className={`division-pill female ${filterCategory === 'Female' ? 'active' : ''}`}
              onClick={() => setFilterCategory('Female')}
            >
              👩 Female <span className="pill-count">{contestants.filter(c => (c.category || '').toLowerCase() === 'female').length}</span>
            </button>
          </div>
        )}

        <button className="filter-btn" onClick={() => {
          const nextState = filterStatus === 'All' ? 'Active' : (filterStatus === 'Active' ? 'Eliminated' : 'All');
          setFilterStatus(nextState);
        }}>
          <span style={{ fontSize: '1rem' }}>⚡</span>
          Status: {filterStatus}
        </button>

        <div className="grid-list-toggle">
          <button
            className={`toggle-btn ${viewMode === 'list' ? 'active' : ''}`}
            onClick={() => setViewMode('list')}
            title="List View"
          >
            ☰
          </button>
          <button
            className={`toggle-btn ${viewMode === 'grid' ? 'active' : ''}`}
            onClick={() => setViewMode('grid')}
            title="Grid View"
          >
            ⠿
          </button>
        </div>

        <button className="add-btn" onClick={() => { resetForm(); setShowForm(true); }}>
          <span style={{ fontSize: '1.2rem' }}>+</span>
          Add Contestant
        </button>
      </div>

      {/* Main Content Area */}
      {viewMode === 'grid' ? (
        <div className="contestants-grid">
          {/* Add New Card */}
          <div className="contestant-card-modern add-contestant-card" onClick={() => { resetForm(); setShowForm(true); }}>
            <div className="plus-icon-circle">+</div>
            <span>Add New Contestant</span>
          </div>

          {filteredContestants.map((c) => {
            const isMale = (c.category || '').toLowerCase() === 'male';
            const isFemale = (c.category || '').toLowerCase() === 'female';
            return (
              <div key={c.id} className="contestant-card-modern">
                <div className="card-actions-overlay">
                  <button onClick={() => handleEdit(c)} className="btn-icon">✏️</button>
                  <button onClick={() => handleDelete(c.id)} className="btn-icon delete">🗑️</button>
                </div>

                <div className="card-avatar-wrapper">
                  <div className="avatar-circle">
                    {c.image_url ? (
                      <img src={c.image_url} alt={c.name} className="avatar-img" />
                    ) : (
                      <span role="img" aria-label="avatar" style={{ fontSize: '2.5rem' }}>
                        {isMale ? '👨' : isFemale ? '👩' : '👤'}
                      </span>
                    )}
                  </div>
                  <div className={`status-dot ${c.status?.toLowerCase() === 'active' ? 'active' : 'eliminated'}`}></div>
                </div>

                <div className="card-info">
                  <h3>{c.name}</h3>
                  <div className="card-meta">
                    <div className="contestant-no-badge">
                      <span className="no-label">#</span>
                      {c.pageant_number || '-'}
                    </div>
                    <span className="meta-text">ID: {c.id.substring(c.id.length - 6).toUpperCase()}</span>
                  </div>
                </div>

                <div className="card-category-section">
                  <div className="card-category-label">
                    <span>DIVISION</span>
                    <span className={`badge-division ${(c.category || '').toLowerCase()}`}>
                      {isMale ? '👨 Male' : isFemale ? '👩 Female' : (c.category || '-')}
                    </span>
                  </div>
                  <span className={`badge-status ${c.status?.toLowerCase() || 'active'}`}>
                    {c.status?.toUpperCase() || 'ACTIVE'}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* Original List View */
        <div className="contestants-list-card">
          <div className="list-header-row">
            <div>CONTESTANT</div>
            <div>DIVISION</div>
            <div>STATUS</div>
            <div style={{ textAlign: 'right' }}>ACTIONS</div>
          </div>

          <div className="list-body">
            {filteredContestants.length === 0 ? (
              <div className="no-data-msg" style={{ border: 'none', padding: '60px' }}>
                No contestants found matching criteria.
              </div>
            ) : (
              filteredContestants.map((c) => {
                const isMale = (c.category || '').toLowerCase() === 'male';
                const isFemale = (c.category || '').toLowerCase() === 'female';
                return (
                  <div key={c.id} className="contestant-row">
                    <div className="col-contestant">
                      <div className="avatar-circle">
                        {c.image_url ? (
                          <img src={c.image_url} alt={c.name} className="avatar-img" />
                        ) : (
                          <span role="img" aria-label="avatar">
                            {isMale ? '👨' : isFemale ? '👩' : '👤'}
                          </span>
                        )}
                      </div>
                      <div className="info-block">
                        <h4>{c.name}</h4>
                        <div className="meta-text">
                          <span className="id-badge">#{c.pageant_number}</span>
                          ID: {c.id.substring(c.id.length - 6).toUpperCase()}
                        </div>
                      </div>
                    </div>

                    <div>
                      <span className={`badge-division ${(c.category || '').toLowerCase()}`}>
                        {isMale ? '👨 Male' : isFemale ? '👩 Female' : (c.category || '-')}
                      </span>
                    </div>

                    <div>
                      <span className={`badge-status ${c.status?.toLowerCase() || 'active'}`}>
                        {c.status === 'Active' ? '◎ Active' : (c.status === 'Eliminated' ? '⊘ Eliminated' : c.status)}
                      </span>
                    </div>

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
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Add/Edit Modal - Premium Version */}
      {showForm && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container">
            <button className="modal-close-btn" onClick={resetForm}>✕</button>

            {/* Left Sidebar: Image */}
            <div className="modal-image-sidebar">
              <div className="large-image-preview">
                {formData.image_url ? (
                  <img src={formData.image_url} alt="Preview" />
                ) : (
                  <span>👤</span>
                )}
              </div>

              <div className="image-controls-section" style={{ textAlign: 'center' }}>
                <input
                  id="premiumImageUpload"
                  type="file"
                  accept="image/*"
                  onChange={e => {
                    const file = e.target.files[0];
                    if (file) {
                      const reader = new FileReader();
                      reader.onloadend = () => {
                        setFormData(prev => ({ ...prev, image_url: reader.result }));
                      };
                      reader.readAsDataURL(file);
                    }
                  }}
                  style={{ display: 'none' }}
                />

                <h4 style={{ color: '#475569', margin: '0 0 10px', fontSize: '0.9rem' }}>Contestant Portrait</h4>
                <p style={{ color: '#94a3b8', fontSize: '0.75rem', marginBottom: '20px' }}>
                  Recommended: Square image, <br /> max 5MB
                </p>

                <button
                  type="button"
                  className="premium-btn-save"
                  onClick={() => document.getElementById('premiumImageUpload').click()}
                  style={{ width: '100%', justifyContent: 'center', background: '#f1f5f9', color: '#475569', boxShadow: 'none', border: '1px solid #e2e8f0' }}
                >
                  � {formData.image_url ? 'Change Photo' : 'Upload Photo'}
                </button>

                {formData.image_url && formData.image_url.startsWith('data:') && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', marginTop: '12px' }}>
                    <span style={{ color: '#10b981', fontSize: '0.8rem' }}>●</span>
                    <span style={{ fontSize: '0.7rem', color: '#10b981', fontWeight: 600 }}>File Ready</span>
                  </div>
                )}
              </div>
            </div>

            {/* Right Content: Fields */}
            <div className="modal-fields-content">
              <div className="modal-header-text">
                <h2>{editingId ? 'Edit Contestant' : 'New Contestant'}</h2>
                <p>Update contestant details and information.</p>
              </div>

              <form onSubmit={handleSubmit} style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
                {/* Section: Basic Info */}
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>👤</span> BASIC INFO
                </div>

                <div className="premium-input-grid">
                  <div className="premium-field">
                    <label className="label"> Number</label>
                    <div className="prefix-input-wrapper">
                      <span className="input-prefix">#</span>
                      <input
                        type="number"
                        className="premium-input"
                        value={formData.pageant_number}
                        onChange={e => setFormData({ ...formData, pageant_number: parseInt(e.target.value) || 0 })}
                        required
                        min="1"
                      />
                    </div>
                  </div>
                  <div className="premium-field">
                    <label className="label">Full Name</label>
                    <input
                      type="text"
                      className="premium-input"
                      placeholder="e.g. Jane Doe"
                      value={formData.name}
                      onChange={e => setFormData({ ...formData, name: e.target.value })}
                      required
                    />
                  </div>
                  <div className="premium-field">
                    <label className="label">Age</label>
                    <input
                      type="number"
                      className="premium-input"
                      value={formData.age}
                      onChange={e => setFormData({ ...formData, age: parseInt(e.target.value) || 0 })}
                      required
                    />
                  </div>
                </div>

                {/* Section: Competition Details */}
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>🏆</span> COMPETITION DETAILS
                </div>

                <div className="grid-2-col">
                  <div className="premium-field">
                    <label className="label">Division / Category *</label>
                    {categoryMode === 'both' ? (
                      <div className="division-toggle-group">
                        <button
                          type="button"
                          className={`division-select-btn male ${formData.category?.toLowerCase() === 'male' ? 'active' : ''}`}
                          onClick={() => setFormData({ ...formData, category: 'Male' })}
                        >
                          <span className="division-btn-icon">👨</span>
                          <span>Male</span>
                        </button>
                        <button
                          type="button"
                          className={`division-select-btn female ${formData.category?.toLowerCase() === 'female' ? 'active' : ''}`}
                          onClick={() => setFormData({ ...formData, category: 'Female' })}
                        >
                          <span className="division-btn-icon">👩</span>
                          <span>Female</span>
                        </button>
                      </div>
                    ) : categoryMode === 'male_only' ? (
                      <div className="locked-division-badge male">
                        <span>👨 Male Division (Exclusive Event)</span>
                      </div>
                    ) : (
                      <div className="locked-division-badge female">
                        <span>👩 Female Division (Exclusive Event)</span>
                      </div>
                    )}
                  </div>
                  <div className="premium-field">
                    <label className="label">Location / Origin</label>
                    <input
                      type="text"
                      className="premium-input"
                      placeholder="e.g. London, UK"
                      value={formData.location}
                      onChange={e => setFormData({ ...formData, location: e.target.value })}
                    />
                  </div>
                </div>

                <div className="grid-2-col">
                  <div className="premium-field">
                    <label className="label">Status</label>
                    <div className="select-with-indicator">
                      <select
                        className="premium-input"
                        value={formData.status}
                        onChange={e => setFormData({ ...formData, status: e.target.value })}
                        style={{ appearance: 'none' }}
                      >
                        <option value="Active">Active</option>
                        <option value="Eliminated">Eliminated</option>
                        <option value="Withdrawn">Withdrawn</option>
                      </select>
                      {formData.status === 'Active' && <span className="status-active-indicator" style={{ pointerEvents: 'none' }}>✅</span>}
                    </div>
                  </div>
                  <div className="premium-field">
                    {/* Placeholder for spacing if needed or another field */}
                  </div>
                </div>

                {/* Section: Biography */}
                <div className="form-section-header">
                  <span style={{ fontSize: '1rem' }}>📝</span> BIOGRAPHY
                </div>
                <div className="premium-field">
                  <textarea
                    className="premium-input textarea-premium"
                    placeholder="Brief description or bio..."
                    value={formData.description}
                    onChange={e => setFormData({ ...formData, description: e.target.value })}
                    maxLength="500"
                  />
                  <span className="char-counter">{formData.description.length}/500 characters</span>
                </div>

                {/* Footer Actions */}
                <div className="premium-modal-footer">
                  {editingId ? (
                    <button
                      type="button"
                      onClick={() => {
                        const deleteAction = () => {
                          setDeleteConfirmationId(editingId);
                          confirmDelete();
                        };
                        if (showConfirm) {
                          showConfirm(
                            'Delete Contestant',
                            'Are you sure you want to delete this contestant?',
                            deleteAction
                          );
                        } else if (window.confirm('Are you sure you want to delete this contestant?')) {
                          deleteAction();
                        }
                      }}
                      className="btn-delete-premium"
                    >
                      🗑️ Delete Contestant
                    </button>
                  ) : <div></div>}

                  <div className="footer-actions-right">
                    <button type="button" onClick={resetForm} className="btn-premium-cancel">Cancel</button>
                    <button type="submit" className="btn-premium-save">
                      💾 {editingId ? 'Save Changes' : 'Create Contestant'}
                    </button>
                  </div>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal - Premium Style */}
      {deleteConfirmationId && (
        <div className="premium-modal-overlay">
          <div className="premium-modal-container" style={{ width: '400px', flexDirection: 'column', padding: '30px', textAlign: 'center' }}>
            <div style={{ fontSize: '3rem', marginBottom: '15px' }}>⚠️</div>
            <h3 style={{ margin: '0 0 10px', fontSize: '1.4rem', color: 'var(--text-primary)' }}>Confirm Deletion</h3>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '25px', fontSize: '0.95rem', lineHeight: '1.5' }}>
              Are you sure you want to delete this contestant? <br />
              <span style={{ color: '#ef4444', fontWeight: 600 }}>This action cannot be undone.</span>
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

export default ContestantManager;
