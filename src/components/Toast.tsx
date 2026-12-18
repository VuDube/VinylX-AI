import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { COPY } from '../copy';
import { useAppStore } from '../lib/store';

export const ToastStack: React.FC = () => {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  useEffect(() => {
    if (toasts.length === 0) return;
    const timer = setTimeout(() => {
      const oldest = toasts[0];
      if (oldest) dismissToast(oldest.id);
    }, 4000);
    return () => clearTimeout(timer);
  }, [toasts, dismissToast]);

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-18 left-4 right-4 z-50 flex flex-col gap-2 sm:top-auto sm:bottom-6 sm:left-auto sm:right-6 sm:w-80"
    >
      {toasts.map((toast) => {
        const borderClass =
          toast.tone === 'trust'
            ? 'border-trust/50'
            : toast.tone === 'error'
              ? 'border-destructive/60'
              : 'border-primary/50';
        return (
          <div
            key={toast.id}
            className={`flex items-center justify-between gap-3 rounded-lg border ${borderClass} bg-card px-4 py-3 text-sm text-foreground shadow-xl`}
          >
            <span>{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label={COPY.common.dismissAria}
              className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
