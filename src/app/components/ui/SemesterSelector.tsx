"use client";

import {
  sortSemestersForSelector,
  type SemesterScopeSelection,
} from "@/lib/analytics/filters";
import type { AnalyticsSemesterInput } from "@/lib/analytics/types";
import { useId, useMemo } from "react";

export type SemesterSelectorProps = {
  semesters: readonly AnalyticsSemesterInput[];
  value: SemesterScopeSelection;
  onChange: (value: SemesterScopeSelection) => void;
  includeAllOption?: boolean;
  allOptionLabel?: string;
  disabled?: boolean;
  id?: string;
  label?: string;
};

export default function SemesterSelector({
  semesters,
  value,
  onChange,
  includeAllOption = true,
  allOptionLabel = "All Semesters",
  disabled = false,
  id,
  label = "Semester scope",
}: SemesterSelectorProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  const sortedSemesters = useMemo(
    () => sortSemestersForSelector(semesters),
    [semesters]
  );

  const hasSemesters = sortedSemesters.length > 0;
  const isDisabled = disabled || !hasSemesters;

  const resolvedSelectValue = useMemo(() => {
    if (!hasSemesters) {
      return "all";
    }
    if (value === "all" && includeAllOption) {
      return "all";
    }
    const exists = sortedSemesters.some((semester) => semester.id === value);
    if (exists) {
      return value;
    }
    return includeAllOption ? "all" : sortedSemesters[0]!.id;
  }, [hasSemesters, includeAllOption, sortedSemesters, value]);

  return (
    <div className="min-w-0">
      <label
        htmlFor={selectId}
        className="mb-1.5 block text-sm font-medium text-foreground"
      >
        {label}
      </label>

      <select
        id={selectId}
        value={resolvedSelectValue}
        onChange={(event) => onChange(event.target.value)}
        disabled={isDisabled}
        aria-label={label}
        className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
      >
        {!hasSemesters ? (
          <option value="all">No semesters available</option>
        ) : (
          <>
            {includeAllOption && (
              <option value="all">
                {allOptionLabel} ({sortedSemesters.length})
              </option>
            )}

            {sortedSemesters.map((semester) => {
              const activeTag = semester.is_active ? " (Active)" : "";
              const datesTag =
                !semester.start_date || !semester.end_date
                  ? " — Dates not set"
                  : "";

              return (
                <option key={semester.id} value={semester.id}>
                  {semester.name}
                  {activeTag}
                  {datesTag}
                </option>
              );
            })}
          </>
        )}
      </select>
    </div>
  );
}
