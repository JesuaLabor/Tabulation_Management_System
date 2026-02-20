import React, { useState, useEffect } from 'react';
import { adminAPI } from '../../services/api';
import './BrandingStyles.css';

function BrandingManager() {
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

    useEffect(() => {
        fetchBrandings();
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
        } catch (error) {
            alert('Error saving branding: ' + error.message);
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

    return (
        <div className="branding-manager">
            <div className="branding-header">
                <div>
                    <h2>🎨 Branding & Customization</h2>
                    <p>Customize the look and feel for your event</p>
                </div>
                {!editMode && (
                    <button onClick={() => setEditMode(true)} className="btn-primary">
                        + New Branding
                    </button>
                )}
            </div>

            {editMode ? (
                <div className="branding-editor">
                    <h3>{currentBranding.id ? 'Edit Branding' : 'Create New Branding'}</h3>

                    <div className="editor-grid">
                        {/* Event Information */}
                        <div className="editor-section">
                            <h4>Event Information</h4>

                            <div className="form-group">
                                <label>Event Name *</label>
                                <input
                                    type="text"
                                    value={currentBranding.event_name}
                                    onChange={(e) => handleInputChange('event_name', e.target.value)}
                                    placeholder="Miss Universe 2026"
                                />
                            </div>

                            <div className="form-group">
                                <label>Event Logo URL</label>
                                <input
                                    type="text"
                                    value={currentBranding.event_logo}
                                    onChange={(e) => handleInputChange('event_logo', e.target.value)}
                                    placeholder="https://example.com/logo.png"
                                />
                            </div>

                            <div className="form-group">
                                <label>Projector Title</label>
                                <input
                                    type="text"
                                    value={currentBranding.projector_title}
                                    onChange={(e) => handleInputChange('projector_title', e.target.value)}
                                    placeholder="Live Results"
                                />
                            </div>

                            <div className="form-group">
                                <label>Projector Subtitle</label>
                                <input
                                    type="text"
                                    value={currentBranding.projector_subtitle}
                                    onChange={(e) => handleInputChange('projector_subtitle', e.target.value)}
                                    placeholder="Optional subtitle"
                                />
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
                                    <label>Primary Color</label>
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
                                            placeholder="#8b5cf6"
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label>Secondary Color</label>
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
                                            placeholder="#6366f1"
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label>Accent Color</label>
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
                                            placeholder="#14b8a6"
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label>Background Color</label>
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
                                            placeholder="#0f172a"
                                        />
                                    </div>
                                </div>

                                <div className="form-group">
                                    <label>Text Color</label>
                                    <div className="color-input-group">
                                        <input
                                            type="color"
                                            value={currentBranding.text_color}
                                            onChange={(e) => handleInputChange('text_color', e.target.value)}
                                        />
                                        <input
                                            type="text"
                                            value={currentBranding.text_color}
                                            onChange={(e) => handleInputChange('text_color', e.target.value)}
                                            placeholder="#ffffff"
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
                                    <option value="'Times New Roman', serif">Times New Roman</option>
                                </select>
                            </div>

                            <div className="form-group checkbox-group">
                                <label>
                                    <input
                                        type="checkbox"
                                        checked={currentBranding.show_powered_by}
                                        onChange={(e) => handleInputChange('show_powered_by', e.target.checked)}
                                    />
                                    Show "Powered By" Attribution
                                </label>
                            </div>
                        </div>
                    </div>

                    {/* Preview */}
                    <div className="branding-preview">
                        <h4>Preview</h4>
                        <div
                            className="preview-box"
                            style={{
                                backgroundColor: currentBranding.background_color,
                                color: currentBranding.text_color,
                                fontFamily: currentBranding.font_family
                            }}
                        >
                            <div className="preview-header" style={{ background: `linear-gradient(135deg, ${currentBranding.primary_color}, ${currentBranding.secondary_color})` }}>
                                {currentBranding.event_name || 'Event Name'}
                            </div>
                            <div className="preview-content">
                                <div className="preview-button" style={{ backgroundColor: currentBranding.accent_color }}>
                                    Sample Button
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="editor-actions">
                        <button onClick={handleCancel} className="btn-secondary">
                            Cancel
                        </button>
                        <button onClick={handleSave} className="btn-primary">
                            Save Branding
                        </button>
                    </div>
                </div>
            ) : (
                <div className="branding-list">
                    {brandings.length === 0 ? (
                        <div className="empty-state">
                            <p>No branding configurations yet. Create one to get started!</p>
                        </div>
                    ) : (
                        <div className="branding-cards">
                            {brandings.map(branding => (
                                <div key={branding.id} className={`branding-card ${branding.is_active ? 'active' : ''}`}>
                                    <div className="card-header">
                                        <h3>{branding.event_name}</h3>
                                        {branding.is_active && <span className="active-badge">Active</span>}
                                    </div>

                                    <div className="card-colors">
                                        <div className="color-swatch" style={{ backgroundColor: branding.primary_color }} title="Primary"></div>
                                        <div className="color-swatch" style={{ backgroundColor: branding.secondary_color }} title="Secondary"></div>
                                        <div className="color-swatch" style={{ backgroundColor: branding.accent_color }} title="Accent"></div>
                                    </div>

                                    <div className="card-info">
                                        <p><strong>Projector Title:</strong> {branding.projector_title}</p>
                                        <p><strong>Font:</strong> {branding.font_family.split(',')[0]}</p>
                                    </div>

                                    <div className="card-actions">
                                        <button onClick={() => handleEdit(branding)} className="btn-edit">
                                            Edit
                                        </button>
                                        {!branding.is_active && (
                                            <button onClick={() => handleActivate(branding.id)} className="btn-activate">
                                                Activate
                                            </button>
                                        )}
                                        <button onClick={() => handleDelete(branding.id)} className="btn-delete">
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

export default BrandingManager;
