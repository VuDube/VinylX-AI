import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { COPY } from '../copy';
import { checkPushSupport, createPriceAlert, registerWebPushForAlerts } from '../lib/alerts';
import { useAppStore } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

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
  const [enablePush, setEnablePush] = useState(false);
  const [pushConfig, setPushConfig] = useState<{
    enabled: boolean;
    vapidPublicKey: string | null;
  }>({ enabled: false, vapidPublicKey: null });

  const formRef = useRef<HTMLFormElement>(null);
  useModalA11y(open, formRef, onClose);

  useEffect(() => {
    if (!open) return;
    checkPushSupport()
      .then(setPushConfig)
      .catch(() => undefined);
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const saved = await createPriceAlert({
      query: defaultQuery,
      title: defaultTitle,
      maxZar,
      notifyLocal,
    });
    if (enablePush && pushConfig.enabled && pushConfig.vapidPublicKey) {
      await registerWebPushForAlerts(pushConfig.vapidPublicKey, [saved.id]).catch(() => undefined);
    }
    pushToast(COPY.alertsModal.savedToast, 'trust');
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
        ref={formRef}
        onSubmit={handleSave}
        className="w-full max-w-md rounded-lg border border-border bg-card p-6"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="alert-modal-title" className="font-display text-xl font-bold text-foreground">
            {COPY.alertsModal.title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.alertsModal.closeAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mt-3 text-sm font-medium text-foreground">{defaultTitle}</p>

        <div className="mt-4">
          <div className="flex justify-between text-xs">
            <label htmlFor="alert-max-zar" className="text-muted-foreground">
              {COPY.alertsModal.budgetLabel}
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
          <span>{COPY.alertsModal.highlightLabel}</span>
        </label>

        {pushConfig.enabled && (
          <label className="mt-2 flex min-h-[44px] items-center gap-3 text-sm text-foreground cursor-pointer">
            <input
              type="checkbox"
              checked={enablePush}
              onChange={(e) => setEnablePush(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            <span>{COPY.alertsModal.pushLabel}</span>
          </label>
        )}

        <div className="mt-6 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground cursor-pointer"
          >
            {COPY.alertsModal.cancel}
          </button>
          <button
            type="submit"
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground cursor-pointer"
          >
            {COPY.alertsModal.save}
          </button>
        </div>
      </form>
    </div>
  );
};
