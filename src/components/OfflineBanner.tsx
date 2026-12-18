import React from 'react';
import { WifiOff } from 'lucide-react';
import { COPY } from '../copy';
import { useAppStore } from '../lib/store';
import { useOnlineStatus } from '../lib/usePWAInstall';

export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  const offlinePreview = useAppStore((s) => s.offlinePreview);

  if (isOnline && !offlinePreview) return null;

  return (
    <div
      role="status"
      className="border-b border-primary/30 bg-accent px-4 py-2 text-xs text-accent-foreground"
    >
      <div className="mx-auto flex max-w-7xl items-center justify-center gap-2 text-center">
        <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>{COPY.offline.banner}</span>
      </div>
    </div>
  );
};
