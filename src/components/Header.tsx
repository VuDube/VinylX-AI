import React from 'react';
import { ChevronDown, Menu } from 'lucide-react';
import { Link, NavLink, useLocation } from 'react-router';
import type { CurrencyCode } from '../../shared/types';
import { COPY } from '../copy';
import { useAppStore } from '../lib/store';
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
  const location = useLocation();
  const isSearchArea =
    location.pathname === '/' ||
    location.pathname.startsWith('/search') ||
    location.pathname.startsWith('/record');

  return (
    <header className="sticky top-0 z-[var(--z-header)] h-16 border-b border-border bg-background/95 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          to="/"
          className="group flex min-h-[44px] min-w-[44px] shrink-0 items-center gap-2 whitespace-nowrap"
        >
          <span
            aria-hidden="true"
            className={`record-disc ${isSearching ? 'record-disc-spinning' : ''}`}
          />
          <span aria-hidden="true" className="font-display text-xl font-bold tracking-tight">
            <span className="text-foreground">{COPY.brand.prefix}</span>
            <span className="text-primary">{COPY.brand.accent}</span>
          </span>
          <span
            aria-hidden="true"
            className="rounded border border-primary/30 bg-primary/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-widest text-primary"
          >
            {COPY.brand.tag}
          </span>
          <span className="sr-only">{COPY.brand.homeAria}</span>
        </Link>

        <nav
          aria-label={COPY.nav.primaryAria}
          className="hidden items-center gap-4 text-sm font-medium text-muted-foreground md:flex"
        >
          <Link
            to="/"
            aria-current={isSearchArea ? 'page' : undefined}
            className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center px-1.5 whitespace-nowrap transition-colors hover:text-foreground ${
              isSearchArea ? 'text-foreground underline decoration-primary decoration-2 underline-offset-8' : ''
            }`}
          >
            {COPY.nav.search}
          </Link>
          <button
            type="button"
            onClick={onOpenScan}
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center px-1.5 whitespace-nowrap transition-colors hover:text-foreground cursor-pointer"
          >
            {COPY.nav.scan}
          </button>
          <NavLink
            to="/saved"
            className={({ isActive }) =>
              `flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center px-1.5 whitespace-nowrap transition-colors hover:text-foreground ${
                isActive ? 'text-foreground' : ''
              }`
            }
          >
            {COPY.nav.saved}
          </NavLink>
          <NavLink
            to="/settings"
            className={({ isActive }) =>
              `flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center px-1.5 whitespace-nowrap transition-colors hover:text-foreground ${
                isActive ? 'text-foreground' : ''
              }`
            }
          >
            {COPY.nav.delivery}
          </NavLink>
        </nav>

        <div className="flex shrink-0 items-center gap-2">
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
              className="min-h-[44px] appearance-none rounded-lg border border-border bg-card/90 pl-3 pr-8 font-mono text-xs font-semibold text-foreground transition-colors hover:border-primary/50 cursor-pointer"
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
