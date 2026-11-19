import React from 'react';
import { AlertTriangle, CheckCircle2, LoaderCircle, RefreshCw, XCircle } from 'lucide-react';
import { Button, cx } from './Button';

export function Badge({ tone = 'neutral', icon: Icon, dot = false, children, className, title }) {
  return (
    <span className={cx('ui-badge', `ui-badge--${tone}`, className)} title={title}>
      {dot && <span className="ui-badge__dot" aria-hidden="true" />}
      {Icon && <Icon size={12} aria-hidden="true" />}
      {children}
    </span>
  );
}

export function DivisionBadge({ division, className }) {
  if (!division) return null;
  return (
    <span className={cx('ui-badge', 'ui-badge--neutral', 'ui-division-badge', className)}>
      <span className="ui-swatch" style={{ '--swatch': division.color }} aria-hidden="true" />
      {division.icon && <span aria-hidden="true">{division.icon}</span>}
      {division.name}
    </span>
  );
}

export function Spinner({ size = 18, label = 'Loading' }) {
  return (
    <span className="ui-spinner" role="status">
      <LoaderCircle className="ui-spin" size={size} aria-hidden="true" />
      <span className="ui-sr-only">{label}</span>
    </span>
  );
}

export function Skeleton({ width = '100%', height = 14, radius, className }) {
  return (
    <span
      className={cx('ui-skeleton', className)}
      style={{ width, height, borderRadius: radius }}
      aria-hidden="true"
    />
  );
}

export function SkeletonList({ rows = 5, height = 44 }) {
  return (
    <div className="ui-skeleton-list" role="status" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <Skeleton key={i} height={height} radius={10} />
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description, action, compact = false, className }) {
  return (
    <div className={cx('ui-empty', compact && 'ui-empty--compact', className)}>
      {Icon && (
        <div className="ui-empty__icon" aria-hidden="true">
          <Icon size={compact ? 18 : 22} />
        </div>
      )}
      <p className="ui-empty__title">{title}</p>
      {description && <p className="ui-empty__description">{description}</p>}
      {action && <div className="ui-empty__action">{action}</div>}
    </div>
  );
}

export function ErrorState({ title = "Couldn't load this data", description, onRetry, compact }) {
  return (
    <EmptyState
      icon={XCircle}
      title={title}
      description={description || 'Check that the server is running, then try again.'}
      compact={compact}
      className="ui-empty--error"
      action={onRetry && <Button size="sm" icon={RefreshCw} onClick={onRetry}>Retry</Button>}
    />
  );
}

function meterTone(value, target, tone) {
  if (tone) return tone;
  if (target === undefined) return 'accent';
  if (Math.abs(value - target) < 0.05) return 'success';
  if (value > target) return 'danger';
  return 'warning';
}

export function Meter({ value, max = 100, target, label, valueText, tone, size = 'md', className }) {
  const safe = Number.isFinite(value) ? value : 0;
  const pct = Math.max(0, Math.min(100, (safe / (max || 1)) * 100));
  const resolved = meterTone(safe, target, tone);
  const StatusIcon = resolved === 'success' ? CheckCircle2 : resolved === 'danger' || resolved === 'warning' ? AlertTriangle : null;
  const text = valueText ?? `${Math.round(safe * 10) / 10}${max === 100 ? '%' : ` / ${max}`}`;
  return (
    <div className={cx('ui-meter', `ui-meter--${resolved}`, `ui-meter--${size}`, className)}>
      {label !== undefined && (
        <div className="ui-meter__row">
          <span className="ui-meter__label">{label}</span>
          <span className="ui-meter__value">
            {target !== undefined && StatusIcon && <StatusIcon size={13} aria-hidden="true" />}
            {text}
          </span>
        </div>
      )}
      <div
        className="ui-meter__track"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={Math.round(safe * 10) / 10}
        aria-valuetext={text}
        aria-label={typeof label === 'string' ? label : undefined}
      >
        <div className="ui-meter__fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function StatTile({ label, value, hint, icon: Icon, tone = 'neutral' }) {
  return (
    <div className={cx('ui-stat', `ui-stat--${tone}`)}>
      <div className="ui-stat__top">
        <span className="ui-stat__label">{label}</span>
        {Icon && <Icon size={16} className="ui-stat__icon" aria-hidden="true" />}
      </div>
      <div className="ui-stat__value">{value}</div>
      {hint && <div className="ui-stat__hint">{hint}</div>}
    </div>
  );
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Avatar({ name, src, size = 36, square = false, className }) {
  return (
    <span
      className={cx('ui-avatar', square && 'ui-avatar--square', className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      {src ? <img src={src} alt="" /> : initials(name)}
    </span>
  );
}

export function LiveDot({ status }) {
  return <span className={cx('ui-live-dot', `ui-live-dot--${status}`)} aria-hidden="true" />;
}
