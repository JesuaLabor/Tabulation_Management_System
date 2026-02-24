import React, { useState, useEffect, useRef } from 'react';
import { adminAPI } from '../../services/api';
import './BrandingStyles.css';

function BrandingManager({ onBrandingUpdate }) {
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
        show_powered_by: true,
        projector_title: 'Live Results',
        projector_subtitle: '',
        footer_text: 'Powered by Pageant Tabulation System',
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
        setCurrentBranding(branding);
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
            show_powered_by: true,
            projector_title: 'Live Results',
            projector_subtitle: '',
            footer_text: 'Powered by Pageant Tabulation System',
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
                                <div className="nav-item-colors">
                                    <span style={{ backgroundColor: branding.primary_color }}></span>
                                    <span style={{ backgroundColor: branding.secondary_color }}></span>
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
                        + Create New Theme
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

                                {/* Color Scheme */}
                                <div className="editor-section">
                                    <h4>Color Scheme</h4>

                                    <div className="color-grid">
                                        <div className="form-group">
                                            <label>Primary</label>
                                            <div className="color-input-group">
                                                <input
                                                    type="color"
                                                    value={currentBranding.primary_color}
                                                    onChange={(e) => handleInputChange('primary_color', e.target.value)}
                                                />
                                                <input
                                                    type="text"
                                                    value={currentBranding.primary_color}
                                                    onChange={(e) => handleInputChange('primary_color', e.target.value)}
                                                />
                                            </div>
                                        </div>

                                        <div className="form-group">
                                            <label>Secondary</label>
                                            <div className="color-input-group">
                                                <input
                                                    type="color"
                                                    value={currentBranding.secondary_color}
                                                    onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                                                />
                                                <input
                                                    type="text"
                                                    value={currentBranding.secondary_color}
                                                    onChange={(e) => handleInputChange('secondary_color', e.target.value)}
                                                />
                                            </div>
                                        </div>

                                        <div className="form-group">
                                            <label>Accent</label>
                                            <div className="color-input-group">
                                                <input
                                                    type="color"
                                                    value={currentBranding.accent_color}
                                                    onChange={(e) => handleInputChange('accent_color', e.target.value)}
                                                />
                                                <input
                                                    type="text"
                                                    value={currentBranding.accent_color}
                                                    onChange={(e) => handleInputChange('accent_color', e.target.value)}
                                                />
                                            </div>
                                        </div>

                                        <div className="form-group">
                                            <label>Background</label>
                                            <div className="color-input-group">
                                                <input
                                                    type="color"
                                                    value={currentBranding.background_color}
                                                    onChange={(e) => handleInputChange('background_color', e.target.value)}
                                                />
                                                <input
                                                    type="text"
                                                    value={currentBranding.background_color}
                                                    onChange={(e) => handleInputChange('background_color', e.target.value)}
                                                />
                                            </div>
                                        </div>
                                    </div>

                                    <div className="form-group">
                                        <label>Font Family</label>
                                        <select
                                            value={currentBranding.font_family}
                                            onChange={(e) => handleInputChange('font_family', e.target.value)}
                                        >
                                            <option value="Inter, system-ui, sans-serif">Inter</option>
                                            <option value="Roboto, sans-serif">Roboto</option>
                                            <option value="Outfit, sans-serif">Outfit</option>
                                            <option value="Poppins, sans-serif">Poppins</option>
                                            <option value="Montserrat, sans-serif">Montserrat</option>
                                            <option value="Georgia, serif">Georgia</option>
                                        </select>
                                    </div>

                                    <div className="form-group checkbox-group">
                                        <label>
                                            <input
                                                type="checkbox"
                                                checked={currentBranding.show_powered_by}
                                                onChange={(e) => handleInputChange('show_powered_by', e.target.checked)}
                                            />
                                            Show Attribution in Footer
                                        </label>
                                    </div>
                                </div>
                            </div>

                            {/* Preview Window */}
                            <div className="branding-preview">
                                <h4>Live Preview</h4>
                                <div
                                    className="preview-box"
                                    style={{
                                        backgroundColor: currentBranding.background_color,
                                        color: currentBranding.text_color,
                                        fontFamily: currentBranding.font_family
                                    }}
                                >
                                    <div className="preview-header" style={{ background: `linear-gradient(135deg, ${currentBranding.primary_color}, ${currentBranding.secondary_color})` }}>
                                        {currentBranding.event_name || 'Event Title'}
                                    </div>
                                    <div className="preview-content">
                                        <div className="preview-button" style={{ backgroundColor: currentBranding.accent_color }}>
                                            Action Button
                                        </div>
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
