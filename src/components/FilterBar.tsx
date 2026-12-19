import React, { useRef, useState } from 'react';
import { Lock, RotateCcw, SlidersHorizontal, X } from 'lucide-react';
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
  const sheetRef = useRef<HTMLDivElement>(null);
  useModalA11y(sheetOpen, sheetRef, () => setSheetOpen(false));

  const activeFilterCount =
    (gradeFilter !== 'ANY' ? 1 : 0) + (shipsOnly ? 1 : 0) + (inStockOnly ? 1 : 0);

  const countLabel =
    typeof resultCount === 'number'
      ? `${resultCount} ${resultCount === 1 ? COPY.results.resultsCountSingular : COPY.results.resultsCountPlural}`
      : null;

  return (
    <>
      <div className="sticky top-[var(--header-h)] z-[var(--z-filter)] -mx-4 mt-2 border-y border-border bg-background/95 py-1 backdrop-blur-md sm:-mx-6 md:mt-4 md:py-2">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
          {/* Mobile single-row compact bar (<768px): keeps sticky chrome to ~52px */}
          <div className="flex min-w-0 flex-1 items-center gap-2 md:hidden">
            <span className="flex min-h-[44px] shrink-0 items-center gap-1 rounded-md border border-primary/40 bg-accent px-2.5 text-xs font-semibold text-accent-foreground">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="whitespace-nowrap">{COPY.results.vinylOnlyLocked}</span>
            </span>

            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border px-3 text-xs font-semibold cursor-pointer ${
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

            <div className="min-w-0 flex-1">
              <select
                aria-label={COPY.results.sortAria}
                value={sortBy}
                onChange={(e) => onSortChange(e.target.value as SortMode)}
                className="min-h-[44px] w-full truncate rounded-md border border-border bg-card px-2.5 text-xs text-foreground cursor-pointer"
              >
                <option value="total">{COPY.results.sortTotal}</option>
                <option value="item">{COPY.results.sortItem}</option>
                <option value="grade">{COPY.results.sortGrade}</option>
                <option value="local">{COPY.results.sortLocal}</option>
              </select>
            </div>
          </div>

          {/* Desktop single-row bar (>=768px) aligned cleanly to max-w-7xl */}
          <div className="hidden w-full flex-wrap items-center justify-between gap-2 md:flex">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex min-h-[44px] items-center gap-1.5 rounded-md border border-primary/40 bg-accent px-3 text-xs font-semibold text-accent-foreground">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{COPY.results.vinylOnlyLocked}</span>
              </span>

              <select
                aria-label={COPY.results.conditionFilterAria}
                value={gradeFilter}
                onChange={(e) => onGradeChange(e.target.value as ConditionFloor)}
                className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-foreground cursor-pointer"
              >
                <option value="ANY">{COPY.results.conditionAny}</option>
                <option value="M">{COPY.results.conditionMint}</option>
                <option value="NM">{COPY.results.conditionNm}</option>
                <option value="VG+">{COPY.results.conditionVgPlus}</option>
                <option value="VG">{COPY.results.conditionVg}</option>
              </select>

              <button
                type="button"
                onClick={onToggleShips}
                aria-pressed={shipsOnly}
                className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                  shipsOnly
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-card text-foreground'
                }`}
              >
                {COPY.results.shipsToMe}
              </button>

              <button
                type="button"
                onClick={onToggleInStock}
                aria-pressed={inStockOnly}
                className={`min-h-[44px] rounded-md border px-3 text-xs font-medium cursor-pointer ${
                  inStockOnly
                    ? 'border-primary bg-accent text-accent-foreground'
                    : 'border-border bg-card text-foreground'
                }`}
              >
                {COPY.results.inStockOnly}
              </button>

              <button
                type="button"
                onClick={onOpenGrades}
                className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
              >
                {COPY.results.gradesGuide}
              </button>

              {activeFilterCount > 0 && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{COPY.results.resetFilters}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              {countLabel && (
                <span className="font-mono text-xs tabular-nums text-muted-foreground">
                  {typeof totalCount === 'number' && totalCount > resultCount!
                    ? `${resultCount}/${totalCount}`
                    : countLabel}
                </span>
              )}
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <select
                  aria-label={COPY.results.sortAria}
                  value={sortBy}
                  onChange={(e) => onSortChange(e.target.value as SortMode)}
                  className="min-h-[44px] rounded-md border border-border bg-card px-3 text-xs text-foreground cursor-pointer"
                >
                  <option value="total">{COPY.results.sortTotal}</option>
                  <option value="item">{COPY.results.sortItem}</option>
                  <option value="grade">{COPY.results.sortGrade}</option>
                  <option value="local">{COPY.results.sortLocal}</option>
                </select>
              </div>
            </div>
          </div>
        </div>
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
