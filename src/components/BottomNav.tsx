import React from 'react';
import { Bell, Heart, MapPin, ScanBarcode, Search } from 'lucide-react';
import { Link, useLocation } from 'react-router';
import { COPY } from '../copy';

interface BottomNavProps {
  onOpenScan: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ onOpenScan }) => {
  const location = useLocation();
  const isSearchActive =
    location.pathname === '/' ||
    location.pathname.startsWith('/search') ||
    location.pathname.startsWith('/record');
  const isAlertsActive = location.pathname === '/saved' && location.hash === '#alerts';
  const isSavedActive = location.pathname === '/saved' && !isAlertsActive;
  const isSettingsActive = location.pathname === '/settings';

  return (
    <nav
      aria-label={COPY.nav.mobileAria}
      className="fixed bottom-0 left-0 right-0 z-[var(--z-bottom-nav)] border-t border-border bg-card/95 backdrop-blur-md pb-[var(--safe-bottom)] md:hidden"
    >
      <div className="grid h-16 grid-cols-5 items-center px-1">
        <Link
          to="/"
          aria-current={isSearchActive ? 'page' : undefined}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            isSearchActive ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <Search className="h-5 w-5" />
          <span>{COPY.nav.search}</span>
        </Link>

        <Link
          to="/saved"
          aria-current={isSavedActive ? 'page' : undefined}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            isSavedActive ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <Heart className="h-5 w-5" />
          <span>{COPY.nav.saved}</span>
        </Link>

        <div className="flex justify-center">
          <button
            type="button"
            onClick={onOpenScan}
            aria-label={COPY.nav.scan}
            className="-mt-5 flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-black/40 transition-transform active:scale-95 cursor-pointer"
          >
            <ScanBarcode className="h-5 w-5" />
          </button>
        </div>

        <Link
          to="/saved#alerts"
          aria-current={isAlertsActive ? 'page' : undefined}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            isAlertsActive ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <Bell className="h-5 w-5" />
          <span>{COPY.nav.alerts}</span>
        </Link>

        <Link
          to="/settings"
          aria-current={isSettingsActive ? 'page' : undefined}
          className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
            isSettingsActive ? 'text-primary' : 'text-muted-foreground'
          }`}
        >
          <MapPin className="h-5 w-5" />
          <span>{COPY.nav.delivery.split(' ')[0]}</span>
        </Link>
      </div>
    </nav>
  );
};
