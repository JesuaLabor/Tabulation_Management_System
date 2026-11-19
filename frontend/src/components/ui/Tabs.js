import React, { useRef } from 'react';
import { cx } from './Button';

export function tabId(base, id) {
  return `${base}-tab-${id}`;
}

export function panelId(base, id) {
  return `${base}-panel-${id}`;
}

export function Tabs({ items, value, onChange, idBase, label, className }) {
  const listRef = useRef(null);

  const handleKeyDown = (event) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    event.preventDefault();
    const index = items.findIndex((item) => item.id === value);
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % items.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + items.length) % items.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = items.length - 1;
    onChange(items[next].id);
    const buttons = listRef.current?.querySelectorAll('[role="tab"]');
    buttons?.[next]?.focus();
  };

  return (
    <div ref={listRef} className={cx('ui-tabs', className)} role="tablist" aria-label={label} onKeyDown={handleKeyDown}>
      {items.map(({ id, label: itemLabel, icon: Icon, count, badge }) => {
        const selected = id === value;
        return (
          <button
            key={id}
            type="button"
            role="tab"
            id={tabId(idBase, id)}
            aria-selected={selected}
            aria-controls={panelId(idBase, id)}
            tabIndex={selected ? 0 : -1}
            className={cx('ui-tab', selected && 'is-selected')}
            onClick={() => onChange(id)}
          >
            {Icon && <Icon size={15} aria-hidden="true" />}
            <span>{itemLabel}</span>
            {count !== undefined && <span className="ui-tab__count">{count}</span>}
            {badge}
          </button>
        );
      })}
    </div>
  );
}

export function TabPanel({ idBase, id, children, className }) {
  return (
    <div role="tabpanel" id={panelId(idBase, id)} aria-labelledby={tabId(idBase, id)} className={className} tabIndex={0}>
      {children}
    </div>
  );
}

export function Segmented({ items, value, onChange, label, size = 'md', className }) {
  return (
    <div className={cx('ui-segmented', `ui-segmented--${size}`, className)} role="group" aria-label={label}>
      {items.map(({ id, label: itemLabel, icon: Icon, count, swatch, hideLabel }) => {
        const pressed = id === value;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={pressed}
            aria-label={hideLabel ? itemLabel : undefined}
            title={hideLabel ? itemLabel : undefined}
            className={cx('ui-segmented__item', pressed && 'is-selected')}
            onClick={() => onChange(id)}
          >
            {swatch && <span className="ui-swatch" style={{ '--swatch': swatch }} aria-hidden="true" />}
            {Icon && <Icon size={15} aria-hidden="true" />}
            {!hideLabel && <span>{itemLabel}</span>}
            {count !== undefined && <span className="ui-segmented__count">{count}</span>}
          </button>
        );
      })}
    </div>
  );
}
