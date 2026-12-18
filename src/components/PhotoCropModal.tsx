import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { COPY } from '../copy';
import { resizeImageForUpload } from '../lib/image-resize';

interface PhotoCropModalProps {
  blob: Blob | null;
  onClose: () => void;
  onConfirm: (dataUrl: string, ocrHint?: string) => void;
}

export const PhotoCropModal: React.FC<PhotoCropModalProps> = ({ blob, onClose, onConfirm }) => {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    if (!blob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => {
    if (!blob) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blob, onClose]);

  if (!blob || !previewUrl) return null;

  const handleConfirm = async () => {
    setProcessing(true);
    try {
      const resized = await resizeImageForUpload(blob);
      onConfirm(resized);
    } finally {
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
      <div className="w-full max-w-md rounded-lg border border-border bg-card p-6">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="photo-crop-title" className="font-display text-lg font-bold text-foreground">
            Check Sleeve Photo
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close photo preview"
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 aspect-square w-full overflow-hidden rounded-md border border-primary/40 bg-black">
          <img
            src={previewUrl}
            alt="Vinyl sleeve preview"
            className="h-full w-full object-cover"
          />
        </div>

        <p className="mt-3 text-xs text-muted-foreground">{COPY.scanner.cropHint}</p>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm text-foreground cursor-pointer"
          >
            Retake
          </button>
          <button
            type="button"
            disabled={processing}
            onClick={handleConfirm}
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60 cursor-pointer"
          >
            {processing ? 'Preparing…' : COPY.scanner.usePhoto}
          </button>
        </div>
      </div>
    </div>
  );
};
