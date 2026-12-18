import React from 'react';
import { Lock, SlidersHorizontal } from 'lucide-react';
import { COPY } from '../copy';
import type { ConditionFloor } from '../lib/store';

export type SortMode = 'total' | 'item' | 'grade' | 'local';

interface FilterBarProps {
  gradeFilter: ConditionFloor;
  shipsOnly: boolean;
  inStockOnly: boolean;
  sortBy: SortMode;
  onGradeChange: (val: ConditionFloor) => void;
  onToggleShips: () => void;
  onToggleInStock: () => void;
  onSortChange: (val: SortMode) => void;
  onOpenGrades: () => void;
}

export const FilterBar: React.FC<FilterBarProps> = ({
  gradeFilter,
  shipsOnly,
  inStockOnly,
  sortBy,
  onGradeChange,
  onToggleShips,
  onToggleInStock,
  onSortChange,
  onOpenGrades,
}) => {
  return (
    <div className="sticky top-16 z-30 -mx-4 mt-4 border-y border-border bg-background/95 px-4 py-2.5 backdrop-blur-md sm:-mx-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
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
        </div>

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
  );
};
