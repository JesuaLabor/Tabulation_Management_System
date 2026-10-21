import React, { useState, useEffect, useRef } from 'react';
import { adminAPI } from '../../services/api';
import { DIVISION_PRESETS, getEffectiveDivisions } from '../../utils/divisionPresets';
import './BrandingStyles.css';

function BrandingManager({ onBrandingUpdate, showConfirm }) {
    const [brandings, setBrandings] = useState([]);
    const [activeBranding, setActiveBranding] = useState(null);
    const [editMode, setEditMode] = useState(false);
    const [newDivName, setNewDivName] = useState('');
    const [newDivIcon, setNewDivIcon] = useState('🏆');
    const [newDivColor, setNewDivColor] = useState('#8b5cf6');
    const [currentBranding, setCurrentBranding] = useState({
        event_name: '',
        event_logo: '',
        primary_color: '#8b5cf6',
        secondary_color: '#6366f1',
        accent_color: '#14b8a6',
        background_color: '#0f172a',
        text_color: '#ffffff',
        font_family: 'Inter, system-ui, sans-serif',
        theme: 'dark',
        show_powered_by: true,
        projector_title: 'Live Results',
        projector_subtitle: '',
        footer_text: 'Powered by Pageant Tabulation System',
        category_mode: 'both',
        divisions: getEffectiveDivisions({ category_mode: 'both' }),
        is_active: false
    });
    const [isSaving, setIsSaving] = useState(false);
    const [isOnline, setIsOnline] = useState(navigator.onLine);
    const fileInputRef = useRef(null);

    useEffect(() => {
        fetchBrandings();

        const handleOnline = () => setIsOnline(true);
        const handleOffline = () => setIsOnline(false);

        window.addEventListener('online', handleOnline);
        window.addEventListener('offline', handleOffline);

        return () => {
            window.removeEventListener('online', handleOnline);
            window.removeEventListener('offline', handleOffline);
        };
    }, []);

    const fetchBrandings = async () => {
        try {
            const response = await adminAPI.getAllBranding();
            setBrandings(response.data || []);

            const active = (response.data || []).find(b => b.is_active);
            setActiveBranding(active);
        } catch (error) {
            console.error('Error fetching brandings:', error);
        }
    };

    const handleInputChange = (field, value) => {
        setCurrentBranding(prev => ({
            ...prev,
            [field]: value
        }));
    };

    const handleSave = async () => {
        if (!isOnline) {
            alert('Cannot save changes while offline. Please check your internet connection.');
            return;
        }

        setIsSaving(true);
        try {
            if (currentBranding.id) {
                await adminAPI.updateBranding(currentBranding.id, currentBranding);
            } else {
                const res = await adminAPI.createBranding(currentBranding);
                if (res.data?.id) {
                    setCurrentBranding(prev => ({ ...prev, id: res.data.id }));
                }
            }

            alert('Branding saved successfully!');
            fetchBrandings();
            if (onBrandingUpdate) onBrandingUpdate();
        } catch (error) {
            alert('Error saving branding: ' + error.message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleEdit = (branding) => {
        setCurrentBranding({
            ...branding,
            category_mode: branding.category_mode || 'both',
            divisions: getEffectiveDivisions(branding)
        });
        setEditMode(true);
    };

    const handleDelete = async (id) => {
        if (!window.confirm('Are you sure you want to delete this branding?')) return;

        try {
            await adminAPI.deleteBranding(id);
            alert('Branding deleted successfully!');
            fetchBrandings();
        } catch (error) {
            alert('Error deleting branding: ' + error.message);
        }
    };

    const handleActivate = async (id) => {
        try {
            await adminAPI.activateBranding(id);
            alert('Branding activated successfully!');
            fetchBrandings();
            setCurrentBranding(prev => (prev?.id === id ? { ...prev, is_active: true } : prev));
            if (onBrandingUpdate) onBrandingUpdate();
        } catch (error) {
            alert('Error activating branding: ' + error.message);
        }
    };

    const resetForm = () => {
        setCurrentBranding({
            event_name: '',
            event_logo: '',
            primary_color: '#8b5cf6',
            secondary_color: '#6366f1',
            accent_color: '#14b8a6',
            background_color: '#0f172a',
            text_color: '#ffffff',
            font_family: 'Inter, system-ui, sans-serif',
            theme: 'dark',
            show_powered_by: true,
            projector_title: 'Live Results',
            projector_subtitle: '',
            footer_text: 'Powered by Pageant Tabulation System',
            category_mode: 'both',
            divisions: getEffectiveDivisions({ category_mode: 'both' }),
            is_active: false
        });
    };

    const handleApplyPreset = (preset) => {
        setCurrentBranding(prev => ({
            ...prev,
            category_mode: preset.category_mode,
            divisions: [...preset.divisions]
        }));
    };

    const handleAddCustomDivision = (e) => {
        e.preventDefault();
        if (!newDivName.trim()) return;
        const newId = newDivName.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 24);
        const newDivision = {
            id: newId || `div_${Date.now()}`,
            name: newDivName.trim(),
            icon: newDivIcon || '🏆',
            color: newDivColor || '#8b5cf6',
            description: ''
        };
        const currentList = getEffectiveDivisions(currentBranding);
        setCurrentBranding(prev => ({
            ...prev,
            category_mode: 'custom',
            divisions: [...currentList, newDivision]
        }));
        setNewDivName('');
    };

    const handleRemoveDivision = (divId) => {
        const currentList = getEffectiveDivisions(currentBranding);
        if (currentList.length <= 1) {
            alert('At least one division must be retained.');
            return;
        }
        const updated = currentList.filter(d => d.id !== divId);
        setCurrentBranding(prev => ({
            ...prev,
            category_mode: updated.length === 1 ? (updated[0].id === 'female' ? 'female_only' : updated[0].id === 'male' ? 'male_only' : 'custom') : 'custom',
            divisions: updated
        }));
    };

    const handleCancel = () => {
        setEditMode(false);
        resetForm();
    };

    const handleFileChange = (e) => {
        const file = e.target.files[0];
        if (!file) return;

        // Check file size (limit to 2MB for Base64 storage)
        if (file.size > 2 * 1024 * 1024) {
            alert('File is too large. Please select an image under 2MB.');
            return;
        }

        // SVG Warning
        if (file.type === 'image/svg+xml') {
            alert('Note: SVG images are supported for the web interface but may NOT appear in official PDF reports. Please use PNG or JPG if you need the logo in PDF exports.');
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            handleInputChange('event_logo', reader.result);
        };
        reader.readAsDataURL(file);
    };

    const triggerFileUpload = () => {
        fileInputRef.current.click();
    };

    return (
        <div className="branding-manager">
            <div className="branding-header">
                <div>
                    <h2>🎨 Branding & Customization</h2>
                    <p>Customize the look and feel for your event</p>
                </div>
                {!editMode && (
                    <button onClick={() => { resetForm(); setEditMode(true); }} className="btn-primary">
                        + New Branding
                    </button>
                )}
            </div>

            <div className="branding-manager-layout">
                {/* Branding Navigation Sidebar */}
                <aside className="branding-nav-sidebar">
                    <div className="nav-sidebar-header">
                        <h3>Saved Layouts</h3>
                    </div>
                    <div className="branding-nav-list">
                        {brandings.map(branding => (
                            <div
                                key={branding.id}
                                className={`branding-nav-item ${activeBranding?.id === branding.id ? 'is-active' : ''} ${currentBranding?.id === branding.id && editMode ? 'is-editing' : ''}`}
                                onClick={() => handleEdit(branding)}
                            >
                                <div className="nav-item-logo-mini">
                                    {branding.event_logo ? (
                                        <img src={branding.event_logo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    ) : (
                                        <span style={{ fontSize: '1rem' }}>🏆</span>
                                    )}
                                </div>
                                <div className="nav-item-info">
                                    <h4>{branding.event_name}</h4>
                                    {branding.is_active && <span className="active-tag">Active</span>}
                                </div>
                                <div className="nav-item-arrow">→</div>
                            </div>
                        ))}
                        {brandings.length === 0 && (
                            <div className="nav-empty-state">
                                No layouts saved
                            </div>
                        )}
                    </div>
                    <button onClick={() => { resetForm(); setEditMode(true); }} className="btn-add-nav">
                        + Create New Configuration
                    </button>
                </aside>

                {/* Editor Area */}
                <main className="branding-editor-area">
                    {editMode ? (
                        <div className="branding-editor">
                            <div className="editor-header">
                                <h3>{currentBranding.id ? 'Edit Branding' : 'Create New Branding'}</h3>
                                {currentBranding.id && (
                                    <div className="editor-badge">
                                        ID: {currentBranding.id.substring(0, 8)}...
                                    </div>
                                )}
                            </div>

                            <div className="editor-grid">
                                {/* Event Division / Category Mode Builder */}
                                <div className="editor-section division-mode-section">
                                    <div className="section-title-with-badge">
                                        <h4>Event Discipline & Competition Divisions</h4>
                                        <span className="mode-pill-active">
                                            {getEffectiveDivisions(currentBranding).length} Division{getEffectiveDivisions(currentBranding).length === 1 ? '' : 's'} Active
                                        </span>
                                    </div>
                                    <p className="division-mode-desc">
                                        Choose a competition preset (Pageant, Hackathon, Talent Festival, Academic Olympiad) or define custom categories.
                                    </p>

                                    {/* Presets Bar */}
                                    <div className="presets-bar">
                                        {DIVISION_PRESETS.map(preset => (
                                            <button
                                                key={preset.id}
                                                type="button"
                                                className={`preset-chip-btn ${currentBranding.category_mode === preset.category_mode && JSON.stringify(getEffectiveDivisions(currentBranding).map(d => d.id)) === JSON.stringify(preset.divisions.map(d => d.id)) ? 'active' : ''}`}
                                                onClick={() => handleApplyPreset(preset)}
                                                title={preset.description}
                                            >
                                                {preset.name}
                                            </button>
                                        ))}
                                    </div>

                                    {/* Current Divisions List */}
                                    <div className="divisions-roster">
                                        {getEffectiveDivisions(currentBranding).map((divItem) => (
                                            <div key={divItem.id} className="division-item-chip" style={{ borderLeft: `4px solid ${divItem.color || '#8b5cf6'}` }}>
                                                <div className="division-chip-left">
                                                    <span className="division-chip-icon">{divItem.icon || '🏆'}</span>
                                                    <div className="division-chip-details">
                                                        <span className="division-chip-name">{divItem.name}</span>
                                                        <span className="division-chip-sub">{divItem.description || `ID: ${divItem.id}`}</span>
                                                    </div>
                                                </div>
                                                {getEffectiveDivisions(currentBranding).length > 1 && (
                                                    <button
                                                        type="button"
                                                        className="division-chip-delete"
                                                        onClick={() => handleRemoveDivision(divItem.id)}
                                                        title={`Remove ${divItem.name}`}
                                                    >
                                                        ✕
                                                    </button>
                                                )}
                                            </div>
                                        ))}
                                    </div>

                                    {/* Inline Add Division Form */}
                                    <form className="add-division-inline-form" onSubmit={handleAddCustomDivision}>
                                        <select
                                            className="add-division-icon-select"
                                            value={newDivIcon}
                                            onChange={(e) => setNewDivIcon(e.target.value)}
                                            title="Choose Icon"
                                        >
                                            <option value="🤖">🤖 AI</option>
                                            <option value="💻">💻 Code</option>
                                            <option value="📱">📱 Mobile</option>
                                            <option value="⚡">⚡ FinTech</option>
                                            <option value="🌍">🌍 Climate</option>
                                            <option value="💃">💃 Dance</option>
                                            <option value="🎤">🎤 Sing</option>
                                            <option value="🎭">🎭 Drama</option>
                                            <option value="👑">👑 Pageant</option>
                                            <option value="👨">👨 Male</option>
                                            <option value="👩">👩 Female</option>
                                            <option value="🎓">🎓 Senior</option>
                                            <option value="🧒">🧒 Junior</option>
                                            <option value="🏆">🏆 Trophy</option>
                                            <option value="💡">💡 Innovation</option>
                                            <option value="🎨">🎨 Design</option>
                                        </select>
                                        <input
                                            type="text"
                                            placeholder="New Division / Track Name (e.g. Robotics, Solo Dance)..."
                                            value={newDivName}
                                            onChange={(e) => setNewDivName(e.target.value)}
                                            style={{ flex: 1, minWidth: '200px' }}
                                        />
                                        <input
                                            type="color"
                                            className="add-division-color-input"
                                            value={newDivColor}
                                            onChange={(e) => setNewDivColor(e.target.value)}
                                            title="Choose Tag Color"
                                        />
                                        <button type="submit" className="btn-add-division-submit">
                                            + Add Track / Division
                                        </button>
                                    </form>
                                </div>

                                {/* Event Information */}
                                <div className="editor-section">
                                    <h4>Event Information</h4>

                                    <div className="form-group">
                                        <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                                            <span>Event Name *</span>
                                            <span
                                                onClick={() => handleInputChange('event_name', '')}
                                                style={{ cursor: 'pointer', fontSize: '0.75rem', color: '#8b5cf6', fontWeight: 'normal' }}
                                            >
                                                (clear)
                                            </span>
                                        </label>
                                        <input
                                            type="text"
                                            value={currentBranding.event_name}
                                            onChange={(e) => handleInputChange('event_name', e.target.value)}
                                            placeholder="Miss Universe 2026"
                                        />
                                    </div>

                                    <div className="form-group">
                                        <label>Event Logo</label>
                                        <div className="logo-upload-container">
                                            <div className="logo-preview-mini">
                                                {currentBranding.event_logo ? (
                                                    <img src={currentBranding.event_logo} alt="Logo Preview" />
                                                ) : (
                                                    <span>Empty</span>
                                                )}
                                            </div>
                                            <div className="logo-upload-actions">
                                                <input
                                                    type="file"
                                                    ref={fileInputRef}
                                                    onChange={handleFileChange}
                                                    accept="image/*"
                                                    style={{ display: 'none' }}
                                                />
                                                <button
                                                    type="button"
                                                    className="btn-upload-logo"
                                                    onClick={triggerFileUpload}
                                                    disabled={!isOnline}
                                                    style={!isOnline ? { opacity: 0.5, cursor: 'not-allowed', filter: 'grayscale(1)' } : {}}
                                                >
                                                    {!isOnline ? 'Network Required' : currentBranding.event_logo ? 'Change Logo' : 'Upload Local Logo'}
                                                </button>
                                                {currentBranding.event_logo && (
                                                    <button
                                                        type="button"
                                                        className="btn-remove-logo"
                                                        onClick={() => {
                                                            handleInputChange('event_logo', '');
                                                            if (fileInputRef.current) fileInputRef.current.value = '';
                                                        }}
                                                    >
                                                        Remove Photo / URL
                                                    </button>
                                                )}
                                                <span className="upload-hint">SVG, PNG, JPG (Max 2MB)</span>
                                            </div>
                                        </div>
                                        <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                                            <label style={{ fontSize: '0.75rem', opacity: 0.7, marginBottom: '5px', display: 'block' }}>Or use an external Image URL</label>
                                            <input
                                                type="text"
                                                value={currentBranding.event_logo && currentBranding.event_logo.startsWith('data:') ? '' : currentBranding.event_logo}
                                                onChange={(e) => handleInputChange('event_logo', e.target.value)}
                                                placeholder="https://example.com/logo.png"
                                                style={{ fontSize: '0.85rem', padding: '8px', background: 'rgba(0,0,0,0.2)' }}
                                            />
                                            {currentBranding.event_logo && currentBranding.event_logo.startsWith('data:') && (
                                                <small style={{ fontSize: '0.7rem', color: '#10b981', marginTop: '4px', display: 'block' }}>
                                                    ✓ Local photo is currently active. Entering a URL will replace it.
                                                </small>
                                            )}
                                        </div>
                                    </div>

                                    <div className="form-row">
                                        <div className="form-group half">
                                            <label>Projector Title</label>
                                            <input
                                                type="text"
                                                value={currentBranding.projector_title}
                                                onChange={(e) => handleInputChange('projector_title', e.target.value)}
                                                placeholder="Live Results"
                                            />
                                        </div>
                                        <div className="form-group half">
                                            <label>Projector Subtitle</label>
                                            <input
                                                type="text"
                                                value={currentBranding.projector_subtitle}
                                                onChange={(e) => handleInputChange('projector_subtitle', e.target.value)}
                                                placeholder="Sub-header"
                                            />
                                        </div>
                                    </div>

                                    <div className="form-group">
                                        <label>Footer Text</label>
                                        <input
                                            type="text"
                                            value={currentBranding.footer_text}
                                            onChange={(e) => handleInputChange('footer_text', e.target.value)}
                                            placeholder="Powered by..."
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="editor-actions">
                                {currentBranding.id && (
                                    <>
                                        {!currentBranding.is_active && (
                                            <button
                                                onClick={() => handleActivate(currentBranding.id)}
                                                className="btn-activate-editor"
                                                disabled={isSaving || !isOnline}
                                            >
                                                Make Active
                                            </button>
                                        )}
                                        <button
                                            onClick={() => handleDelete(currentBranding.id)}
                                            className="btn-delete-editor"
                                            disabled={isSaving || !isOnline}
                                        >
                                            Delete
                                        </button>
                                    </>
                                )}
                                <div style={{ flex: 1 }}>
                                    {!isOnline && (
                                        <span style={{ color: '#ef4444', fontSize: '0.8rem', fontWeight: '600' }}>
                                            ⚠️ Server Unreachable - Check Connection
                                        </span>
                                    )}
                                </div>
                                <button onClick={handleCancel} className="btn-secondary" disabled={isSaving}>
                                    Cancel
                                </button>
                                <button
                                    onClick={handleSave}
                                    className="btn-primary"
                                    disabled={isSaving || !isOnline}
                                    style={!isOnline ? { background: '#475569', cursor: 'not-allowed' } : {}}
                                >
                                    {isSaving ? 'Saving...' : 'Save Changes'}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="editor-empty-state">
                            <div className="empty-icon">🎨</div>
                            <h3>Pick a branding to customize</h3>
                            <p>Select a branding configuration from the sidebar to edit its settings, or create a new one.</p>
                            <button onClick={() => setEditMode(true)} className="btn-primary">
                                Create Brand Configuration
                            </button>
                        </div>
                    )}
                </main>
            </div>
        </div>
    );
}

export default BrandingManager;
