import React, { cloneElement, forwardRef, isValidElement, useId } from 'react';
import { ChevronDown, Search, X } from 'lucide-react';
import { cx } from './Button';
import { isValidHex } from '../../utils/color';

export function Field({ label, hint, error, required, children, id, className, labelAction }) {
  const autoId = useId();
  const fieldId = id || autoId;
  const hintId = hint && !error ? `${fieldId}-hint` : undefined;
  const errorId = error ? `${fieldId}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;

  const control = isValidElement(children)
    ? cloneElement(children, {
        id: children.props.id || fieldId,
        'aria-describedby': describedBy,
        'aria-invalid': error ? true : undefined,
        required: children.props.required ?? required,
      })
    : children;

  return (
    <div className={cx('ui-field', error && 'has-error', className)}>
      {label && (
        <div className="ui-field__label-row">
          <label htmlFor={fieldId} className="ui-field__label">
            {label}
            {required && <span className="ui-field__required" aria-hidden="true">*</span>}
          </label>
          {labelAction}
        </div>
      )}
      {control}
      {hintId && <p id={hintId} className="ui-field__hint">{hint}</p>}
      {errorId && <p id={errorId} className="ui-field__error" role="alert">{error}</p>}
    </div>
  );
}

export const Input = forwardRef(function Input({ prefix, suffix, className, ...rest }, ref) {
  if (!prefix && !suffix) return <input ref={ref} className={cx('ui-input', className)} {...rest} />;
  return (
    <div className={cx('ui-input-group', className)}>
      {prefix && <span className="ui-input-group__addon" aria-hidden="true">{prefix}</span>}
      <input ref={ref} className="ui-input" {...rest} />
      {suffix && <span className="ui-input-group__addon" aria-hidden="true">{suffix}</span>}
    </div>
  );
});

export const Select = forwardRef(function Select({ className, children, ...rest }, ref) {
  return (
    <div className={cx('ui-select', className)}>
      <select ref={ref} {...rest}>{children}</select>
      <ChevronDown className="ui-select__chevron" size={16} aria-hidden="true" />
    </div>
  );
});

export const Textarea = forwardRef(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} className={cx('ui-input', 'ui-textarea', className)} {...rest} />;
});

export function Checkbox({ label, className, ...rest }) {
  return (
    <label className={cx('ui-check', className)}>
      <input type="checkbox" {...rest} />
      {label && <span>{label}</span>}
    </label>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search', label = 'Search', className, ...rest }) {
  return (
    <div className={cx('ui-search', className)}>
      <Search className="ui-search__icon" size={16} aria-hidden="true" />
      <input
        type="search"
        className="ui-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={label}
        {...rest}
      />
      {value && (
        <button type="button" className="ui-search__clear" onClick={() => onChange('')} aria-label="Clear search">
          <X size={14} aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

export function ColorInput({ value, onChange, id, ...rest }) {
  const safe = isValidHex(value) ? (value.startsWith('#') ? value : `#${value}`) : '#000000';
  return (
    <div className="ui-color-input">
      <input
        type="color"
        value={safe.length === 4 ? `#${safe[1]}${safe[1]}${safe[2]}${safe[2]}${safe[3]}${safe[3]}` : safe}
        onChange={(e) => onChange(e.target.value)}
        aria-label="Pick colour"
        tabIndex={-1}
      />
      <input
        id={id}
        className="ui-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        spellCheck={false}
        maxLength={7}
        {...rest}
      />
    </div>
  );
}
