import React, { createContext, useCallback, useContext, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X } from 'lucide-react';
import { useOptionalI18n } from '../../i18n/I18nContext';

export interface ToastMessage {
  id: string;
  tone: 'success' | 'error' | 'info';
  text: string;
}

interface ToastContextValue {
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const { t } = useOptionalI18n();
  const reduceMotion = useReducedMotion();
  const canAnimate = reduceMotion === false;
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev, { id, tone, text }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        aria-atomic="false"
        className="fixed bottom-4 end-4 z-[var(--z-toast)] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0"
      >
        <AnimatePresence initial={false}>
          {toasts.map((toast) => {
          const borderCls =
            toast.tone === 'error'
              ? 'border-[var(--error)]/60 text-[var(--error-text)]'
              : toast.tone === 'info'
                ? 'border-[var(--info)]/60 text-[var(--info-text)]'
                : 'border-[var(--accent)]/60 text-[var(--accent-text)]';
          return (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: canAnimate ? 8 : 0 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: canAnimate ? -4 : 0 }}
              transition={{ duration: canAnimate ? 0.18 : 0, ease: [0.23, 1, 0.32, 1] }}
              className={`pointer-events-auto flex items-center justify-between gap-3 rounded-xl border bg-[var(--surface-secondary)] px-4 py-3 text-sm shadow-[var(--shadow-popover)] ${borderCls}`}
            >
              <span className="text-[var(--foreground)]">{toast.text}</span>
              <button
                type="button"
                onClick={() => dismiss(toast.id)}
                aria-label={t('common.close')}
                className="text-[var(--muted-foreground)] hover:text-[var(--foreground)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </motion.div>
          );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
