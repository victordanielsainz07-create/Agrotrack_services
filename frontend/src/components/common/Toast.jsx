import { createContext, useCallback, useContext, useState } from 'react';

const ToastContext = createContext(() => {});

// Notificaciones tipo Toast: useToast()({ type: 'success' | 'error' | 'info', title, message })
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const notify = useCallback(
    ({ type = 'info', title, message, duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random()}`;
      setToasts((t) => [...t, { id, type, title, message }]);
      setTimeout(() => dismiss(id), duration);
    },
    [dismiss],
  );

  const styles = {
    success: 'border-agro-500 bg-agro-50 text-agro-900',
    error: 'border-red-500 bg-red-50 text-red-900',
    info: 'border-sky-500 bg-sky-50 text-sky-900',
  };
  const icons = { success: '✓', error: '!', info: 'i' };
  const iconBg = { success: 'bg-agro-600', error: 'bg-red-600', info: 'bg-sky-600' };

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[60] flex flex-col items-center gap-2 px-4 sm:inset-x-auto sm:right-4 sm:items-end" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} role="status" className={`pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-xl border-l-4 p-4 shadow-lg ${styles[t.type]}`}>
            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${iconBg[t.type]}`}>{icons[t.type]}</span>
            <div className="flex-1 text-sm">
              {t.title && <p className="font-semibold">{t.title}</p>}
              {t.message && <p className="mt-0.5 opacity-90">{t.message}</p>}
            </div>
            <button type="button" className="text-lg leading-none opacity-60 hover:opacity-100" aria-label="Cerrar" onClick={() => dismiss(t.id)}>×</button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
