import React, { useEffect, useRef, useState } from 'react';
import { Download, RotateCcw, Trash2 } from 'lucide-react';
import type { CurrencyCode } from '../../shared/types';
import { COPY } from '../copy';
import type { DownloadProgress, OfflineModelStatus } from '../lib/ai-worker';
import { isNeuralSceneOcrConfigured } from '../lib/ocr';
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

const DEFAULT_PREFS = {
  city: 'Pretoria / Johannesburg' as SaCity,
  currency: 'ZAR' as CurrencyCode,
  conditionFloor: 'ANY' as ConditionFloor,
  includeVat: true,
  conservativeDuty: false,
  clearanceFeeZar: 150,
  showForwarders: true,
  offlinePreview: false,
  offlineHelperEnabled: false,
  neuralOcrEnabled: false,
};

interface SwitchRowProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  helper?: string;
}

const SwitchRow: React.FC<SwitchRowProps> = ({ id, label, checked, onChange, helper }) => (
  <div>
    <label
      htmlFor={id}
      className="flex min-h-[44px] items-center justify-between gap-4 cursor-pointer"
    >
      <span className="text-sm font-medium text-foreground">{label}</span>
      <span className="relative inline-flex shrink-0 items-center">
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={checked}
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 z-10 h-full w-full cursor-pointer opacity-0"
        />
        <span
          aria-hidden="true"
          className="h-7 w-12 rounded-full border border-border bg-secondary transition-colors peer-checked:border-primary peer-checked:bg-primary peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-1 h-5 w-5 rounded-full bg-foreground shadow transition-transform peer-checked:translate-x-5 peer-checked:bg-primary-foreground"
        />
      </span>
    </label>
    {helper && <p className="mt-1 text-xs text-muted-foreground">{helper}</p>}
  </div>
);

