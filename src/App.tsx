import React, { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useNavigate } from 'react-router';
import { BottomNav } from './components/BottomNav';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { OfflineBanner } from './components/OfflineBanner';
import { PreviewPlayer } from './components/PreviewPlayer';
import { ToastStack } from './components/Toast';
import { COPY } from './copy';
import { fetchCapabilities, fetchLatestFx, identifyRecord } from './lib/api';
import { syncPopularCatalogFromShard } from './lib/db';
import { useAppStore } from './lib/store';
import { resolveTurnstileToken } from './lib/turnstile';
import type { AppShellContext } from './pages/Home';

const ScannerOverlay = lazy(() =>
  import('./components/ScannerOverlay').then((m) => ({ default: m.ScannerOverlay })),
);
const PhotoCropModal = lazy(() =>
  import('./components/PhotoCropModal').then((m) => ({ default: m.PhotoCropModal })),
);
const MenuDrawer = lazy(() =>
  import('./components/MenuDrawer').then((m) => ({ default: m.MenuDrawer })),
);
const GradeGuide = lazy(() =>
  import('./components/GradeGuide').then((m) => ({ default: m.GradeGuide })),
);

export default function App() {
  const navigate = useNavigate();
  const setFx = useAppStore((s) => s.setFx);
  const fx = useAppStore((s) => s.fx);
  const pushToast = useAppStore((s) => s.pushToast);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [gradesOpen, setGradesOpen] = useState(false);
  const [photoBlob, setPhotoBlob] = useState<Blob | null>(null);
  const [searching, setSearching] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [offlineVoiceReady, setOfflineVoiceReady] = useState(false);
  const offlineHelperEnabled = useAppStore((s) => s.offlineHelperEnabled);

  useEffect(() => {
    if (!offlineHelperEnabled) return;
    let active = true;
    void import('./lib/ai-worker').then(async (mod) => {
      const status = await mod.getOfflineModelStatus();
      if (active) setOfflineVoiceReady(status.voiceReady);
    });
    return () => {
      active = false;
    };
  }, [offlineHelperEnabled]);

  useEffect(() => {
    fetchLatestFx()
      .then((latest) => {
        setFx(latest);
        void syncPopularCatalogFromShard(latest.rates);
      })
      .catch(() => {
        void syncPopularCatalogFromShard();
      });
    fetchCapabilities()
      .then((caps) => setVoiceEnabled(Boolean(caps.voice)))
      .catch(() => undefined);
  }, [setFx]);

  const runSearch = useCallback(
    async (params: { kind: 'text' | 'barcode'; value: string }) => {
      const trimmed = params.value.trim();
      if (!trimmed) return;
      const nextUrl = new URLSearchParams();
      if (params.kind === 'barcode') {
        nextUrl.set('barcode', trimmed);
      }
      nextUrl.set('q', trimmed);
      navigate(`/search?${nextUrl.toString()}`);
    },
    [navigate],
  );

  const runVoiceSearch = useCallback(
    async (audioB64: string) => {
      setSearching(true);
      try {
        if (useAppStore.getState().offlineHelperEnabled) {
          const { runOnDeviceHelper } = await import('./lib/ai-worker');
          const local = await runOnDeviceHelper('voice', audioB64);
          if (local.ok && local.text) {
            const localUrl = new URLSearchParams();
            localUrl.set('q', local.text);
            navigate(`/search?${localUrl.toString()}`);
            return;
          }
        }
        const token = await resolveTurnstileToken('identify');
        const idRes = await identifyRecord({
          kind: 'voice',
          audio_b64: audioB64,
          turnstile_token: token,
        });
        const nextUrl = new URLSearchParams();
        if (idRes.fingerprintKey) nextUrl.set('fp', idRes.fingerprintKey);
        nextUrl.set(
          'q',
          idRes.transcript ?? `${idRes.fingerprint.artist} ${idRes.fingerprint.title}`,
        );
        navigate(`/search?${nextUrl.toString()}`);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : COPY.results.busyCopy, 'error');
      } finally {
        setSearching(false);
      }
    },
    [navigate, pushToast],
  );

  const handleConfirmPhoto = async (dataUrl: string, ocrHint?: string) => {
    setPhotoBlob(null);
    setSearching(true);
    try {
      let resolvedHint = ocrHint;
      if (!resolvedHint && useAppStore.getState().offlineHelperEnabled) {
        const { runOnDeviceHelper } = await import('./lib/ai-worker');
        const localVision = await runOnDeviceHelper('vision', dataUrl);
        if (localVision.ok && localVision.text) {
          resolvedHint = localVision.text;
        }
      }
      const token = await resolveTurnstileToken('identify');
      const idRes = await identifyRecord({
        kind: 'photo',
        image_b64: dataUrl,
        ...(resolvedHint ? { text: resolvedHint } : {}),
        turnstile_token: token,
      });
      const nextUrl = new URLSearchParams();
      if (idRes.fingerprintKey) nextUrl.set('fp', idRes.fingerprintKey);
      nextUrl.set('q', `${idRes.fingerprint.artist} ${idRes.fingerprint.title}`);
      navigate(`/search?${nextUrl.toString()}`);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : COPY.results.busyCopy, 'error');
    } finally {
      setSearching(false);
    }
  };

  const outletContext: AppShellContext = {
    openScanner: () => setScannerOpen(true),
    openPhotoBlob: (blob: Blob) => setPhotoBlob(blob),
    openGrades: () => setGradesOpen(true),
    runSearch,
    runVoiceSearch,
    voiceEnabled: voiceEnabled || (offlineHelperEnabled && offlineVoiceReady),
    searching,
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <Header
        isSearching={searching}
        onOpenMenu={() => setMenuOpen(true)}
        onOpenScan={() => setScannerOpen(true)}
      />

      <OfflineBanner />

      {fx.stale && (
        <div className="border-b border-border bg-secondary px-4 py-1.5 text-center text-xs text-muted-foreground">
          {COPY.offline.staleRates}
        </div>
      )}

      <main className="flex-1">
        <Outlet context={outletContext} />
      </main>

      <Footer />
      <BottomNav onOpenScan={() => setScannerOpen(true)} />
      <PreviewPlayer />
      <ToastStack />

      {scannerOpen && (
        <Suspense fallback={null}>
          <ScannerOverlay
            open={scannerOpen}
            onClose={() => setScannerOpen(false)}
            onDetectedBarcode={(ean) => {
              setScannerOpen(false);
              void runSearch({ kind: 'barcode', value: ean });
            }}
            onDetectedQuery={(q) => {
              setScannerOpen(false);
              void runSearch({ kind: 'text', value: q });
            }}
            onCapturedSleeve={(blob) => {
              setScannerOpen(false);
              setPhotoBlob(blob);
            }}
          />
        </Suspense>
      )}

      {photoBlob && (
        <Suspense fallback={null}>
          <PhotoCropModal
            blob={photoBlob}
            onClose={() => setPhotoBlob(null)}
            onConfirm={handleConfirmPhoto}
          />
        </Suspense>
      )}

      {menuOpen && (
        <Suspense fallback={null}>
          <MenuDrawer
            open={menuOpen}
            onClose={() => setMenuOpen(false)}
            onOpenScan={() => setScannerOpen(true)}
            onOpenGrades={() => setGradesOpen(true)}
          />
        </Suspense>
      )}

      {gradesOpen && (
        <Suspense fallback={null}>
          <GradeGuide open={gradesOpen} onClose={() => setGradesOpen(false)} />
        </Suspense>
      )}
    </div>
  );
}
