import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { Button } from './Button';
import { Dialog } from './Dialog';
import { Field, Input } from './Form';

const ConfirmContext = createContext(null);

export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null);
  const [typed, setTyped] = useState('');
  const resolverRef = useRef(null);

  const settle = useCallback((result) => {
    resolverRef.current?.(result);
    resolverRef.current = null;
    setRequest(null);
    setTyped('');
  }, []);

  const confirm = useCallback((options) => {
    resolverRef.current?.(false);
    return new Promise((resolve) => {
      resolverRef.current = resolve;
      setTyped('');
      setRequest({
        title: 'Are you sure?',
        confirmLabel: 'Confirm',
        cancelLabel: 'Cancel',
        tone: 'default',
        ...options,
      });
    });
  }, []);

  const blocked = Boolean(request?.requireText) && typed.trim() !== request.requireText.trim();
  const danger = request?.tone === 'danger';

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog
        open={Boolean(request)}
        onClose={() => settle(false)}
        title={request?.title}
        role="alertdialog"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => settle(false)} data-autofocus={danger && !request?.requireText ? true : undefined}>
              {request?.cancelLabel}
            </Button>
            <Button
              variant={danger ? 'danger' : 'primary'}
              onClick={() => settle(true)}
              disabled={blocked}
              data-autofocus={!danger ? true : undefined}
            >
              {request?.confirmLabel}
            </Button>
          </>
        }
      >
        {request?.message && <div className="ui-confirm__message">{request.message}</div>}
        {request?.requireText && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!blocked) settle(true);
            }}
          >
            <Field label={<>Type <strong>{request.requireText}</strong> to confirm</>}>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" data-autofocus />
            </Field>
          </form>
        )}
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}
