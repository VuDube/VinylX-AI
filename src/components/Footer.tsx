import React from 'react';
import { COPY } from '../copy';

export const Footer: React.FC = () => {
  return (
    <footer className="mt-16 border-t border-border pb-24 md:pb-8">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
        <p className="text-sm text-muted-foreground">{COPY.footer.summary}</p>
        <p className="mt-2 text-xs text-muted-foreground/80">{COPY.receipt.disclaimer}</p>
      </div>
    </footer>
  );
};
