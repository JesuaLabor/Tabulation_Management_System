import { createContext, useContext, useEffect, useRef } from 'react';

export const AdminContext = createContext(null);

export function useAdmin() {
  const value = useContext(AdminContext);
  if (!value) throw new Error('useAdmin must be used inside the admin workspace');
  return value;
}

// Calls handler(type, data) for every server-sent event while the component is mounted.
export function useLiveEvents(handler) {
  const { subscribeLive } = useAdmin();
  const handlerRef = useRef(handler);
  handlerRef.current = handler;
  useEffect(() => subscribeLive((type, data) => handlerRef.current(type, data)), [subscribeLive]);
}

// Warns before leaving the section (sidebar navigation or closing the tab) while `active`.
export function useLeaveGuard(active, message) {
  const { setLeaveGuard } = useAdmin();
  useEffect(() => {
    if (!active) return undefined;
    setLeaveGuard(message);
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      setLeaveGuard(null);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, [active, message, setLeaveGuard]);
}
