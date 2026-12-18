import React from 'react';
import { Menu, ChevronDown } from 'lucide-react';
import { Link, NavLink } from 'react-router';
import { COPY } from '../copy';
import { useAppStore } from '../lib/store';
import type { CurrencyCode } from '../../shared/types';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  isSearching?: boolean;
  onOpenMenu: () => void;
  onOpenScan: () => void;
}

const CURRENCIES: CurrencyCode[] = ['ZAR', 'USD', 'EUR', 'GBP', 'AUD'];

export const Header: React.FC<HeaderProps> = ({ isSearching = false, onOpenMenu, onOpenScan }) => {
  const currency = useAppStore((s) => s.currency);
  const setCurrency = useAppStore((s) => s.setCurrency);

  return (
    <header className="sticky top-0 z-40 h-16 bg-background/95 backdrop-blur-md border-b border-border">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="group flex min-h-[44px] items-center gap-2 whitespace-nowrap shrink-0"
          aria-label="VinylX-AI Home"
        >
          <span
            aria-hidden="true"
            className={`record-disc ${isSearching ? 'record-disc-spinning' : ''}`}
          />
          <span className="font-display text-xl font-bold tracking-tight">
            <span className="text-foreground">{COPY.brand.prefix}</span>
            <span className="text-primary">{COPY.brand.accent}</span>
          </span>
          <span className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-primary">
            {COPY.brand.tag}
          </span>
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden md:flex items-center gap-6 text-sm font-medium text-muted-foreground"
        >
          <NavLink
            to="/"
            className={({ isActive }) =>
              `min-h-[44px] flex items-center whitespace-nowrap shrink-0 transition-colors hover:text-foreground ${
                isActive ? 'text-foreground' : ''
              }`
            }
          >
            {COPY.nav.search}
          </NavLink>
          <button
            type="button"
            onClick={onOpenScan}
            className="min-h-[44px] flex items-center whitespace-nowrap shrink-0 transition-colors hover:text-foreground cursor-pointer"
          >
            {COPY.nav.scan}
          </button>
          <NavLink
            to="/saved"
            className={({ isActive }) =>
              `min-h-[44px] flex items-center whitespace-nowrap shrink-0 transition-colors hover:text-foreground ${
                isActive ? 'text-foreground' : ''
              }`
            }
          >
            {COPY.nav.saved}
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `min-h-[44px] flex items-center whitespace-nowrap shrink-0 transition-colors hover:text-foreground ${
                isActive ? 'text-foreground' : ''
              }`
            }
          >
            {COPY.nav.delivery}
          </NavLink>
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden sm:block">
            <PWAInstallButton compact />
          </div>

          <div className="relative">
            <label htmlFor="header-currency" className="sr-only">
              {COPY.settings.currencyLabel}
            </label>
            <select
              id="header-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value as CurrencyCode)}
              className="min-h-[44px] appearance-none rounded-lg border border-border bg-card/90 pl-3 pr-8 text-xs font-mono font-semibold text-foreground transition-colors hover:border-primary/50 cursor-pointer"
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code} className="bg-card text-foreground">
                  {code}
                </option>
              ))}
            </select>
            <ChevronDown
              aria-hidden="true"
              className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground"
            />
          </div>

          <button
            type="button"
            onClick={onOpenMenu}
            aria-label={COPY.nav.menu}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-border bg-card/90 text-foreground transition-colors hover:border-primary/50 cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>
    </header>
  );
};
