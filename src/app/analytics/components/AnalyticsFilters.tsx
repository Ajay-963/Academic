"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card } from "@/app/components/ui/Card";
import DateRangeFilter from "@/app/components/ui/DateRangeFilter";
import SemesterSelector from "@/app/components/ui/SemesterSelector";
import {
  resolveDefaultSemesterSelection,
  type CustomDateRangeInput,
  type DateRangePreset,
  type ResolvedDateRangeFilter,
  type SemesterScopeSelection,
} from "@/lib/analytics/filters";
import type { AnalyticsSemesterInput } from "@/lib/analytics/types";

type AnalyticsFiltersProps = {
  semesters: readonly AnalyticsSemesterInput[];
  semesterScope: SemesterScopeSelection;
  selectedSemester: AnalyticsSemesterInput | null;
  preset: DateRangePreset;
  customRange: CustomDateRangeInput;
  resolvedRange: ResolvedDateRangeFilter;
  onSemesterChange: (nextScope: SemesterScopeSelection) => void;
  onPresetChange: (nextPreset: DateRangePreset) => void;
  onCustomRangeChange: (nextRange: CustomDateRangeInput) => void;
  onResetFilters: () => void;
  disabled?: boolean;
};

export default function AnalyticsFilters({
  semesters,
  semesterScope,
  selectedSemester,
  preset,
  customRange,
  resolvedRange,
  onSemesterChange,
  onPresetChange,
  onCustomRangeChange,
  onResetFilters,
  disabled = false,
}: AnalyticsFiltersProps) {
  const defaultScope = resolveDefaultSemesterSelection(semesters);
  const canReset =
    semesterScope !== defaultScope ||
    preset !== "all" ||
    customRange.startDate !== "" ||
    customRange.endDate !== "";

  const showMissingSemesterDatesNote =
    selectedSemester !== null &&
    resolvedRange.selectedSemesterMissingDates &&
    preset !== "selected_semester";

  return (
    <section aria-label="Analytics filters" className="space-y-3">
      <Card variant="muted" padding="md">
        <div className="flex flex-col gap-4 md:grid md:grid-cols-2 md:items-start">
          <SemesterSelector
            semesters={semesters}
            value={semesterScope}
            onChange={onSemesterChange}
            disabled={disabled}
          />

          <DateRangeFilter
            preset={preset}
            customRange={customRange}
            resolved={resolvedRange}
            selectedSemester={selectedSemester}
            onPresetChange={onPresetChange}
            onCustomRangeChange={onCustomRangeChange}
            disabled={disabled}
          />
        </div>

        {canReset && (
          <div className="mt-4 flex justify-end border-t border-border pt-3">
            <button
              type="button"
              onClick={onResetFilters}
              disabled={disabled}
              className="inline-flex min-h-9 items-center justify-center rounded-xl border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Reset filters
            </button>
          </div>
        )}
      </Card>

      {!resolvedRange.validation.isValid &&
        resolvedRange.validation.errorMessage && (
          <AlertBanner variant="error" title="Invalid date range">
            {resolvedRange.validation.errorMessage}
          </AlertBanner>
        )}

      {showMissingSemesterDatesNote && selectedSemester && (
        <AlertBanner variant="info" title="Semester dates not configured">
          {`Semester "${selectedSemester.name}" is missing start and/or end dates. You can still analyze absences using All Dates, relative presets, or a Custom Range.`}
        </AlertBanner>
      )}
    </section>
  );
}
