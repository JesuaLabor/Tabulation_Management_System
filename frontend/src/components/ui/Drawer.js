import React, { useCallback, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { IconButton, cx } from './Button';
import { useConfirm } from './Confirm';
import { useFocusTrap, useScrollLock } from './useFocusTrap';

export function Drawer({ open, onClose, title, description, children, footer, dirty = false, size = 'md', className }) {
  const ref = useRef(null);
  const titleId = useId();
  const descriptionId = useId();
  const confirm = useConfirm();

  const requestClose = useCallback(async () => {
    if (dirty) {
      const discard = await confirm({
        title: 'Discard unsaved changes?',
        message: 'The changes you made in this form will be lost.',
        confirmLabel: 'Discard',
        cancelLabel: 'Keep editing',
        tone: 'danger',
      });
      if (!discard) return;
    }
    onClose();
  }, [dirty, confirm, onClose]);

  useFocusTrap(ref, open, requestClose);
  useScrollLock(open);

  if (!open) return null;

  return createPortal(
    <div
      className="ui-overlay ui-overlay--drawer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) requestClose();
      }}
    >
      <aside
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descriptionId : undefined}
        tabIndex={-1}
        className={cx('ui-drawer', `ui-drawer--${size}`, className)}
      >
        <div className="ui-drawer__header">
          <div>
            <h2 id={titleId} className="ui-drawer__title">{title}</h2>
            {description && <p id={descriptionId} className="ui-drawer__description">{description}</p>}
          </div>
          <IconButton icon={X} label="Close panel" onClick={requestClose} />
        </div>
        <div className="ui-drawer__body">{children}</div>
        {footer && <div className="ui-drawer__footer">{typeof footer === 'function' ? footer(requestClose) : footer}</div>}
      </aside>
    </div>,
    document.body,
  );
}
