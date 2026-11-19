import React, { forwardRef } from 'react';
import { LoaderCircle } from 'lucide-react';

function cx(...parts) {
  return parts.filter(Boolean).join(' ');
}

export const Button = forwardRef(function Button(
  {
    variant = 'secondary',
    size = 'md',
    icon: Icon,
    iconRight: IconRight,
    loading = false,
    block = false,
    as: Component = 'button',
    className,
    children,
    disabled,
    type,
    ...rest
  },
  ref,
) {
  const iconSize = size === 'sm' ? 14 : 16;
  const nativeProps = Component === 'button' ? { type: type || 'button', disabled: disabled || loading } : {};
  return (
    <Component
      ref={ref}
      className={cx('ui-btn', `ui-btn--${variant}`, `ui-btn--${size}`, block && 'ui-btn--block', className)}
      aria-busy={loading || undefined}
      {...nativeProps}
      {...rest}
    >
      {loading ? (
        <LoaderCircle className="ui-spin" size={iconSize} aria-hidden="true" />
      ) : (
        Icon && <Icon size={iconSize} aria-hidden="true" />
      )}
      {children}
      {IconRight && <IconRight size={iconSize} aria-hidden="true" />}
    </Component>
  );
});

export const IconButton = forwardRef(function IconButton(
  { icon: Icon, label, variant = 'ghost', size = 'md', className, as: Component = 'button', type, tooltip = true, ...rest },
  ref,
) {
  const iconSize = size === 'sm' ? 15 : 18;
  const nativeProps = Component === 'button' ? { type: type || 'button' } : {};
  return (
    <Component
      ref={ref}
      className={cx('ui-icon-btn', `ui-icon-btn--${variant}`, `ui-icon-btn--${size}`, className)}
      aria-label={label}
      title={tooltip ? label : undefined}
      {...nativeProps}
      {...rest}
    >
      <Icon size={iconSize} aria-hidden="true" />
    </Component>
  );
});

export { cx };
