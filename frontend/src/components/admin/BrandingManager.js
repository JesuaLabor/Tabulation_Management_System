import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  CircleCheck,
  Ellipsis,
  Monitor,
  Palette,
  Plus,
  Smartphone,
  Trash2,
  Trophy,
  WifiOff,
  X,
} from 'lucide-react';
import { adminAPI } from '../../services/api';
import { DIVISION_PRESETS, getEffectiveDivisions } from '../../utils/divisionPresets';
import { isValidHex } from '../../utils/color';
import { errorMessage } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  ColorInput,
  ErrorState,
  Field,
  IconButton,
  Input,
  Menu,
  PageHeader,
  Segmented,
  Select,
  SkeletonList,
  TabPanel,
  Tabs,
  cx,
  useConfirm,
  useToast,
} from '../ui';
import { useAdmin, useLeaveGuard } from './AdminContext';
import { ImageDropzone } from './ImageDropzone';
import './admin.css';

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

// Mirrors the theme variables in index.css that the judge app switches between.
const THEMES = [
  { id: 'dark', label: 'Dark', bg: '#0B101E', card: '#13192B', text: '#F8FAFC', muted: '#94A3B8', accent: '#22c55e' },
  { id: 'light', label: 'Light', bg: '#FCFAF8', card: '#FFFFFF', text: '#1A1F2C', muted: '#64748B', accent: '#16a34a' },
  { id: 'royal', label: 'Royal', bg: '#12090C', card: '#1D1115', text: '#FCEEEF', muted: '#C9A9B0', accent: '#E11D48' },
  { id: 'midnight', label: 'Midnight', bg: '#000000', card: '#111111', text: '#F8FAFC', muted: '#94A3B8', accent: '#ec4899' },
  { id: 'emerald', label: 'Emerald', bg: '#064e3b', card: '#065f46', text: '#F8FAFC', muted: '#A7F3D0', accent: '#34d399' },
];

const FONTS = [
  { value: 'Inter, system-ui, sans-serif', label: 'Inter', note: 'Clean and highly legible' },
  { value: "'Playfair Display', Georgia, serif", label: 'Playfair Display', note: 'Elegant pageant serif' },
  { value: 'Outfit, system-ui, sans-serif', label: 'Outfit', note: 'Modern geometric' },
  { value: 'system-ui, -apple-system, sans-serif', label: 'System default', note: 'Matches each device' },
];

const COLOR_PRESETS = ['#8b5cf6', '#2563eb', '#0891b2', '#16a34a', '#d97706', '#dc2626', '#db2777', '#b8860b'];

const DIVISION_ICONS = [
  ['👑', 'Pageant'], ['👩', 'Female'], ['👨', 'Male'], ['🏆', 'Trophy'], ['🎓', 'Senior'], ['🧒', 'Junior'],
  ['💃', 'Dance'], ['🎤', 'Sing'], ['🎭', 'Drama'], ['🎨', 'Design'], ['🤖', 'AI'], ['💻', 'Code'],
  ['📱', 'Mobile'], ['⚡', 'FinTech'], ['🌍', 'Climate'], ['💡', 'Innovation'],
];

const TABS = [
  { id: 'identity', label: 'Identity' },
  { id: 'colours', label: 'Colours' },
  { id: 'typography', label: 'Typography' },
  { id: 'divisions', label: 'Divisions' },
];

function newDraft() {
  return {
    event_name: '',
    event_logo: '',
    report_logo: '',
    primary_color: '#8b5cf6',
    secondary_color: '#6366f1',
    accent_color: '#14b8a6',
    background_color: '#0f172a',
    text_color: '#ffffff',
    font_family: FONTS[0].value,
    theme: 'dark',
    show_powered_by: true,
    projector_title: 'Live Results',
    projector_subtitle: '',
    footer_text: 'Powered by ARIHU Tabulation Solutions',
    category_mode: 'both',
    divisions: getEffectiveDivisions({ category_mode: 'both' }),
    is_active: false,
  };
}

