import { useAppStore } from './store';

export function useDeliveryPrefs() {
  const city = useAppStore((s) => s.city);
  const currency = useAppStore((s) => s.currency);
  const conditionFloor = useAppStore((s) => s.conditionFloor);
  const includeVat = useAppStore((s) => s.includeVat);
  const conservativeDuty = useAppStore((s) => s.conservativeDuty);
  const clearanceFeeZar = useAppStore((s) => s.clearanceFeeZar);
  const showForwarders = useAppStore((s) => s.showForwarders);
  const offlinePreview = useAppStore((s) => s.offlinePreview);

  return {
    city,
    currency,
    conditionFloor,
    includeVat,
    conservativeDuty,
    clearanceFeeZar,
    showForwarders,
    offlinePreview,
  };
}
