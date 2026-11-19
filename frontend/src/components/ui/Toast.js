import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { cx } from './Button';

const ToastContext = createContext(null);

const ICONS = { success: CheckCircle2, error: XCircle, warning: AlertTriangle, info: Info };
const DURATIONS = { success: 4000, info: 5000, warning: 6000, error: 8000 };
const MAX_VISIBLE = 4;

function ToastItem({ toast, onDismiss }) {
  const Icon = ICONS[toast.type];
  const timerRef = useRef(null);
  const remainingRef = useRef(toast.duration);
  const startedRef = useRef(0);
  const runningRef = useRef(false);

  const start = useCallback(() => {
    if (runningRef.current) return;
    runningRef.current = true;
    startedRef.current = Date.now();
    timerRef.current = setTimeout(() => onDismiss(toast.id), Math.max(remainingRef.current, 1000));
  }, [onDismiss, toast.id]);

  const pause = useCallback(() => {
    if (!runningRef.current) return;
    runningRef.current = false;
    clearTimeout(timerRef.current);
    remainingRef.current -= Date.now() - startedRef.current;
  }, []);

  useEffect(() => {
    start();
    return () => {
      runningRef.current = false;
      clearTimeout(timerRef.current);
    };
  }, [start]);

  return (
    <div
      className={cx('ui-toast', `ui-toast--${toast.type}`)}
      role={toast.type === 'error' ? 'alert' : 'status'}
      onMouseEnter={pause}
      onMouseLeave={start}
      onFocus={pause}
      onBlur={start}
    >
      <Icon size={18} className="ui-toast__icon" aria-hidden="true" />
      <div className="ui-toast__body">
        {toast.title && <p className="ui-toast__title">{toast.title}</p>}
        <p className="ui-toast__message">{toast.message}</p>
      </div>
      {toast.action && (
        <button
          type="button"
          className="ui-toast__action"
          onClick={() => {
            toast.action.onClick();
            onDismiss(toast.id);
          }}
        >
          {toast.action.label}
        </button>
      )}
      <button type="button" className="ui-toast__close" onClick={() => onDismiss(toast.id)} aria-label="Dismiss notification">
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const counter = useRef(0);

  const dismiss = useCallback((id) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  const push = useCallback((type, message, options = {}) => {
    counter.current += 1;
    const toast = {
      id: counter.current,
      type,
      message,
      title: options.title,
      action: options.action,
      duration: options.duration ?? DURATIONS[type],
    };
    setToasts((list) => [...list, toast].slice(-MAX_VISIBLE));
    return toast.id;
  }, []);

  const api = useMemo(
    () => ({
      success: (message, options) => push('success', message, options),
      error: (message, options) => push('error', message, options),
      warning: (message, options) => push('warning', message, options),
      info: (message, options) => push('info', message, options),
      dismiss,
    }),
    [push, dismiss],
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      {createPortal(
        <div className="ui-toast-region" aria-live="polite" aria-relevant="additions">
          {toasts.map((toast) => (
            <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </div>,
        document.body,
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const api = useContext(ToastContext);
  if (!api) throw new Error('useToast must be used inside ToastProvider');
  return api;
}
