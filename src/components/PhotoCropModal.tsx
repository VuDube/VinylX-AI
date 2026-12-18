import React, { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { COPY } from '../copy';
import { resizeImageForUpload } from '../lib/image-resize';
import { extractSleeveTextOcr } from '../lib/ocr';
import { useModalA11y } from '../lib/useModalA11y';

interface PhotoCropModalProps {
  blob: Blob | null;
  onClose: () => void;
  onConfirm: (dataUrl: string, ocrHint?: string) => void;
}

export const PhotoCropModal: React.FC<PhotoCropModalProps> = ({ blob, onClose, onConfirm }) => {
  const [processing, setProcessing] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const previewUrl = useMemo(() => (blob ? URL.createObjectURL(blob) : null), [blob]);

  useModalA11y(Boolean(blob && previewUrl), panelRef, onClose);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  if (!blob || !previewUrl) return null;

  const handleConfirm = async () => {
    setProcessing(true);
    let timerId: ReturnType<typeof setTimeout> | undefined;
    try {
      const resized = await resizeImageForUpload(blob);
      const ocrHint = await Promise.race([
        extractSleeveTextOcr(resized).catch(() => ''),
        new Promise<string>((resolve) => {
          timerId = setTimeout(() => resolve(''), 1200);
        }),
      ]);
      onConfirm(resized, ocrHint.trim() || undefined);
    } finally {
      if (timerId !== undefined) clearTimeout(timerId);
      setProcessing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-crop-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div ref={panelRef} className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="photo-crop-title" className="font-display text-lg font-bold text-foreground">
            {COPY.scanner.cropTitle}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label={COPY.scanner.cropCloseAria}
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 aspect-square w-full overflow-hidden rounded-md border border-primary/40 bg-black">
          <img src={previewUrl} alt={COPY.scanner.cropAlt} className="h-full w-full object-cover" />
        </div>

        <p className="mt-3 text-xs text-muted-foreground">{COPY.scanner.cropHint}</p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground cursor-pointer"
          >
            {COPY.scanner.cropRetake}
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={handleConfirm}
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60 cursor-pointer"
          >
            {processing ? COPY.scanner.cropPreparing : COPY.scanner.usePhoto}
          </button>
        </div>
      </div>
    </div>
  );
};
