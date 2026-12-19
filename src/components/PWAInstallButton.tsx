import React, { useRef, useState } from 'react';
import { Download } from 'lucide-react';
import { COPY } from '../copy';
import { useModalA11y } from '../lib/useModalA11y';
import { usePWAInstall } from '../lib/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useModalA11y(showIOSGuide, dialogRef, () => setShowIOSGuide(false));

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg border border-primary/40 bg-primary/15 px-3 text-xs font-semibold text-primary transition-colors hover:bg-primary/25 cursor-pointer ${
          compact ? '' : 'w-full justify-center'
        }`}
      >
        <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{COPY.nav.install}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:border-primary/50 cursor-pointer ${
            compact ? '' : 'w-full justify-center'
          }`}
        >
          <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{COPY.nav.install}</span>
        </button>

        {showIOSGuide && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={COPY.nav.install}
            className="fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-black/70 p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div
              ref={dialogRef}
              className="sheet-enter max-h-[90dvh] w-full max-w-sm overflow-y-auto overscroll-contain rounded-lg border border-border bg-card p-6 text-left"
            >
              <h3 className="font-display text-lg font-semibold text-foreground">
                {COPY.nav.iosInstallTitle}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {COPY.nav.iosInstallStep1}
                <br />
                {COPY.nav.iosInstallStep2}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 min-h-[44px] w-full rounded-md bg-primary text-sm font-semibold text-primary-foreground cursor-pointer"
              >
                {COPY.nav.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