function fromBranding(branding) {
  return {
    ...branding,
    category_mode: branding.category_mode || 'both',
    divisions: getEffectiveDivisions(branding),
    theme: branding.theme || 'dark',
    font_family: branding.font_family || FONTS[0].value,
    primary_color: branding.primary_color || '#8b5cf6',
  };
}

function snapshot(draft) {
  return JSON.stringify(draft);
}

// Gold, silver, bronze — same as the real results page.
const MEDAL_COLORS = ['#f59e0b', '#94a3b8', '#b45309'];

function Preview({ draft }) {
  const [mode, setMode] = useState('results');
  const theme = THEMES.find((t) => t.id === draft.theme) || THEMES[0];
  const name = draft.event_name || 'Your event name';
  const logo = draft.event_logo ? <img src={draft.event_logo} alt="" /> : <Trophy size={18} aria-hidden="true" />;
  const sample = [
    { n: 7, name: 'Contestant seven', score: 92.4 },
    { n: 12, name: 'Contestant twelve', score: 89.1 },
    { n: 3, name: 'Contestant three', score: 86.8 },
  ];

  return (
    <Card className="adm-preview" aria-labelledby="branding-preview-title">
      <CardHeader
        id="branding-preview-title"
        title="Preview"
        description="Approximate look of the public screens."
        actions={
          <Segmented
            size="sm"
            label="Preview surface"
            value={mode}
            onChange={setMode}
            items={[
              { id: 'results', label: 'Results page', icon: Monitor, hideLabel: true },
              { id: 'judge', label: 'Judge app', icon: Smartphone, hideLabel: true },
            ]}
          />
        }
      />
      {mode === 'results' ? (
        <div className="adm-preview__stage" style={{ fontFamily: draft.font_family }} aria-hidden="true">
          <div className="adm-preview__stage-head">
            <span className="adm-preview__logo">{logo}</span>
            <div>
              <p className="adm-preview__title">{name}</p>
              <p className="adm-preview__subtitle">Official results</p>
            </div>
          </div>
          <ol className="adm-preview__rows">
            {sample.map((row, i) => (
              <li key={row.n}>
                <span
                  className="adm-preview__rank"
                  style={{ background: MEDAL_COLORS[i], color: '#09090b' }}
                >
                  {i + 1}
                </span>
                <span className="adm-preview__name">
                  {row.name}
                  <span>#{row.n}</span>
                </span>
                <span className="adm-preview__score">{row.score.toFixed(2)}</span>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <div
          className="adm-preview__phone"
          style={{ background: theme.bg, color: theme.text, fontFamily: draft.font_family }}
          aria-hidden="true"
        >
          <div className="adm-preview__phone-head" style={{ background: theme.card }}>
            <span className="adm-preview__logo">{logo}</span>
            <div>
              <p className="adm-preview__title">{name}</p>
              <p className="adm-preview__subtitle" style={{ color: theme.muted }}>
                {draft.projector_subtitle || 'Official Pageant Tabulation'}
              </p>
            </div>
          </div>
          <div className="adm-preview__phone-card" style={{ background: theme.card }}>
            <p className="adm-preview__phone-label" style={{ color: theme.muted }}>Stage presence</p>
            <div className="adm-preview__slider">
              <span style={{ width: '72%', background: theme.accent }} />
            </div>
            <div className="adm-preview__phone-row">
              <span style={{ color: theme.muted }}>Score</span>
              <strong>36 / 50</strong>
            </div>
          </div>
          <div className="adm-preview__phone-button" style={{ background: theme.accent }}>Submit scores</div>
        </div>
      )}
      <p className="adm-preview__note">
        {mode === 'results'
          ? 'The public results page uses the event name, logo and font. Top 3 always show gold, silver and bronze.'
          : `Judge app in the ${theme.label.toLowerCase()} theme. Shows event name, logo, subtitle and font.`}
      </p>
    </Card>
  );
}

function BrandingManager() {
  const { notifyBrandingChanged, refreshSetup } = useAdmin();
  const toast = useToast();
  const confirm = useConfirm();

  const [brandings, setBrandings] = useState([]);
  const [status, setStatus] = useState('loading');
  const [selectedId, setSelectedId] = useState(null);
  const [draft, setDraft] = useState(newDraft);
  const [saved, setSaved] = useState(() => snapshot(newDraft()));
  const [tab, setTab] = useState('identity');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [newDivName, setNewDivName] = useState('');
  const [newDivIcon, setNewDivIcon] = useState('🏆');
  const [newDivColor, setNewDivColor] = useState('#8b5cf6');

  const dirty = snapshot(draft) !== saved;
  const isNew = !draft.id;
  useLeaveGuard(dirty, 'Your branding changes haven’t been saved.');

  const select = useCallback((branding) => {
    const next = branding ? fromBranding(branding) : newDraft();
    setSelectedId(branding ? branding.id : 'new');
    setDraft(next);
    setSaved(snapshot(next));
    setErrors({});
  }, []);

  const load = useCallback(
    async () => {
      try {
        const response = await adminAPI.getAllBranding();
        const list = response.data || [];
        setBrandings(list);
        setStatus('ready');
        return list;
      } catch (error) {
        console.error('Error fetching brandings:', error);
        setStatus((current) => (current === 'ready' ? current : 'error'));
        return null;
      }
    },
    [],
  );

  useEffect(() => {
    load().then((list) => {
      if (!list) return;
      select(list.find((b) => b.is_active) || list[0] || null);
    });
  }, [load, select]);

  useEffect(() => {
    const online = () => setIsOnline(true);
    const offline = () => setIsOnline(false);
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  const guardDiscard = async () => {
    if (!dirty) return true;
    return confirm({
      title: 'Discard unsaved changes?',
      message: 'Your edits to this layout will be lost.',
      confirmLabel: 'Discard',
      cancelLabel: 'Keep editing',
      tone: 'danger',
    });
  };

  const switchTo = async (branding) => {
    if ((branding?.id || 'new') === selectedId) return;
    if (!(await guardDiscard())) return;
    select(branding);
    setTab('identity');
  };

  const set = (field, value) => {
    setDraft((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const divisions = getEffectiveDivisions(draft);

  const applyPreset = (preset) => {
    setDraft((current) => ({ ...current, category_mode: preset.category_mode, divisions: preset.divisions.map((d) => ({ ...d })) }));
  };

  const presetActive = (preset) =>
    draft.category_mode === preset.category_mode &&
    JSON.stringify(divisions.map((d) => d.id)) === JSON.stringify(preset.divisions.map((d) => d.id));

  const addDivision = (event) => {
    event.preventDefault();
    const name = newDivName.trim();
    if (!name) return;
    const baseId = name.toLowerCase().replace(/[^a-z0-9]/g, '_').slice(0, 24) || `div_${Date.now()}`;
    let id = baseId;
    let n = 2;
    while (divisions.some((d) => d.id === id)) {
      id = `${baseId}_${n}`;
      n += 1;
    }
    setDraft((current) => ({
      ...current,
      category_mode: 'custom',
      divisions: [...getEffectiveDivisions(current), { id, name, icon: newDivIcon, color: isValidHex(newDivColor) ? newDivColor : '#8b5cf6', description: '' }],
    }));
    setNewDivName('');
  };

  const removeDivision = (id) => {
    if (divisions.length <= 1) {
      toast.warning('Keep at least one division.');
      return;
    }
    const updated = divisions.filter((d) => d.id !== id);
    const mode =
      updated.length === 1 ? (updated[0].id === 'female' ? 'female_only' : updated[0].id === 'male' ? 'male_only' : 'custom') : 'custom';
    setDraft((current) => ({ ...current, category_mode: mode, divisions: updated }));
  };

  const handleSave = async () => {
    const nextErrors = {};
    if (!draft.event_name.trim()) nextErrors.event_name = 'Enter the event name.';
    if (!isValidHex(draft.primary_color)) nextErrors.primary_color = 'Use a hex colour such as #8b5cf6.';
    setErrors(nextErrors);
    if (nextErrors.event_name) {
      setTab('identity');
      return;
    }
    if (nextErrors.primary_color) {
      setTab('colours');
      return;
    }
    if (!isOnline) {
      toast.error('You’re offline. Reconnect to save branding.');
      return;
    }

    await persist(false);
  };

  // releaseRounds is set when the admin has agreed to open rounds limited to a removed division.
  const persist = async (releaseRounds) => {
    const payload = { ...draft, event_name: draft.event_name.trim() };
    setSaving(true);
    try {
      let id = draft.id;
      if (id) {
        await adminAPI.updateBranding(id, payload, { releaseRounds });
      } else {
        const response = await adminAPI.createBranding(payload);
        id = response.data?.id;
      }
      const list = await load();
      const fresh = list?.find((b) => b.id === id);
      if (fresh) select(fresh);
      else {
        const next = id ? { ...payload, id } : payload;
        setDraft(next);
        setSaved(snapshot(next));
        setSelectedId(id || 'new');
      }
      toast.success(isNew ? `Created “${payload.event_name}”.` : 'Branding saved.');
      notifyBrandingChanged();
      refreshSetup();
    } catch (error) {
      const inUse = error?.response?.data;
      // Only rounds are in the way: name them and offer to open them. Contestants have to be
      // moved by hand, so that case keeps the plain message.
      if (!releaseRounds && inUse?.code === 'division_in_use' && !inUse.contestants && inUse.rounds?.length) {
        setSaving(false);
        const ok = await confirm({
          title: `Remove the ${inUse.division} division?`,
          message: `${inUse.rounds.length === 1 ? 'This round is' : `These ${inUse.rounds.length} rounds are`} limited to ${inUse.division}: ${inUse.rounds.join(', ')}. ${inUse.rounds.length === 1 ? 'It' : 'They'} will be open to every division instead. Contestants and scores are not changed.`,
          confirmLabel: 'Open rounds and save',
          cancelLabel: 'Keep division',
        });
        if (ok) await persist(true);
        return;
      }
      toast.error(await errorMessage(error, 'Could not save branding.'));
    } finally {
      setSaving(false);
    }
  };

  const handleDiscard = () => {
    setDraft(JSON.parse(saved));
    setErrors({});
  };

  const handleActivate = async () => {
    if (!draft.id) return;
    try {
      await adminAPI.activateBranding(draft.id);
      const list = await load();
      const fresh = list?.find((b) => b.id === draft.id);
      if (fresh) select(fresh);
      toast.success(`“${draft.event_name}” is now the active layout.`);
      notifyBrandingChanged();
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not activate this layout.'));
    }
  };

  const handleDelete = async () => {
    if (!draft.id) return;
    const ok = await confirm({
      title: `Delete “${draft.event_name}”?`,
      message: draft.is_active
        ? 'This is the active layout. Public screens and the judge app fall back to default branding until you activate another one.'
        : 'This layout will be removed. This can’t be undone.',
      confirmLabel: 'Delete layout',
      tone: 'danger',
      requireText: draft.is_active ? draft.event_name : undefined,
    });
    if (!ok) return;
    try {
      await adminAPI.deleteBranding(draft.id);
      toast.success('Layout deleted.');
      const list = await load();
      if (list) select(list.find((b) => b.is_active) || list[0] || null);
      notifyBrandingChanged();
      refreshSetup();
    } catch (error) {
      toast.error(await errorMessage(error, 'Could not delete this layout.'));
    }
  };

  const fontOptions = useMemo(
    () => (FONTS.some((f) => f.value === draft.font_family) ? FONTS : [...FONTS, { value: draft.font_family, label: 'Custom', note: draft.font_family }]),
    [draft.font_family],
  );

  const current = brandings.find((b) => b.id === draft.id);
  const layoutLabel = isNew ? 'New layout' : current?.event_name || draft.event_name || 'Untitled';

  return (
    <div className="adm-section adm-branding">
      <PageHeader
        title="Branding"
        description="How your event looks in the judge app, on public screens and in reports. Only the active layout is used."
        actions={
          status === 'ready' && (
            <>
              <Menu
                align="end"
                label="Saved layouts"
                trigger={
                  <Button iconRight={ChevronDown} icon={Palette}>
                    <span className="adm-truncate">{layoutLabel}</span>
                  </Button>
                }
                items={[
                  { type: 'label', label: 'Saved layouts' },
                  ...brandings.map((b) => ({
                    id: b.id,
                    label: b.event_name || 'Untitled',
                    hint: b.is_active ? 'Active' : undefined,
                    checked: b.id === draft.id,
                    onSelect: () => switchTo(b),
                  })),
                  { type: 'separator' },
                  { id: 'new', label: 'New layout', icon: Plus, onSelect: () => switchTo(null) },
                ]}
              />
              {!isNew && !draft.is_active && (
                <Button
                  variant="primary"
                  icon={CircleCheck}
                  onClick={handleActivate}
                  disabled={dirty || !isOnline}
                  title={dirty ? 'Save your changes before activating' : undefined}
                >
                  Make active
                </Button>
              )}
              {!isNew && (
                <Menu
                  label="Layout actions"
                  trigger={<IconButton icon={Ellipsis} label="Layout actions" variant="secondary" />}
                  items={[{ id: 'delete', label: 'Delete layout', icon: Trash2, tone: 'danger', onSelect: handleDelete }]}
                />
              )}
            </>
          )
        }
      />

      {status === 'loading' ? (
        <SkeletonList rows={4} height={88} />
      ) : status === 'error' ? (
        <ErrorState onRetry={() => { setStatus('loading'); load().then((list) => list && select(list.find((b) => b.is_active) || list[0] || null)); }} />
      ) : (
        <>
          {!isOnline && (
            <div className="adm-callout adm-callout--danger" role="status">
              <WifiOff size={16} aria-hidden="true" />
              <span>You’re offline. You can keep editing, but saving is paused until the connection returns.</span>
            </div>
          )}

          <div className="adm-branding__status">
            {isNew ? (
              <Badge tone="info">Not saved yet</Badge>
            ) : draft.is_active ? (
              <Badge tone="success" icon={Check}>Active layout</Badge>
            ) : (
              <Badge tone="neutral">Inactive layout</Badge>
            )}
            {brandings.length === 0 && <span className="adm-muted">Create your first layout to brand the event.</span>}
          </div>

          <div className="adm-branding__layout">
            <Card className="adm-branding__editor" padded={false}>
              <Tabs items={TABS} value={tab} onChange={setTab} idBase="branding" label="Branding settings" className="adm-branding__tabs" />

              {tab === 'identity' && (
                <TabPanel idBase="branding" id="identity" className="adm-branding__panel">
                  <div className="adm-form">
                    <Field label="Event name" required error={errors.event_name} hint="Shown on the projector, judge app, results page and reports.">
                      <Input value={draft.event_name} onChange={(e) => set('event_name', e.target.value)} placeholder="e.g. Miss Universe 2026" />
                    </Field>
                    <div className="ui-field">
                      <span className="ui-field__label">Logo</span>
                      <ImageDropzone
                        label="Logo"
                        shape="logo"
                        value={draft.event_logo}
                        onChange={(value) => set('event_logo', value)}
                        maxBytes={MAX_LOGO_BYTES}
                        hint="PNG or JPG up to 2 MB. Transparent backgrounds work best."
                        onError={(message) => toast.error(message)}
                        onWarning={(message) => toast.warning(message)}
                        disabled={!isOnline}
                      />
                    </div>
                    <Field label="Logo URL" hint="Optional. Paste a link instead of uploading a file.">
                      <Input
                        type="url"
                        value={draft.event_logo?.startsWith('data:') ? '' : draft.event_logo || ''}
                        onChange={(e) => set('event_logo', e.target.value)}
                        placeholder="https://"
                      />
                    </Field>
                    <div className="ui-field">
                      <span className="ui-field__label">Report logo</span>
                      <ImageDropzone
                        label="Report logo"
                        shape="logo"
                        surface="paper"
                        rasterOnly
                        value={draft.report_logo}
                        onChange={(value) => set('report_logo', value)}
                        maxBytes={MAX_LOGO_BYTES}
                        hint="Printed at the top of PDF reports. PNG or JPG up to 2 MB on a white background. Leave empty to use the logo above."
                        onError={(message) => toast.error(message)}
                        disabled={!isOnline}
                      />
                    </div>
                    <Field label="Subtitle" hint="Shown under the event name in the judge app.">
                      <Input
                        value={draft.projector_subtitle || ''}
                        onChange={(e) => set('projector_subtitle', e.target.value)}
                        placeholder="Official Pageant Tabulation"
                      />
                    </Field>
                  </div>
                </TabPanel>
              )}

              {tab === 'colours' && (
                <TabPanel idBase="branding" id="colours" className="adm-branding__panel">
                  <div className="adm-form">
                    <Field
                      label="Primary colour"
                      error={errors.primary_color}
                      hint="Accent for the admin console and the public results page."
                    >
                      <ColorInput value={draft.primary_color} onChange={(value) => set('primary_color', value)} />
                    </Field>
                    <div className="adm-swatch-row" role="group" aria-label="Suggested colours">
                      {COLOR_PRESETS.map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className={cx('adm-swatch-btn', draft.primary_color?.toLowerCase() === hex && 'is-selected')}
                          style={{ '--swatch': hex }}
                          onClick={() => set('primary_color', hex)}
                          aria-label={`Use ${hex}`}
                          aria-pressed={draft.primary_color?.toLowerCase() === hex}
                        />
                      ))}
                    </div>

                    <fieldset className="adm-fieldset">
                      <legend className="ui-field__label">Judge app theme</legend>
                      <div className="adm-theme-grid">
                        {THEMES.map((theme) => (
                          <label key={theme.id} className={cx('adm-theme-option', draft.theme === theme.id && 'is-checked')}>
                            <input
                              type="radio"
                              name="branding-theme"
                              value={theme.id}
                              checked={draft.theme === theme.id}
                              onChange={() => set('theme', theme.id)}
                            />
                            <span className="adm-theme-option__swatch" style={{ background: theme.bg }} aria-hidden="true">
                              <span style={{ background: theme.card }} />
                              <span style={{ background: theme.accent }} />
                            </span>
                            <span className="adm-theme-option__label">{theme.label}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  </div>
                </TabPanel>
              )}

              {tab === 'typography' && (
                <TabPanel idBase="branding" id="typography" className="adm-branding__panel">
                  <fieldset className="adm-fieldset">
                    <legend className="ui-field__label">Font</legend>
                    <p className="ui-field__hint adm-fieldset__hint">Used in the judge app and on the public results page.</p>
                    <div className="adm-font-list">
                      {fontOptions.map((font) => (
                        <label key={font.value} className={cx('adm-font-option', draft.font_family === font.value && 'is-checked')}>
                          <input
                            type="radio"
                            name="branding-font"
                            value={font.value}
                            checked={draft.font_family === font.value}
                            onChange={() => set('font_family', font.value)}
                          />
                          <span className="adm-font-option__sample" style={{ fontFamily: font.value }}>
                            {draft.event_name || 'Aa Bb Cc 123'}
                          </span>
                          <span className="adm-font-option__meta">
                            <strong>{font.label}</strong> · {font.note}
                          </span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                </TabPanel>
              )}

              {tab === 'divisions' && (
                <TabPanel idBase="branding" id="divisions" className="adm-branding__panel">
                  <div className="adm-form">
                    <div>
                      <p className="ui-field__label">Start from a preset</p>
                      <div className="adm-preset-grid">
                        {DIVISION_PRESETS.map((preset) => {
                          const active = presetActive(preset);
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              className={cx('adm-preset', active && 'is-selected')}
                              onClick={() => applyPreset(preset)}
                              aria-pressed={active}
                            >
                              <span className="adm-preset__name">{preset.name}</span>
                              <span className="adm-preset__desc">{preset.description}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="ui-field__label">
                        Divisions <span className="adm-muted">· {divisions.length}</span>
                      </p>
                      <ul className="adm-division-list">
                        {divisions.map((d) => (
                          <li key={d.id} className="adm-division-item">
                            <span className="ui-swatch adm-division-item__swatch" style={{ '--swatch': d.color }} aria-hidden="true" />
                            <span className="adm-division-item__icon" aria-hidden="true">{d.icon || '🏆'}</span>
                            <span className="adm-division-item__text">
                              <span className="adm-division-item__name">{d.name}</span>
                              <span className="adm-division-item__sub">{d.description || `ID: ${d.id}`}</span>
                            </span>
                            {divisions.length > 1 && (
                              <IconButton icon={X} label={`Remove ${d.name}`} size="sm" variant="danger" onClick={() => removeDivision(d.id)} />
                            )}
                          </li>
                        ))}
                      </ul>
                    </div>

                    <form className="adm-add-division" onSubmit={addDivision}>
                      <p className="ui-field__label">Add a division</p>
                      <div className="adm-add-division__row">
                        <div className="adm-add-division__icon">
                          <label htmlFor="new-division-icon" className="ui-sr-only">Icon</label>
                          <Select id="new-division-icon" value={newDivIcon} onChange={(e) => setNewDivIcon(e.target.value)}>
                            {DIVISION_ICONS.map(([icon, label]) => (
                              <option key={icon} value={icon}>{icon} {label}</option>
                            ))}
                          </Select>
                        </div>
                        <div className="adm-add-division__name">
                          <label htmlFor="new-division-name" className="ui-sr-only">Division name</label>
                          <Input id="new-division-name" value={newDivName} onChange={(e) => setNewDivName(e.target.value)} placeholder="e.g. Solo dance" />
                        </div>
                        <div className="adm-add-division__color">
                          <label htmlFor="new-division-color" className="ui-sr-only">Colour</label>
                          <ColorInput id="new-division-color" value={newDivColor} onChange={setNewDivColor} />
                        </div>
                        <Button type="submit" icon={Plus} disabled={!newDivName.trim()}>Add</Button>
                      </div>
                      <p className="ui-field__hint">Contestants are filtered and ranked separately per division.</p>
                    </form>
                  </div>
                </TabPanel>
              )}
            </Card>

            <div className="adm-branding__aside">
              <Preview draft={draft} />
            </div>
          </div>

          {(dirty || isNew) && (
            <div className="adm-savebar" role="region" aria-label="Unsaved changes">
              <span className="adm-savebar__text">
                <span className="adm-savebar__dot" aria-hidden="true" />
                {isNew ? 'This layout hasn’t been saved yet.' : 'You have unsaved changes.'}
              </span>
              {dirty && !isNew && (
                <Button variant="ghost" onClick={handleDiscard} disabled={saving}>
                  Discard
                </Button>
              )}
              {isNew && brandings.length > 0 && (
                <Button variant="ghost" onClick={() => switchTo(brandings.find((b) => b.is_active) || brandings[0])} disabled={saving}>
                  Cancel
                </Button>
              )}
              <Button variant="primary" onClick={handleSave} loading={saving} disabled={!isOnline}>
                {isNew ? 'Create layout' : 'Save changes'}
              </Button>
            </div>
          )}

        </>
      )}
    </div>
  );
}

export default BrandingManager;
