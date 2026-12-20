import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { CurrencyCode, FingerprintData, FxRatesData, ListingData } from '../../shared/types';

const safeLocalStorage: StateStorage = {
  getItem: (name) => {
    try {
      return typeof window !== 'undefined' ? window.localStorage.getItem(name) : null;
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    try {
      if (typeof window !== 'undefined') window.localStorage.setItem(name, value);
    } catch {
      // Ignore storage quota or third-party iframe SecurityError
    }
  },
  removeItem: (name) => {
    try {
      if (typeof window !== 'undefined') window.localStorage.removeItem(name);
    } catch {
      // Ignore storage errors
    }
  },
};

export type SaCity = 'Pretoria / Johannesburg' | 'Cape Town' | 'Durban';
export type ConditionFloor = 'ANY' | 'M' | 'NM' | 'VG+' | 'VG';

export interface PreviewTrackState {
  url: string;
  title: string;
  artist: string;
  coverUrl?: string | null;
}

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'trust' | 'gold' | 'error';
}

interface VinylStoreState {
  city: SaCity;
  currency: CurrencyCode;
  conditionFloor: ConditionFloor;
  includeVat: boolean;
  conservativeDuty: boolean;
  clearanceFeeZar: number;
  showForwarders: boolean;
  offlinePreview: boolean;
  offlineHelperEnabled: boolean;
  neuralOcrEnabled: boolean;
  fx: FxRatesData;
  activeFingerprint: FingerprintData | null;
  activeListings: ListingData[];
  previewTrack: PreviewTrackState | null;
  toasts: ToastMessage[];
  setCity: (city: SaCity) => void;
  setCurrency: (currency: CurrencyCode) => void;
  setConditionFloor: (floor: ConditionFloor) => void;
  setIncludeVat: (v: boolean) => void;
  setConservativeDuty: (v: boolean) => void;
  setClearanceFeeZar: (v: number) => void;
  setShowForwarders: (v: boolean) => void;
  setOfflinePreview: (v: boolean) => void;
  setOfflineHelperEnabled: (v: boolean) => void;
  setNeuralOcrEnabled: (v: boolean) => void;
  setFx: (fx: FxRatesData) => void;
  setActiveResults: (fp: FingerprintData | null, listings: ListingData[]) => void;
  setPreviewTrack: (track: PreviewTrackState | null) => void;
  pushToast: (text: string, tone?: 'trust' | 'gold' | 'error') => void;
  dismissToast: (id: string) => void;
}

export const useAppStore = create<VinylStoreState>()(
  persist(
    (set) => ({
      city: 'Pretoria / Johannesburg',
      currency: 'ZAR',
      conditionFloor: 'ANY',
      includeVat: true,
      conservativeDuty: false,
      clearanceFeeZar: 150,
      showForwarders: true,
      offlinePreview: false,
      offlineHelperEnabled: false,
      neuralOcrEnabled: false,
      fx: {
        base: 'ZAR',
        date: '2026-12-17',
        source: 'ECB · Frankfurter',
        stale: true,
        rates: {
          ZAR: 1,
          USD: 17.6791,
          EUR: 18.9362,
          GBP: 22.5841,
          AUD: 11.386,
          JPY: 0.1152,
        },
      },
      activeFingerprint: null,
      activeListings: [],
      previewTrack: null,
      toasts: [],
      setCity: (city) => set({ city }),
      setCurrency: (currency) => set({ currency }),
      setConditionFloor: (conditionFloor) => set({ conditionFloor }),
      setIncludeVat: (includeVat) => set({ includeVat }),
      setConservativeDuty: (conservativeDuty) => set({ conservativeDuty }),
      setClearanceFeeZar: (clearanceFeeZar) =>
        set({ clearanceFeeZar: Math.max(0, clearanceFeeZar) }),
      setShowForwarders: (showForwarders) => set({ showForwarders }),
      setOfflinePreview: (offlinePreview) => set({ offlinePreview }),
      setOfflineHelperEnabled: (offlineHelperEnabled) => set({ offlineHelperEnabled }),
      setNeuralOcrEnabled: (neuralOcrEnabled) => set({ neuralOcrEnabled }),
      setFx: (fx) => set({ fx }),
      setActiveResults: (activeFingerprint, activeListings) =>
        set({ activeFingerprint, activeListings }),
      setPreviewTrack: (previewTrack) => set({ previewTrack }),
      pushToast: (text, tone = 'gold') =>
        set((state) => ({
          toasts: [...state.toasts, { id: `${Date.now()}-${Math.random()}`, text, tone }],
        })),
      dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) })),
    }),
    {
      name: 'vinylx-prefs-v1',
      storage: createJSONStorage(() => safeLocalStorage),
      partialize: (state) => ({
        city: state.city,
        currency: state.currency,
        conditionFloor: state.conditionFloor,
        includeVat: state.includeVat,
        conservativeDuty: state.conservativeDuty,
        clearanceFeeZar: state.clearanceFeeZar,
        showForwarders: state.showForwarders,
        offlinePreview: state.offlinePreview,
        offlineHelperEnabled: state.offlineHelperEnabled,
        neuralOcrEnabled: state.neuralOcrEnabled,
        fx: state.fx,
      }),
    },
  ),
);
