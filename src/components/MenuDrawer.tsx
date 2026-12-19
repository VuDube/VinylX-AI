import React, { useRef } from 'react';
import { Bell, BookOpen, Heart, MapPin, ScanBarcode, Search, X } from 'lucide-react';
import { useNavigate } from 'react-router';
import { COPY } from '../copy';
import { useModalA11y } from '../lib/useModalA11y';
import { PWAInstallButton } from './PWAInstallButton';

interface MenuDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenScan: () => void;
  onOpenGrades: () => void;
}

export const MenuDrawer: React.FC<MenuDrawerProps> = ({
  open,
  onClose,
  onOpenScan,
  onOpenGrades,
}) => {
  const navigate = useNavigate();
  const panelRef = useRef<HTMLDivElement>(null);

  useModalA11y(open, panelRef, onClose);

  if (!open) return null;

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <div
      className="fixed inset-0 z-[var(--z-modal)] flex justify-end bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={COPY.nav.menuAria}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        className="drawer-enter flex h-[100dvh] w-full max-w-xs flex-col justify-between overflow-y-auto overscroll-contain border-l border-border bg-card px-6 pt-[calc(1.5rem+var(--safe-top))] pb-[calc(1.5rem+var(--safe-bottom))]"
      >
        <div>
          <div className="flex items-center justify-between border-b border-border pb-4">
            <span className="font-display text-lg font-bold text-foreground">
              {COPY.brand.prefix}
              <span className="text-primary">{COPY.brand.accent}</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label={COPY.nav.closeMenuAria}
              className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-1">
            <button
              type="button"
              onClick={() => go('/')}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <Search className="h-4 w-4 text-primary" />
              <span>{COPY.nav.search}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScan();
              }}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <ScanBarcode className="h-4 w-4 text-primary" />
              <span>{COPY.nav.scan}</span>
            </button>
            <button
              type="button"
              onClick={() => go('/saved')}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <Heart className="h-4 w-4 text-primary" />
              <span>{COPY.nav.saved}</span>
            </button>
            <button
              type="button"
              onClick={() => go('/saved#alerts')}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <Bell className="h-4 w-4 text-primary" />
              <span>{COPY.nav.alerts}</span>
            </button>
            <button
              type="button"
              onClick={() => go('/settings')}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <MapPin className="h-4 w-4 text-primary" />
              <span>{COPY.nav.delivery}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenGrades();
              }}
              className="flex min-h-[44px] w-full items-center gap-3 rounded-md px-3 text-sm font-medium text-foreground hover:bg-secondary cursor-pointer"
            >
              <BookOpen className="h-4 w-4 text-primary" />
              <span>{COPY.nav.grades}</span>
            </button>
          </div>
        </div>

        <div className="space-y-3 border-t border-border pt-4">
          <PWAInstallButton />
          <p className="text-xs text-muted-foreground">{COPY.settings.privacyNote}</p>
        </div>
      </div>
    </div>
  );
};
