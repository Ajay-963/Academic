"use client";

import type {
  CustomDateRangeInput,
  DateRangePreset,
  ResolvedDateRangeFilter,
} from "@/lib/analytics/filters";
import type { AnalyticsSemesterInput } from "@/lib/analytics/types";
import { useId } from "react";

export type DateRangeFilterProps = {
  preset: DateRangePreset;
  customRange: CustomDateRangeInput;
  resolved: ResolvedDateRangeFilter;
  selectedSemester: AnalyticsSemesterInput | null;
  onPresetChange: (preset: DateRangePreset) => void;
  onCustomRangeChange: (nextRange: CustomDateRangeInput) => void;
  disabled?: boolean;
  id?: string;
  label?: string;
};

const PRESET_LABELS: Record<DateRangePreset, string> = {
  all: "All Dates",
  last_30_days: "Last 30 Days",
  last_90_days: "Last 90 Days",
  this_month: "This Month",
  selected_semester: "Selected Semester",
  custom: "Custom Range",
};

export default function DateRangeFilter({
  preset,
  customRange,
  resolved,
  selectedSemester,
  onPresetChange,
  onCustomRangeChange,
  disabled = false,
  id,
  label = "Date range",
}: DateRangeFilterProps) {
  const generatedId = useId();
  const presetSelectId = id ?? generatedId;
  const startInputId = `${presetSelectId}-start`;
  const endInputId = `${presetSelectId}-end`;
  const feedbackId = `${presetSelectId}-feedback`;

  const selectedSemesterDisabled = !resolved.canUseSelectedSemester;
  const selectedSemesterOptionSuffix = !selectedSemester
    ? " (Select a semester first)"
    : resolved.selectedSemesterMissingDates
      ? " (Dates not set)"
      : !resolved.canUseSelectedSemester
        ? " (Invalid dates)"
        : "";

  const appliedSummary = !resolved.validation.isValid
    ? "Invalid range — fix dates below"
    : !resolved.appliedRange.startDate && !resolved.appliedRange.endDate
      ? "All available dates"
      : resolved.appliedRange.startDate && resolved.appliedRange.endDate
        ? `${resolved.appliedRange.startDate} to ${resolved.appliedRange.endDate} (inclusive)`
        : resolved.appliedRange.startDate
          ? `From ${resolved.appliedRange.startDate} onward`
          : `Through ${resolved.appliedRange.endDate}`;

  return (
    <div className="min-w-0 space-y-3">
      <div>
        <label
          htmlFor={presetSelectId}
          className="mb-1.5 block text-sm font-medium text-foreground"
        >
          {label}
        </label>

        <select
          id={presetSelectId}
          value={preset}
          onChange={(event) =>
            onPresetChange(event.target.value as DateRangePreset)
          }
          disabled={disabled}
          aria-label={label}
          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
        >
          <option value="all">{PRESET_LABELS.all}</option>
          <option value="last_30_days">{PRESET_LABELS.last_30_days}</option>
          <option value="last_90_days">{PRESET_LABELS.last_90_days}</option>
          <option value="this_month">{PRESET_LABELS.this_month}</option>
          <option
            value="selected_semester"
            disabled={selectedSemesterDisabled}
          >
            {PRESET_LABELS.selected_semester}
            {selectedSemesterOptionSuffix}
          </option>
          <option value="custom">{PRESET_LABELS.custom}</option>
        </select>
      </div>

      {preset === "custom" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label
              htmlFor={startInputId}
              className="mb-1 block text-xs font-medium text-muted-strong"
            >
              Start date (YYYY-MM-DD)
            </label>
            <input
              id={startInputId}
              type="text"
              inputMode="numeric"
              maxLength={10}
              placeholder="YYYY-MM-DD (optional)"
              value={customRange.startDate}
              onChange={(event) =>
                onCustomRangeChange({
                  ...customRange,
                  startDate: event.target.value,
                })
              }
              disabled={disabled}
              aria-invalid={!resolved.validation.isValid}
              aria-describedby={
                !resolved.validation.isValid ? feedbackId : undefined
              }
              className="min-h-10 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>

          <div>
            <label
              htmlFor={endInputId}
              className="mb-1 block text-xs font-medium text-muted-strong"
            >
              End date (YYYY-MM-DD)
            </label>
            <input
              id={endInputId}
              type="text"
              inputMode="numeric"
              maxLength={10}
              placeholder="YYYY-MM-DD (optional)"
              value={customRange.endDate}
              onChange={(event) =>
                onCustomRangeChange({
                  ...customRange,
                  endDate: event.target.value,
                })
              }
              disabled={disabled}
              aria-invalid={!resolved.validation.isValid}
              aria-describedby={
                !resolved.validation.isValid ? feedbackId : undefined
              }
              className="min-h-10 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
            />
          </div>
        </div>
      )}

      <div
        id={feedbackId}
        aria-live="polite"
        className="flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <span
          className={
            resolved.validation.isValid
              ? "text-muted"
              : "font-medium text-red-600 dark:text-red-400"
          }
        >
          {resolved.validation.isValid
            ? `Active span: ${appliedSummary}`
            : resolved.validation.errorMessage}
        </span>

        {resolved.clampedToMinDateBoundary && resolved.validation.isValid && (
          <span className="text-muted">
            Clamped at minimum supported date 0001-01-01.
          </span>
        )}
      </div>
    </div>
  );
}
