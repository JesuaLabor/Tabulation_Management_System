import React, { useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton, cx } from './Button';
import { useFocusTrap, useScrollLock } from './useFocusTrap';

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  role = 'dialog',
  closeOnOverlay = true,
  hideClose = false,
  className,
}) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  useFocusTrap(ref, open, onClose);
  useScrollLock(open);

  if (!open) return null;

  return createPortal(
    <div
      className="ui-overlay"
      onMouseDown={(event) => {
        if (closeOnOverlay && event.target === event.currentTarget) onClose?.();
      }}
    >
      <div
        ref={ref}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cx('ui-dialog', `ui-dialog--${size}`, className)}
      >
        <div className="ui-dialog__header">
          <div>
            <h2 id={titleId} className="ui-dialog__title">{title}</h2>
            {description && <p id={descriptionId} className="ui-dialog__description">{description}</p>}
          </div>
          {!hideClose && <IconButton icon={X} label="Close" onClick={onClose} />}
        </div>
        <div className="ui-dialog__body">{children}</div>
        {footer && <div className="ui-dialog__footer">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
