import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, Lock, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import { COPY } from '../copy';
import type { ConditionFloor } from '../lib/store';
import { useModalA11y } from '../lib/useModalA11y';

export type SortMode = 'total' | 'item' | 'grade' | 'local';

interface FilterBarProps {
  gradeFilter: ConditionFloor;
  shipsOnly: boolean;
  inStockOnly: boolean;
  sortBy: SortMode;
  resultCount?: number | undefined;
  totalCount?: number | undefined;
  onGradeChange: (val: ConditionFloor) => void;
  onToggleShips: () => void;
  onToggleInStock: () => void;
  onSortChange: (val: SortMode) => void;
  onResetFilters: () => void;
  onOpenGrades: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  gradeFilter,
  shipsOnly,
  inStockOnly,
  sortBy,
  resultCount,
  totalCount,
  onGradeChange,
  onToggleShips,
  onToggleInStock,
  onSortChange,
  onResetFilters,
  onOpenGrades,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [hiddenByScroll, setHiddenByScroll] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const popoverWrapRef = useRef<HTMLDivElement>(null);
  const lastScrollY = useRef(0);

  useModalA11y(sheetOpen, sheetRef, () => setSheetOpen(false));

  // Close desktop filter popover on outside click or Escape
  useEffect(() => {
    if (!popoverOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (popoverWrapRef.current && !popoverWrapRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPopoverOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [popoverOpen]);

  // Headroom auto-hide: hide sticky bar while scrolling down, reveal on scroll up
  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      window.requestAnimationFrame(() => {
        const y = window.scrollY;
        const delta = y - lastScrollY.current;
        if (sheetOpen || popoverOpen || y < 120) {
          setHiddenByScroll(false);
        } else if (delta > 10) {
          setHiddenByScroll(true);
        } else if (delta < -8) {
          setHiddenByScroll(false);
        }
        lastScrollY.current = y;
        ticking = false;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [sheetOpen, popoverOpen]);

  const activeFilterCount =
    (gradeFilter !== 'ANY' ? 1 : 0) + (shipsOnly ? 1 : 0) + (inStockOnly ? 1 : 0);

  const countLabel =
    typeof resultCount === 'number'
      ? `${resultCount} ${resultCount === 1 ? COPY.results.resultsCountSingular : COPY.results.resultsCountPlural}`
      : null;

  const activeChips: Array<{ id: string; label: string; onRemove: () => void }> = [];
  if (gradeFilter !== 'ANY') {
    activeChips.push({
      id: 'grade',
      label: `${gradeFilter}+`,
      onRemove: () => onGradeChange('ANY'),
    });
  }
  if (shipsOnly) {
    activeChips.push({
      id: 'ships',
      label: COPY.results.shipsChipLabel,
      onRemove: onToggleShips,
    });
  }
  if (inStockOnly) {
    activeChips.push({
      id: 'stock',
      label: COPY.results.inStockChipLabel,
      onRemove: onToggleInStock,
    });
  }

  return (
    <>
      <div
        className={`sticky top-[var(--header-h)] z-[var(--z-filter)] -mx-4 mt-1 border-y border-border bg-background/95 backdrop-blur-md transition-transform duration-200 sm:-mx-6 md:mt-3 ${
          hiddenByScroll ? '-translate-y-full pointer-events-none' : 'translate-y-0'
        }`}
      >
        <div className="mx-auto flex max-w-7xl flex-nowrap items-center justify-between gap-1.5 px-4 py-0 sm:px-6 md:py-1">
          <div className="flex min-w-0 flex-nowrap items-center gap-1.5">
            <span className="flex h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/40 bg-accent px-2.5 text-xs font-semibold text-accent-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{COPY.results.vinylOnlyLocked}</span>
            </span>

            {/* Mobile sheet trigger (<768px) */}
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className={`flex h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 text-xs font-semibold cursor-pointer md:hidden ${
                activeFilterCount > 0
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-card text-foreground'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {COPY.results.filtersButton}
                {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </span>
            </button>

            {/* Desktop dropdown popover trigger (>=768px) */}
            <div ref={popoverWrapRef} className="relative hidden md:block">
              <button
                type="button"
                aria-expanded={popoverOpen}
                aria-controls="desktop-filter-popover"
                onClick={() => setPopoverOpen((v) => !v)}
                className={`flex h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-semibold cursor-pointer ${
                  activeFilterCount > 0 || popoverOpen
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-card text-foreground hover:border-primary/50'
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {COPY.results.filtersButton}
                  {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${popoverOpen ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>

              {popoverOpen && (
                <div
                  id="desktop-filter-popover"
                  role="region"
                  aria-label={COPY.results.filtersSheetTitle}
                  className="absolute left-0 top-[calc(100%+6px)] z-[var(--z-modal)] w-72 rounded-xl border border-border bg-card p-4 shadow-xl"
                >
                  <div className="space-y-3">
                    <div>
                      <label
                        htmlFor="desktop-filter-grade"
                        className="block text-xs font-medium text-muted-foreground"
                      >
                        {COPY.results.conditionFilterAria}
                      </label>
                      <select
                        id="desktop-filter-grade"
                        value={gradeFilter}
                        onChange={(e) => onGradeChange(e.target.value as ConditionFloor)}
                        className="mt-1.5 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 text-xs text-foreground cursor-pointer"
                      >
                        <option value="ANY">{COPY.results.conditionAny}</option>
                        <option value="M">{COPY.results.conditionMint}</option>
                        <option value="NM">{COPY.results.conditionNm}</option>
                        <option value="VG+">{COPY.results.conditionVgPlus}</option>
                        <option value="VG">{COPY.results.conditionVg}</option>
                      </select>
                    </div>

                    <button
                      type="button"
                      aria-pressed={shipsOnly}
                      onClick={onToggleShips}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-md border px-3 text-xs font-medium cursor-pointer ${
                        shipsOnly
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-secondary/40 text-foreground'
                      }`}
                    >
                      <span>{COPY.results.shipsToMe}</span>
                      <span className="font-mono">{shipsOnly ? '✓' : ''}</span>
                    </button>

                    <button
                      type="button"
                      aria-pressed={inStockOnly}
                      onClick={onToggleInStock}
                      className={`flex min-h-[44px] w-full items-center justify-between rounded-md border px-3 text-xs font-medium cursor-pointer ${
                        inStockOnly
                          ? 'border-primary bg-accent text-accent-foreground'
                          : 'border-border bg-secondary/40 text-foreground'
                      }`}
                    >
                      <span>{COPY.results.inStockOnly}</span>
                      <span className="font-mono">{inStockOnly ? '✓' : ''}</span>
                    </button>

                    <div className="flex items-center justify-between border-t border-border pt-2.5">
                      <button
                        type="button"
                        onClick={() => {
                          setPopoverOpen(false);
                          onOpenGrades();
                        }}
                        className="min-h-[44px] text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                      >
                        {COPY.results.gradesGuide}
                      </button>
                      {activeFilterCount > 0 && (
                        <button
                          type="button"
                          onClick={onResetFilters}
                          className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-xs font-medium text-primary hover:underline cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{COPY.results.resetFilters}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {countLabel && (
              <span className="hidden whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground sm:inline md:ml-1">
                {typeof totalCount === 'number' && totalCount > resultCount!
                  ? `${resultCount}/${totalCount}`
                  : countLabel}
              </span>
            )}
          </div>

          {/* Right-aligned compact Sort selector — never truncates on 320px–390px */}
          <div className="flex min-w-0 shrink-0 items-center gap-1.5">
            <select
              aria-label={COPY.results.sortAria}
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortMode)}
              className="h-[44px] rounded-md border border-border bg-card px-2 text-xs font-medium text-foreground cursor-pointer md:hidden"
            >
              <option value="total">{COPY.results.sortTotalShort}</option>
              <option value="item">{COPY.results.sortItemShort}</option>
              <option value="grade">{COPY.results.sortGradeShort}</option>
              <option value="local">{COPY.results.sortLocalShort}</option>
            </select>

            <select
              aria-label={COPY.results.sortAria}
              value={sortBy}
              onChange={(e) => onSortChange(e.target.value as SortMode)}
              className="hidden h-[44px] rounded-md border border-border bg-card px-3 text-xs font-medium text-foreground cursor-pointer md:block"
            >
              <option value="total">{COPY.results.sortTotal}</option>
              <option value="item">{COPY.results.sortItem}</option>
              <option value="grade">{COPY.results.sortGrade}</option>
              <option value="local">{COPY.results.sortLocal}</option>
            </select>
          </div>
        </div>

        {/* Removable active-filter chips row: only rendered when >0 filters are active */}
        {activeChips.length > 0 && (
          <div className="mx-auto flex max-w-7xl flex-nowrap items-center gap-1.5 overflow-x-auto border-t border-border/60 px-4 py-1 no-scrollbar sm:px-6">
            {activeChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.onRemove}
                aria-label={`${COPY.results.removeFilterPrefix} ${chip.label}`}
                className="inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap rounded-md border border-primary/40 bg-accent/80 px-2.5 text-xs font-medium text-accent-foreground hover:bg-accent cursor-pointer"
              >
                <span>{chip.label}</span>
                <X className="h-3 w-3 shrink-0" aria-hidden="true" />
              </button>
            ))}
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 whitespace-nowrap px-2 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>{COPY.results.resetFilters}</span>
            </button>
          </div>
        )}
      </div>

      {/* Mobile FilterSheet Bottom Drawer */}
      {sheetOpen && (
        <div
          className="fixed inset-0 z-[var(--z-modal)] flex items-end justify-center bg-black/70 backdrop-blur-sm md:hidden"
          role="dialog"
          aria-modal="true"
          aria-labelledby="filter-sheet-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSheetOpen(false);
          }}
        >
          <div
            ref={sheetRef}
            className="sheet-enter max-h-[85dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl border-t border-border bg-card px-5 pt-4 pb-[calc(1.25rem+var(--safe-bottom))]"
          >
            <div className="mx-auto mb-2 h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />
            <div className="sticky top-0 z-10 -mx-5 flex items-center justify-between border-b border-border bg-card/95 px-5 pb-3 pt-1 backdrop-blur-sm">
              <h2
                id="filter-sheet-title"
                className="font-display text-lg font-bold text-foreground"
              >
                {COPY.results.filtersSheetTitle}
              </h2>
              <button
                type="button"
                onClick={() => setSheetOpen(false)}
                aria-label={COPY.results.closeFiltersAria}
                className="flex min-h-[44px] min-w-[44px] -mr-2 items-center justify-center rounded-lg text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label
                  htmlFor="mobile-filter-grade"
                  className="block text-xs font-medium text-muted-foreground"
                >
                  {COPY.results.conditionFilterAria}
                </label>
                <select
                  id="mobile-filter-grade"
                  value={gradeFilter}
                  onChange={(e) => onGradeChange(e.target.value as ConditionFloor)}
                  className="mt-1.5 min-h-[44px] w-full rounded-md border border-input bg-secondary px-3 text-sm text-foreground cursor-pointer"
                >
                  <option value="ANY">{COPY.results.conditionAny}</option>
                  <option value="M">{COPY.results.conditionMint}</option>
                  <option value="NM">{COPY.results.conditionNm}</option>
                  <option value="VG+">{COPY.results.conditionVgPlus}</option>
                  <option value="VG">{COPY.results.conditionVg}</option>
                </select>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  aria-pressed={shipsOnly}
                  onClick={onToggleShips}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-md border px-3 text-sm font-medium cursor-pointer ${
                    shipsOnly
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-secondary/40 text-foreground'
                  }`}
                >
                  <span>{COPY.results.shipsToMe}</span>
                  <span className="font-mono text-xs">{shipsOnly ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  aria-pressed={inStockOnly}
                  onClick={onToggleInStock}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-md border px-3 text-sm font-medium cursor-pointer ${
                    inStockOnly
                      ? 'border-primary bg-accent text-accent-foreground'
                      : 'border-border bg-secondary/40 text-foreground'
                  }`}
                >
                  <span>{COPY.results.inStockOnly}</span>
                  <span className="font-mono text-xs">{inStockOnly ? 'ON' : 'OFF'}</span>
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSheetOpen(false);
                  onOpenGrades();
                }}
                className="min-h-[44px] w-full rounded-md border border-border bg-secondary/40 px-3 text-sm font-medium text-foreground cursor-pointer"
              >
                {COPY.results.gradesGuide}
              </button>

              <div className="flex gap-2 border-t border-border pt-4">
                {activeFilterCount > 0 && (
                  <button
                    type="button"
                    onClick={onResetFilters}
                    className="min-h-[44px] rounded-md border border-border px-4 text-sm font-medium text-foreground cursor-pointer"
                  >
                    {COPY.results.resetFilters}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSheetOpen(false)}
                  className="min-h-[44px] flex-1 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground cursor-pointer"
                >
                  {typeof resultCount === 'number'
                    ? `${COPY.results.showResultsPrefix} ${resultCount} ${COPY.results.showResultsSuffix}`
                    : COPY.nav.close}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