export const Settings: React.FC = () => {
  const store = useAppStore();
  const [clearanceDraft, setClearanceDraft] = useState<string | null>(null);
  const [modelStatus, setModelStatus] = useState<OfflineModelStatus | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<DownloadProgress | null>(null);
  const [modelMessage, setModelMessage] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    void import('../lib/ai-worker').then(async (mod) => {
      const status = await mod.getOfflineModelStatus();
      if (active) setModelStatus(status);
    });
    return () => {
      active = false;
      abortRef.current?.abort();
    };
  }, []);

  const handleClearanceChange = (raw: string) => {
    setClearanceDraft(raw);
    if (raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed >= 0 && parsed <= 1000) {
      store.setClearanceFeeZar(Math.round(parsed));
    }
  };

  const handleClearanceBlur = () => {
    if (clearanceDraft !== null) {
      const parsed = Number(clearanceDraft);
      if (clearanceDraft.trim() === '' || !Number.isFinite(parsed)) {
        store.setClearanceFeeZar(0);
      } else {
        store.setClearanceFeeZar(Math.max(0, Math.min(1000, Math.round(parsed))));
      }
      setClearanceDraft(null);
    }
  };

  const handleDownloadOfflineFiles = async () => {
    if (downloading) return;
    setModelMessage(null);
    setDownloading(true);
    setProgress(null);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const mod = await import('../lib/ai-worker');
      const res = await mod.downloadOfflineModels((p) => setProgress(p), controller.signal);
      const nextStatus = await mod.getOfflineModelStatus();
      setModelStatus(nextStatus);
      if (res.ok) {
        store.setOfflineHelperEnabled(true);
        store.pushToast(COPY.settings.offlineHelperSavedToast, 'trust');
      } else if (res.reason === 'unavailable') {
        setModelMessage(COPY.settings.offlineHelperUnavailable);
      } else if (res.reason === 'unsupported') {
        setModelMessage(COPY.settings.offlineHelperUnsupported);
      } else if (res.reason === 'integrity') {
        setModelMessage(COPY.settings.offlineHelperIntegrityError);
      } else if (res.reason === 'network') {
        setModelMessage(COPY.settings.offlineHelperNetworkError);
      }
    } finally {
      abortRef.current = null;
      setDownloading(false);
      setProgress(null);
    }
  };

  const handleCancelDownload = () => {
    abortRef.current?.abort();
  };

  const handleRemoveOfflineFiles = async () => {
    const mod = await import('../lib/ai-worker');
    await mod.clearOfflineModels();
    store.setOfflineHelperEnabled(false);
    setModelStatus(await mod.getOfflineModelStatus());
    setModelMessage(null);
    store.pushToast(COPY.settings.offlineHelperRemovedToast, 'gold');
  };

  const handleResetDefaults = () => {
    store.setCity(DEFAULT_PREFS.city);
    store.setCurrency(DEFAULT_PREFS.currency);
    store.setConditionFloor(DEFAULT_PREFS.conditionFloor);
    store.setIncludeVat(DEFAULT_PREFS.includeVat);
    store.setConservativeDuty(DEFAULT_PREFS.conservativeDuty);
    store.setClearanceFeeZar(DEFAULT_PREFS.clearanceFeeZar);
    store.setShowForwarders(DEFAULT_PREFS.showForwarders);
    store.setOfflinePreview(DEFAULT_PREFS.offlinePreview);
    store.setOfflineHelperEnabled(DEFAULT_PREFS.offlineHelperEnabled);
    store.setNeuralOcrEnabled(DEFAULT_PREFS.neuralOcrEnabled);
    setClearanceDraft(null);
    store.pushToast(COPY.settings.resetToast, 'gold');
  };

  const progressPct =
    progress && progress.totalBytes > 0
      ? Math.min(100, Math.round((progress.loadedBytes / progress.totalBytes) * 100))
      : 0;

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
          <SwitchRow
            id="pref-vat"
            label={COPY.settings.vatToggleLabel}
            checked={store.includeVat}
            onChange={store.setIncludeVat}
          />

          <SwitchRow
            id="pref-duty"
            label={COPY.settings.dutyToggleLabel}
            checked={store.conservativeDuty}
            onChange={store.setConservativeDuty}
            helper={COPY.settings.dutyToggleHelper}
          />

          <div>
            <label htmlFor="pref-clearance" className="block text-sm font-medium text-foreground">
              {COPY.settings.clearanceLabel}
            </label>
            <input
              id="pref-clearance"
              type="number"
              inputMode="numeric"
              min={0}
              max={1000}
              step={10}
              value={clearanceDraft ?? String(store.clearanceFeeZar)}
              onChange={(e) => handleClearanceChange(e.target.value)}
              onBlur={handleClearanceBlur}
              className="mt-2 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 font-mono text-sm tabular-nums text-foreground"
            />
          </div>

          <SwitchRow
            id="pref-forwarders"
            label={COPY.settings.forwarderToggleLabel}
            checked={store.showForwarders}
            onChange={store.setShowForwarders}
          />

          <SwitchRow
            id="pref-offline"
            label={COPY.settings.offlineToggleLabel}
            checked={store.offlinePreview}
            onChange={store.setOfflinePreview}
          />
        </div>

        <div className="space-y-3 border-t border-border pt-5">
          <h2 className="text-sm font-semibold text-foreground">
            {COPY.settings.offlineHelperHeading}
          </h2>
          <SwitchRow
            id="pref-offline-helper"
            label={COPY.settings.offlineHelperToggleLabel}
            checked={store.offlineHelperEnabled}
            onChange={store.setOfflineHelperEnabled}
            helper={COPY.settings.offlineHelperToggleHelper}
          />

          <SwitchRow
            id="pref-neural-ocr"
            label={COPY.settings.sleeveOcrToggleLabel}
            checked={store.neuralOcrEnabled}
            onChange={store.setNeuralOcrEnabled}
            helper={
              isNeuralSceneOcrConfigured()
                ? COPY.settings.sleeveOcrToggleHelper
                : COPY.settings.sleeveOcrUnavailable
            }
          />

          <p className="text-xs text-muted-foreground">
            {modelStatus?.supported === false
              ? COPY.settings.offlineHelperUnsupported
              : modelStatus?.ready
                ? COPY.settings.offlineHelperReady
                : COPY.settings.offlineHelperNotReady}
          </p>

          {downloading && (
            <div className="space-y-2" aria-live="polite">
              <progress
                value={progressPct}
                max={100}
                aria-label={COPY.settings.offlineHelperDownloading}
                className="h-2 w-full overflow-hidden rounded-full accent-primary"
              />
              <p className="text-xs text-muted-foreground">
                {COPY.settings.offlineHelperDownloading} {progressPct}%
              </p>
            </div>
          )}

          {modelMessage && (
            <p role="status" className="text-xs font-medium text-primary">
              {modelMessage}
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {downloading ? (
              <button
                type="button"
                onClick={handleCancelDownload}
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary px-4 text-sm font-medium text-foreground hover:border-primary/50 cursor-pointer"
              >
                <span>{COPY.settings.offlineHelperCancel}</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={modelStatus?.supported === false}
                onClick={() => void handleDownloadOfflineFiles()}
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary px-4 text-sm font-medium text-foreground hover:border-primary/50 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>{COPY.settings.offlineHelperDownload}</span>
              </button>
            )}

            {modelStatus && modelStatus.cachedSlots.length > 0 && (
              <button
                type="button"
                onClick={() => void handleRemoveOfflineFiles()}
                className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary px-4 text-sm font-medium text-destructive hover:border-destructive/60 cursor-pointer"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>{COPY.settings.offlineHelperRemove}</span>
              </button>
            )}
          </div>
        </div>

        <div className="border-t border-border pt-5">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex min-h-[44px] items-center gap-2 rounded-md border border-border bg-secondary px-4 text-sm font-medium text-foreground hover:border-primary/50 cursor-pointer"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>{COPY.settings.resetDefaults}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
