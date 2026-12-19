import React from 'react';
import { COPY } from '../copy';

interface EmptyStateProps {
  title?: string;
  body?: string;
  hasActiveFilters?: boolean;
  onClearFilters?: () => void;
  onSaveAlert?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title = COPY.results.emptyTitle,
  body = COPY.results.emptyBody,
  hasActiveFilters = true,
  onClearFilters,
  onSaveAlert,
}) => {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-border bg-card px-6 py-12 text-center">
      <svg
        width="84"
        height="84"
        viewBox="0 0 84 84"
        fill="none"
        aria-hidden="true"
        className="mb-4 text-muted-foreground"
      >
        <circle cx="42" cy="42" r="38" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
        <circle
          cx="42"
          cy="42"
          r="29"
          stroke="currentColor"
          strokeOpacity="0.18"
          strokeWidth="1.5"
        />
        <circle
          cx="42"
          cy="42"
          r="20"
          stroke="currentColor"
          strokeOpacity="0.15"
          strokeWidth="1.5"
        />
        <circle cx="42" cy="42" r="11" className="fill-primary" fillOpacity="0.9" />
        <circle cx="42" cy="42" r="3" className="fill-background" />
      </svg>
      <h2 className="font-display text-xl font-semibold text-foreground">{title}</h2>
      <p className="mt-2 max-w-md text-sm text-muted-foreground">{body}</p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onClearFilters && hasActiveFilters && (
          <button
            type="button"
            onClick={onClearFilters}
            className="min-h-[44px] rounded-md border border-border px-4 text-sm font-medium text-foreground transition-colors hover:border-primary/50 cursor-pointer"
          >
            {COPY.results.clearFilters}
          </button>
        )}
        {onSaveAlert && (
          <button
            type="button"
            onClick={onSaveAlert}
            className="min-h-[44px] rounded-md bg-primary px-5 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 cursor-pointer"
          >
            {COPY.results.saveAlert}
          </button>
        )}
      </div>
    </div>
  );
};
