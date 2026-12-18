import React from 'react';
import { ChevronDown } from 'lucide-react';
import type { ListingData } from '../../shared/types';
import { COPY } from '../copy';

interface ExcludedListingsAccordionProps {
  excluded: Array<{ listing: ListingData; reason: string }>;
  open: boolean;
  onToggle: () => void;
}

export const ExcludedListingsAccordion: React.FC<ExcludedListingsAccordionProps> = ({
  excluded,
  open,
  onToggle,
}) => {
  if (excluded.length === 0) return null;

  return (
    <section className="mt-8 rounded-lg border border-border bg-card">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex min-h-[44px] w-full items-center justify-between px-4 py-3 text-left text-sm font-medium text-muted-foreground hover:text-foreground cursor-pointer"
      >
        <span>
          {COPY.results.hiddenAccordionPrefix} {excluded.length}{' '}
          {COPY.results.hiddenAccordionSuffix}
        </span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="divide-y divide-border border-t border-border px-4">
          {excluded.map((item, idx) => (
            <div
              key={`${item.listing.id}-${idx}`}
              className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <p className="text-sm text-foreground">{item.listing.title}</p>
                <p className="text-xs text-muted-foreground">{item.reason}</p>
              </div>
              <a
                href={item.listing.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center text-xs font-medium text-primary hover:underline"
              >
                {item.listing.store}
              </a>
            </div>
          ))}
        </div>
      )}
    </section>
  );
};
