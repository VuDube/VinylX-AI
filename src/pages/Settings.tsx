import React from 'react';
import type { CurrencyCode } from '../../shared/types';
import { COPY } from '../copy';
import { useAppStore, type ConditionFloor, type SaCity } from '../lib/store';

const CITIES: SaCity[] = ['Pretoria / Johannesburg', 'Cape Town', 'Durban'];
const CURRENCIES: CurrencyCode[] = ['ZAR', 'USD', 'EUR', 'GBP', 'AUD'];
const FLOORS: Array<{ value: ConditionFloor; label: string }> = [
  { value: 'ANY', label: COPY.results.conditionAny },
  { value: 'M', label: COPY.results.conditionMint },
  { value: 'NM', label: COPY.results.conditionNm },
  { value: 'VG+', label: COPY.results.conditionVgPlus },
  { value: 'VG', label: COPY.results.conditionVg },
];

export const Settings: React.FC = () => {
  const store = useAppStore();

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-foreground">{COPY.settings.title}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{COPY.settings.privacyNote}</p>

      <div className="mt-8 space-y-6 rounded-lg border border-border bg-card p-6">
        <div>
          <label htmlFor="pref-city" className="block text-sm font-medium text-foreground">
            {COPY.settings.cityLabel}
          </label>
          <select
            id="pref-city"
            value={store.city}
            onChange={(e) => store.setCity(e.target.value as SaCity)}
            className="mt-2 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 text-sm text-foreground cursor-pointer"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="pref-currency" className="block text-sm font-medium text-foreground">
              {COPY.settings.currencyLabel}
            </label>
            <select
              id="pref-currency"
              value={store.currency}
              onChange={(e) => store.setCurrency(e.target.value as CurrencyCode)}
              className="mt-2 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 font-mono text-sm text-foreground cursor-pointer"
            >
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="pref-floor" className="block text-sm font-medium text-foreground">
              {COPY.settings.gradeFloorLabel}
            </label>
            <select
              id="pref-floor"
              value={store.conditionFloor}
              onChange={(e) => store.setConditionFloor(e.target.value as ConditionFloor)}
              className="mt-2 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 text-sm text-foreground cursor-pointer"
            >
              {FLOORS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-4 border-t border-border pt-5">
          <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm font-medium text-foreground">
              {COPY.settings.vatToggleLabel}
            </span>
            <input
              type="checkbox"
              checked={store.includeVat}
              onChange={(e) => store.setIncludeVat(e.target.checked)}
              className="h-5 w-5 accent-primary"
            />
          </label>

          <div>
            <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
              <span className="text-sm font-medium text-foreground">
                {COPY.settings.dutyToggleLabel}
              </span>
              <input
                type="checkbox"
                checked={store.conservativeDuty}
                onChange={(e) => store.setConservativeDuty(e.target.checked)}
                className="h-5 w-5 accent-primary"
              />
            </label>
            <p className="text-xs text-muted-foreground">{COPY.settings.dutyToggleHelper}</p>
          </div>

          <div>
            <label htmlFor="pref-clearance" className="block text-sm font-medium text-foreground">
              {COPY.settings.clearanceLabel}
            </label>
            <input
              id="pref-clearance"
              type="number"
              min={0}
              max={1000}
              step={10}
              value={store.clearanceFeeZar}
              onChange={(e) => store.setClearanceFeeZar(Number(e.target.value))}
              className="mt-2 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 font-mono text-sm tabular-nums text-foreground"
            />
          </div>

          <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm font-medium text-foreground">
              {COPY.settings.forwarderToggleLabel}
            </span>
            <input
              type="checkbox"
              checked={store.showForwarders}
              onChange={(e) => store.setShowForwarders(e.target.checked)}
              className="h-5 w-5 accent-primary"
            />
          </label>

          <label className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer">
            <span className="text-sm font-medium text-foreground">
              {COPY.settings.offlineToggleLabel}
            </span>
            <input
              type="checkbox"
              checked={store.offlinePreview}
              onChange={(e) => store.setOfflinePreview(e.target.checked)}
              className="h-5 w-5 accent-primary"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
