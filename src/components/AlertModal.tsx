import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { db } from '../lib/db';
import { useAppStore } from '../lib/store';

interface AlertModalProps {
  open: boolean;
  defaultTitle: string;
  defaultQuery: string;
  onClose: () => void;
}

export const AlertModal: React.FC<AlertModalProps> = ({
  open,
  defaultTitle,
  defaultQuery,
  onClose,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const [maxZar, setMaxZar] = useState(1500);
  const [notifyLocal, setNotifyLocal] = useState(true);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await db.alerts.put({
      id: `alert-${Date.now()}`,
      query: defaultQuery,
      title: defaultTitle,
      maxZar,
      notifyLocal,
      active: true,
      createdAt: new Date().toISOString(),
    });
    pushToast('Restock alert saved to your browser.', 'trust');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="alert-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSave}
        className="w-full max-w-md rounded-lg border border-border bg-card p-6"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="alert-modal-title" className="font-display text-xl font-bold text-foreground">
            Save Restock Alert
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close alert modal"
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm font-medium text-foreground">{defaultTitle}</p>

        <div className="mt-4">
          <div className="flex justify-between text-xs">
            <label htmlFor="alert-max-zar" className="text-muted-foreground">
              Target maximum landed budget
            </label>
            <span className="font-mono font-semibold tabular-nums text-primary">R{maxZar}</span>
          </div>
          <input
            id="alert-max-zar"
            type="range"
            min={350}
            max={4500}
            step={50}
            value={maxZar}
            onChange={(e) => setMaxZar(Number(e.target.value))}
            className="mt-2 w-full accent-primary cursor-pointer"
          />
        </div>

        <label className="mt-4 flex min-h-[44px] items-center gap-3 text-sm text-foreground cursor-pointer">
          <input
            type="checkbox"
            checked={notifyLocal}
            onChange={(e) => setNotifyLocal(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          <span>Highlight price drops inside Saved Crate</span>
        </label>

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
          >
            Save Alert
          </button>
        </div>
      </form>
    </div>
  );
};
