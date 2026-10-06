import React, { useState, useEffect, useRef } from 'react';
import { adminAPI } from '../../services/api';
import './BrandingStyles.css';

function BrandingManager({ onBrandingUpdate, showConfirm }) {
    const [brandings, setBrandings] = useState([]);
    const [activeBranding, setActiveBranding] = useState(null);
    const [editMode, setEditMode] = useState(false);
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
                await adminAPI.createBranding(currentBranding);
            }

            alert('Branding saved successfully!');
            setEditMode(false);
            fetchBrandings();
            resetForm();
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
            category_mode: branding.category_mode || 'both'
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
            is_active: false
        });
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
                                {/* Event Division / Category Mode */}
                                <div className="editor-section division-mode-section">
                                    <div className="section-title-with-badge">
                                        <h4>Event Division Mode</h4>
                                        <span className="mode-pill-active">
                                            {currentBranding.category_mode === 'female_only' ? '👩 Female Only' :
                                             currentBranding.category_mode === 'male_only' ? '👨 Male Only' :
                                             '👑 Dual Category'}
                                        </span>
                                    </div>
                                    <p className="division-mode-desc">
                                        Choose whether this pageant features both male and female contestants or is dedicated to a single division.
                                    </p>

                                    <div className="division-mode-selector">
                                        <div 
                                            className={`division-card ${(!currentBranding.category_mode || currentBranding.category_mode === 'both') ? 'selected' : ''}`}
                                            onClick={() => handleInputChange('category_mode', 'both')}
                                        >
                                            <div className="division-card-icon">👑</div>
                                            <div className="division-card-content">
                                                <div className="division-card-title">Dual Category (Male & Female)</div>
                                                <div className="division-card-subtitle">Separate Male and Female divisions with independent rankings, cuts, and reports.</div>
                                            </div>
                                            <div className="division-radio-circle">
                                                {(!currentBranding.category_mode || currentBranding.category_mode === 'both') && <div className="radio-inner" />}
                                            </div>
                                        </div>

                                        <div 
                                            className={`division-card ${currentBranding.category_mode === 'female_only' ? 'selected' : ''}`}
                                            onClick={() => handleInputChange('category_mode', 'female_only')}
                                        >
                                            <div className="division-card-icon">👩</div>
                                            <div className="division-card-content">
                                                <div className="division-card-title">Female Only</div>
                                                <div className="division-card-subtitle">Exclusively female contestants (e.g. Miss Universe). Gender selectors are hidden.</div>
                                            </div>
                                            <div className="division-radio-circle">
                                                {currentBranding.category_mode === 'female_only' && <div className="radio-inner" />}
                                            </div>
                                        </div>

                                        <div 
                                            className={`division-card ${currentBranding.category_mode === 'male_only' ? 'selected' : ''}`}
                                            onClick={() => handleInputChange('category_mode', 'male_only')}
                                        >
                                            <div className="division-card-icon">👨</div>
                                            <div className="division-card-content">
                                                <div className="division-card-title">Male Only</div>
                                                <div className="division-card-subtitle">Exclusively male contestants (e.g. Mister World). Gender selectors are hidden.</div>
                                            </div>
                                            <div className="division-radio-circle">
                                                {currentBranding.category_mode === 'male_only' && <div className="radio-inner" />}
                                            </div>
                                        </div>
                                    </div>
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
