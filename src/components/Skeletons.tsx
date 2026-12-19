import React from 'react';

export const FingerprintHeaderSkeleton: React.FC = () => (
  <div className="rounded-lg border border-border bg-card p-2.5 sm:p-5" aria-hidden="true">
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-5">
      <div className="flex items-start gap-2.5 sm:gap-4">
        <div className="h-12 w-12 shrink-0 animate-pulse rounded-md bg-secondary sm:h-20 sm:w-20" />
        <div className="min-w-0 flex-1 space-y-1.5 sm:space-y-2">
          <div className="h-3 w-24 animate-pulse rounded bg-secondary" />
          <div className="h-5 w-48 animate-pulse rounded bg-secondary sm:h-6 sm:w-72" />
          <div className="h-3 w-36 animate-pulse rounded bg-secondary" />
        </div>
      </div>
      <div className="flex gap-1.5 sm:gap-2">
        <div className="h-11 w-20 animate-pulse rounded-md bg-secondary" />
        <div className="h-11 w-20 animate-pulse rounded-md bg-secondary" />
      </div>
    </div>
  </div>
);

export const ListingSkeletonGrid: React.FC<{ count?: number }> = ({ count = 6 }) => {
  return (
    <div
      className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3"
      aria-busy="true"
    >
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col justify-between rounded-lg border border-border bg-card p-2.5 sm:p-4"
        >
          <div className="flex flex-row gap-2.5 sm:flex-col sm:gap-0">
            <div className="h-20 w-20 shrink-0 animate-pulse rounded-md bg-secondary sm:mb-4 sm:aspect-square sm:h-auto sm:w-full" />
            <div className="min-w-0 flex-1">
              <div className="h-3 w-1/2 animate-pulse rounded bg-secondary" />
              <div className="mt-1.5 h-4 w-5/6 animate-pulse rounded bg-secondary" />
              <div className="mt-1.5 h-3 w-2/3 animate-pulse rounded bg-secondary" />
            </div>
          </div>
          <div className="mt-2 border-t border-border pt-2 sm:mt-4 sm:pt-3">
            <div className="h-5 w-1/2 animate-pulse rounded bg-secondary sm:h-6" />
            <div className="mt-1.5 h-3 w-3/4 animate-pulse rounded bg-secondary" />
            <div className="mt-2 grid grid-cols-2 gap-2 sm:mt-3">
              <div className="h-11 animate-pulse rounded-md bg-secondary" />
              <div className="h-11 animate-pulse rounded-md bg-secondary" />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export const RouteFallback: React.FC = () => (
  <div className="mx-auto max-w-7xl px-4 py-12">
    <div className="h-8 w-48 animate-pulse rounded bg-card" />
  </div>
);
