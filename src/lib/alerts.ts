import { db, type PriceAlertItem } from './db';

export async function createPriceAlert(input: {
  query: string;
  title: string;
  maxZar: number;
  notifyLocal: boolean;
}): Promise<PriceAlertItem> {
  const item: PriceAlertItem = {
    id: `alert-${Date.now()}`,
    query: input.query,
    title: input.title,
    maxZar: input.maxZar,
    notifyLocal: input.notifyLocal,
    active: true,
    createdAt: new Date().toISOString(),
  };
  await db.alerts.put(item);
  return item;
}

export async function checkPushSupport(): Promise<{
  enabled: boolean;
  vapidPublicKey: string | null;
}> {
  if (typeof window === 'undefined' || !('PushManager' in window)) {
    return { enabled: false, vapidPublicKey: null };
  }
  try {
    const res = await fetch('/api/push/status');
    if (!res.ok) return { enabled: false, vapidPublicKey: null };
    return (await res.json()) as { enabled: boolean; vapidPublicKey: string | null };
  } catch {
    return { enabled: false, vapidPublicKey: null };
  }
}

export async function registerWebPushForAlerts(
  vapidPublicKey: string,
  alertKeys: string[],
): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('Notification' in window)
  ) {
    return false;
  }
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return false;

  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: vapidPublicKey,
  });
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;

  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      endpoint: json.endpoint,
      keys: { p256dh: json.keys.p256dh, auth: json.keys.auth },
      alertKeys,
    }),
  });
  return res.ok;
}
