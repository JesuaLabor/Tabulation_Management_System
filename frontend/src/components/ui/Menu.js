import React, { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';
import { cx } from './Button';

const GAP = 6;
const EDGE = 8;

export function Menu({ trigger, items, align = 'end', label, className }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const menuRef = useRef(null);
  const triggerRef = useRef(null);
  const menuId = useId();

  const close = useCallback((restoreFocus = true) => {
    setOpen(false);
    setPosition(null);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const itemNodes = () => Array.from(menuRef.current?.querySelectorAll('[role^="menuitem"]:not([disabled])') || []);

  // Popover renders in a portal so table scroll containers can't clip it; place it against the viewport.
  useLayoutEffect(() => {
    if (!open || !triggerRef.current || !menuRef.current) return;
    const anchor = triggerRef.current.getBoundingClientRect();
    const menu = menuRef.current.getBoundingClientRect();
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    let top = anchor.bottom + GAP;
    if (top + menu.height > viewportHeight - EDGE && anchor.top - GAP - menu.height > EDGE) {
      top = anchor.top - GAP - menu.height;
    }
    let left = align === 'end' ? anchor.right - menu.width : anchor.left;
    left = Math.min(Math.max(EDGE, left), viewportWidth - menu.width - EDGE);
    setPosition({ top, left });
  }, [open, align]);

  useEffect(() => {
    if (open && position) itemNodes()[0]?.focus({ preventScroll: true });
  }, [open, position]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointerDown = (event) => {
      if (triggerRef.current?.contains(event.target) || menuRef.current?.contains(event.target)) return;
      close(false);
    };
    const onViewportChange = (event) => {
      if (menuRef.current?.contains(event.target)) return;
      close(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('resize', onViewportChange);
    window.addEventListener('scroll', onViewportChange, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('resize', onViewportChange);
      window.removeEventListener('scroll', onViewportChange, true);
    };
  }, [open, close]);

  const onKeyDown = (event) => {
    const nodes = itemNodes();
    const index = nodes.indexOf(document.activeElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      nodes[(index + 1) % nodes.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      nodes[(index - 1 + nodes.length) % nodes.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      nodes[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      nodes[nodes.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      event.preventDefault();
      close();
    }
  };

  const triggerElement = cloneElement(trigger, {
    ref: triggerRef,
    'aria-haspopup': 'menu',
    'aria-expanded': open,
    'aria-controls': open ? menuId : undefined,
    onClick: (event) => {
      trigger.props.onClick?.(event);
      if (open) close(false);
      else setOpen(true);
    },
    onKeyDown: (event) => {
      trigger.props.onKeyDown?.(event);
      if (event.key === 'ArrowDown' && !open) {
        event.preventDefault();
        setOpen(true);
      }
    },
  });

  return (
    <span className={cx('ui-menu', className)}>
      {triggerElement}
      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            className="ui-menu__popover"
            style={position ? { top: position.top, left: position.left } : { top: 0, left: 0, visibility: 'hidden' }}
            onKeyDown={onKeyDown}
          >
            {items.map((item, index) => {
              if (item.type === 'separator') return <div key={`sep-${index}`} className="ui-menu__separator" role="separator" />;
              if (item.type === 'label') return <div key={`label-${index}`} className="ui-menu__label">{item.label}</div>;
              const Icon = item.icon;
              const checkable = item.checked !== undefined;
              return (
                <button
                  key={item.id}
                  type="button"
                  role={checkable ? 'menuitemradio' : 'menuitem'}
                  aria-checked={checkable ? item.checked : undefined}
                  tabIndex={-1}
                  disabled={item.disabled}
                  className={cx('ui-menu__item', item.tone === 'danger' && 'is-danger')}
                  onClick={() => {
                    close();
                    item.onSelect?.();
                  }}
                >
                  {Icon && <Icon size={15} aria-hidden="true" />}
                  <span className="ui-menu__item-label">{item.label}</span>
                  {item.hint && <span className="ui-menu__hint">{item.hint}</span>}
                  {checkable && item.checked && <Check size={15} className="ui-menu__check" aria-hidden="true" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </span>
  );
}
