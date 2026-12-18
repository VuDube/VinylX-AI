import React from 'react';

export const ListingSkeletonGrid: React.FC<{ count?: number }> = ({ count = 6 }) => {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true">
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="flex flex-col justify-between rounded-lg border border-border bg-card p-4"
        >
          <div>
            <div className="mb-4 aspect-square w-full animate-pulse rounded-md bg-secondary" />
            <div className="h-3 w-1/2 animate-pulse rounded bg-secondary" />
            <div className="mt-2 h-4 w-5/6 animate-pulse rounded bg-secondary" />
            <div className="mt-2 h-3 w-2/3 animate-pulse rounded bg-secondary" />
          </div>
          <div className="mt-4 border-t border-border pt-3">
            <div className="h-6 w-1/2 animate-pulse rounded bg-secondary" />
            <div className="mt-2 h-3 w-3/4 animate-pulse rounded bg-secondary" />
            <div className="mt-3 grid grid-cols-2 gap-2">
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
