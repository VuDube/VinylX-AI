import React from 'react';
import { Bell, Heart, MapPin, ScanBarcode, Search } from 'lucide-react';
import { NavLink } from 'react-router';
import { COPY } from '../copy';

interface BottomNavProps {
  onOpenScan: () => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({ onOpenScan }) => {
  return (
    <nav
      aria-label={COPY.nav.mobileAria}
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-border bg-card/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <div className="grid grid-cols-5 items-center h-16 px-1">
        <NavLink
          to="/"
          className={({ isActive }) =>
            `flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-primary' : 'text-muted-foreground'
            }`
          }
        >
          <Search className="h-5 w-5" />
          <span>{COPY.nav.search}</span>
        </NavLink>

        <NavLink
          to="/saved"
          className={({ isActive }) =>
            `flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-primary' : 'text-muted-foreground'
            }`
          }
        >
          <Heart className="h-5 w-5" />
          <span>{COPY.nav.saved}</span>
        </NavLink>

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

        <NavLink
          to="/saved#alerts"
          className={({ isActive }) =>
            `flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-primary' : 'text-muted-foreground'
            }`
          }
        >
          <Bell className="h-5 w-5" />
          <span>{COPY.nav.alerts}</span>
        </NavLink>

        <NavLink
          to="/settings"
          className={({ isActive }) =>
            `flex min-h-[44px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              isActive ? 'text-primary' : 'text-muted-foreground'
            }`
          }
        >
          <MapPin className="h-5 w-5" />
          <span>{COPY.nav.delivery.split(' ')[0]}</span>
        </NavLink>
      </div>
    </nav>
  );
};
