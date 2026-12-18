import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { GRADE_GUIDE_ENTRIES } from '../../shared/grades';
import { COPY } from '../copy';

interface GradeGuideProps {
  open: boolean;
  onClose: () => void;
}

export const GradeGuide: React.FC<GradeGuideProps> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="grade-guide-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-lg border border-border bg-card p-6">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <h2 id="grade-guide-title" className="font-display text-xl font-bold text-foreground">
            {COPY.nav.grades}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close grade guide"
            className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 divide-y divide-border">
          {GRADE_GUIDE_ENTRIES.map((entry) => (
            <div key={entry.code} className="py-3 first:pt-0 last:pb-0">
              <div className="flex items-center gap-2">
                <span className="rounded bg-secondary px-2 py-0.5 font-mono text-xs font-bold text-primary">
                  {entry.code}
                </span>
                <h3 className="text-sm font-semibold text-foreground">{entry.title}</h3>
              </div>
              <p className="mt-1.5 text-sm text-muted-foreground leading-relaxed">{entry.summary}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
