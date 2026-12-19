import React from 'react';
import { COPY } from '../copy';

export const Footer: React.FC = () => {
  return (
    <footer className="mt-12 border-t border-border pb-[calc(5.5rem+var(--safe-bottom))] md:mt-16 md:pb-8">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <p className="text-sm text-muted-foreground">{COPY.footer.summary}</p>
        <p className="mt-2 text-xs text-muted-foreground">{COPY.receipt.disclaimer}</p>
      </div>
    </footer>
  );
};
