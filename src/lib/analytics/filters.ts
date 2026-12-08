import {
  addDaysToIsoDate,
  compareIsoDates,
  formatIsoDateParts,
  getDaysInMonth,
  parseIsoDateParts,
} from "./date-utils";
import type {
  AnalyticsDataWarning,
  AnalyticsSemesterInput,
  AppliedDateRange,
  DateRangeFilter,
} from "./types";

const MIN_ISO_DATE = "0001-01-01";
const MAX_ISO_DATE = "9999-12-31";

export type SemesterScopeSelection = "all" | (string & {});

export type DateRangePreset =
  | "all"
  | "last_30_days"
  | "last_90_days"
  | "this_month"
  | "selected_semester"
  | "custom";

export type CustomDateRangeInput = {
  startDate: string;
  endDate: string;
};

export type FilterValidationState = {
  isValid: boolean;
  errorMessage: string | null;
  warnings: AnalyticsDataWarning[];
};

export type ResolvedDateRangeFilter = {
  preset: DateRangePreset;
  range: DateRangeFilter;
  appliedRange: AppliedDateRange;
  validation: FilterValidationState;
  canUseSelectedSemester: boolean;
  selectedSemesterMissingDates: boolean;
  clampedToMinDateBoundary: boolean;
};

export type AnalyticsFilterState = {
  semesterScope: SemesterScopeSelection;
  preset: DateRangePreset;
  customRange: CustomDateRangeInput;
};

/**
 * Returns the browser/runtime's local calendar date formatted strictly as
 * "YYYY-MM-DD" using local calendar getters. Clamped to 0001-01-01..9999-12-31.
 */
export function getTodayLocalIsoDate(now: Date = new Date()): string {
  const year = now.getFullYear();
  if (!Number.isInteger(year) || year < 1) {
    return MIN_ISO_DATE;
  }
  if (year > 9999) {
    return MAX_ISO_DATE;
  }

  return formatIsoDateParts({
    year,
    month: now.getMonth() + 1,
    day: now.getDate(),
  });
}

/**
 * Returns the UTC calendar date formatted as "YYYY-MM-DD" without relying on
 * browser-local timezone offsets. Clamped to 0001-01-01..9999-12-31.
 */
export function getTodayUtcIsoDate(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  if (!Number.isInteger(year) || year < 1) {
    return MIN_ISO_DATE;
  }
  if (year > 9999) {
    return MAX_ISO_DATE;
  }

  return formatIsoDateParts({
    year,
    month: now.getUTCMonth() + 1,
    day: now.getUTCDate(),
  });
}

/**
 * Sorts semesters for selector display: active semester first, then descending
 * start date (undated last), then alphabetical by name.
 */
export function sortSemestersForSelector(
  semesters: readonly AnalyticsSemesterInput[]
): AnalyticsSemesterInput[] {
  return [...semesters].sort((a, b) => {
    if (a.is_active !== b.is_active) {
      return a.is_active ? -1 : 1;
    }

    const aValidStart = parseIsoDateParts(a.start_date) !== null;
    const bValidStart = parseIsoDateParts(b.start_date) !== null;
    if (aValidStart && bValidStart) {
      const cmp = compareIsoDates(b.start_date!, a.start_date!);
      if (cmp !== null && cmp !== 0) {
        return cmp;
      }
    } else if (aValidStart !== bValidStart) {
      return aValidStart ? -1 : 1;
    }

    if (a.name !== b.name) {
      return a.name.localeCompare(b.name);
    }

    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
}

/**
 * Resolves the default semester selector value:
 * - "all" when multiple semesters exist
 * - the single available semester (preferring active) when 1 exists
 * - "all" when zero semesters exist
 */
export function resolveDefaultSemesterSelection(
  semesters: readonly AnalyticsSemesterInput[]
): SemesterScopeSelection {
  if (semesters.length === 0 || semesters.length > 1) {
    return "all";
  }

  const active = semesters.find((semester) => semester.is_active);
  return active ? active.id : semesters[0]!.id;
}

/**
 * Looks up the currently selected semester object or returns null for "all"/missing.
 */
export function findSelectedSemester(
  semesters: readonly AnalyticsSemesterInput[],
  semesterScope: SemesterScopeSelection
): AnalyticsSemesterInput | null {
  if (semesterScope === "all") {
    return null;
  }

  return semesters.find((semester) => semester.id === semesterScope) ?? null;
}

function hasNonEmptyDateString(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Returns true only when both semester start_date and end_date are strict valid
 * YYYY-MM-DD strings with start_date <= end_date.
 */
export function hasValidSemesterDateRange(
  semester: AnalyticsSemesterInput | null | undefined
): boolean {
  if (!semester) {
    return false;
  }

  if (
    parseIsoDateParts(semester.start_date) === null ||
    parseIsoDateParts(semester.end_date) === null
  ) {
    return false;
  }

  const order = compareIsoDates(semester.start_date!, semester.end_date!);
  return order !== null && order <= 0;
}

/**
 * Updates the active date preset deterministically when semester scope changes.
 */
export function reconcileDatePresetOnSemesterChange(
  currentPreset: DateRangePreset,
  nextSemester: AnalyticsSemesterInput | null
): DateRangePreset {
  if (currentPreset !== "selected_semester") {
    return currentPreset;
  }

  return hasValidSemesterDateRange(nextSemester)
    ? "selected_semester"
    : "all";
}

/**
 * Preserves still-valid semester, date preset, and custom range selections after
 * a dataset refresh. Falls back to the default semester if the previously selected
 * semester was removed, and reconciles `selected_semester` if dates are missing/invalid.
 * Never mutates invalid custom range dates.
 */
export function reconcileFiltersOnRefresh(
  current: AnalyticsFilterState,
  nextSemesters: readonly AnalyticsSemesterInput[]
): AnalyticsFilterState {
  const stillExists =
    current.semesterScope === "all" ||
    nextSemesters.some((semester) => semester.id === current.semesterScope);

  const nextScope = stillExists
    ? current.semesterScope
    : resolveDefaultSemesterSelection(nextSemesters);

  const nextSemester = findSelectedSemester(nextSemesters, nextScope);
  const nextPreset = reconcileDatePresetOnSemesterChange(
    current.preset,
    nextSemester
  );

  return {
    semesterScope: nextScope,
    preset: nextPreset,
    customRange: current.customRange,
  };
}

/**
 * Resolves a controlled date-range filter preset into inclusive YYYY-MM-DD bounds,
 * appliedRange, and structured validation feedback without mutating or swapping inputs.
 */
export function resolveDateRangeForPreset(input: {
  preset: DateRangePreset;
  referenceDate: string;
  selectedSemester?: AnalyticsSemesterInput | null;
  customRange?: CustomDateRangeInput;
}): ResolvedDateRangeFilter {
  const selectedSemester = input.selectedSemester ?? null;
  const canUseSelectedSemester = hasValidSemesterDateRange(selectedSemester);
  const selectedSemesterMissingDates =
    selectedSemester !== null &&
    (!hasNonEmptyDateString(selectedSemester.start_date) ||
      !hasNonEmptyDateString(selectedSemester.end_date));

  const baseMeta = {
    preset: input.preset,
    canUseSelectedSemester,
    selectedSemesterMissingDates,
    clampedToMinDateBoundary: false,
  };

  if (input.preset === "all") {
    return {
      ...baseMeta,
      range: { startDate: null, endDate: null },
      appliedRange: { startDate: null, endDate: null, isValid: true },
      validation: { isValid: true, errorMessage: null, warnings: [] },
    };
  }

  if (
    input.preset === "last_30_days" ||
    input.preset === "last_90_days" ||
    input.preset === "this_month"
  ) {
    const refParts = parseIsoDateParts(input.referenceDate);
    if (!refParts) {
      return {
        ...baseMeta,
        range: { startDate: null, endDate: null },
        appliedRange: { startDate: null, endDate: null, isValid: false },
        validation: {
          isValid: false,
          errorMessage:
            "Reference date must be a valid YYYY-MM-DD date within 0001-01-01..9999-12-31.",
          warnings: [
            {
              code: "INVALID_DATE_RANGE",
              message: `Invalid reference date "${String(input.referenceDate)}" for date preset.`,
            },
          ],
        },
      };
    }

    if (input.preset === "last_30_days" || input.preset === "last_90_days") {
      const lookbackDays = input.preset === "last_30_days" ? -29 : -89;
      const shiftedStart = addDaysToIsoDate(input.referenceDate, lookbackDays);
      const startDate = shiftedStart ?? MIN_ISO_DATE;
      const endDate = input.referenceDate;

      return {
        ...baseMeta,
        clampedToMinDateBoundary: shiftedStart === null,
        range: { startDate, endDate },
        appliedRange: { startDate, endDate, isValid: true },
        validation: { isValid: true, errorMessage: null, warnings: [] },
      };
    }

    const startDate = formatIsoDateParts({
      year: refParts.year,
      month: refParts.month,
      day: 1,
    });
    const endDate = formatIsoDateParts({
      year: refParts.year,
      month: refParts.month,
      day: getDaysInMonth(refParts.year, refParts.month),
    });

    return {
      ...baseMeta,
      range: { startDate, endDate },
      appliedRange: { startDate, endDate, isValid: true },
      validation: { isValid: true, errorMessage: null, warnings: [] },
    };
  }

  if (input.preset === "selected_semester") {
    if (!selectedSemester) {
      return {
        ...baseMeta,
        range: { startDate: null, endDate: null },
        appliedRange: { startDate: null, endDate: null, isValid: false },
        validation: {
          isValid: false,
          errorMessage:
            "Select an individual semester to filter by its semester dates.",
          warnings: [
            {
              code: "INVALID_DATE_RANGE",
              message:
                "Selected Semester date preset requires an individual semester selection.",
            },
          ],
        },
      };
    }

    if (
      !hasNonEmptyDateString(selectedSemester.start_date) ||
      !hasNonEmptyDateString(selectedSemester.end_date)
    ) {
      return {
        ...baseMeta,
        range: { startDate: null, endDate: null },
        appliedRange: { startDate: null, endDate: null, isValid: false },
        validation: {
          isValid: false,
          errorMessage: `Semester "${selectedSemester.name}" does not have both start and end dates configured.`,
          warnings: [
            {
              code: "MISSING_SEMESTER_DATES",
              message: `Semester "${selectedSemester.name}" is missing start and/or end dates.`,
              entityId: selectedSemester.id,
            },
          ],
        },
      };
    }

    const startParts = parseIsoDateParts(selectedSemester.start_date);
    const endParts = parseIsoDateParts(selectedSemester.end_date);
    if (!startParts || !endParts) {
      return {
        ...baseMeta,
        range: { startDate: null, endDate: null },
        appliedRange: { startDate: null, endDate: null, isValid: false },
        validation: {
          isValid: false,
          errorMessage: `Semester "${selectedSemester.name}" contains invalid calendar dates.`,
          warnings: [
            {
              code: "INVALID_DATE_RANGE",
              message: `Semester "${selectedSemester.name}" has invalid start/end dates.`,
              entityId: selectedSemester.id,
            },
          ],
        },
      };
    }

    const order = compareIsoDates(
      selectedSemester.start_date,
      selectedSemester.end_date
    );
    if (order === null || order > 0) {
      return {
        ...baseMeta,
        range: {
          startDate: selectedSemester.start_date,
          endDate: selectedSemester.end_date,
        },
        appliedRange: {
          startDate: selectedSemester.start_date,
          endDate: selectedSemester.end_date,
          isValid: false,
        },
        validation: {
          isValid: false,
          errorMessage: `Semester "${selectedSemester.name}" start date cannot be after its end date.`,
          warnings: [
            {
              code: "INVALID_DATE_RANGE",
              message: `Semester "${selectedSemester.name}" start_date is after end_date.`,
              entityId: selectedSemester.id,
            },
          ],
        },
      };
    }

    return {
      ...baseMeta,
      range: {
        startDate: selectedSemester.start_date,
        endDate: selectedSemester.end_date,
      },
      appliedRange: {
        startDate: selectedSemester.start_date,
        endDate: selectedSemester.end_date,
        isValid: true,
      },
      validation: { isValid: true, errorMessage: null, warnings: [] },
    };
  }

  // Custom date range: supports start-only, end-only, open, and closed inclusive ranges.
  const rawStart = input.customRange?.startDate ?? "";
  const rawEnd = input.customRange?.endDate ?? "";
  const startDate = rawStart.length > 0 ? rawStart : null;
  const endDate = rawEnd.length > 0 ? rawEnd : null;

  const warnings: AnalyticsDataWarning[] = [];
  const startValid = startDate === null || parseIsoDateParts(startDate) !== null;
  const endValid = endDate === null || parseIsoDateParts(endDate) !== null;

  if (!startValid) {
    warnings.push({
      code: "INVALID_DATE_RANGE",
      message: `Custom startDate "${rawStart}" is not a valid YYYY-MM-DD date within 0001-01-01..9999-12-31.`,
    });
  }

  if (!endValid) {
    warnings.push({
      code: "INVALID_DATE_RANGE",
      message: `Custom endDate "${rawEnd}" is not a valid YYYY-MM-DD date within 0001-01-01..9999-12-31.`,
    });
  }

  if (!startValid || !endValid) {
    return {
      ...baseMeta,
      range: { startDate, endDate },
      appliedRange: { startDate, endDate, isValid: false },
      validation: {
        isValid: false,
        errorMessage:
          "Enter valid YYYY-MM-DD dates between 0001-01-01 and 9999-12-31.",
        warnings,
      },
    };
  }

  if (
    startDate !== null &&
    endDate !== null &&
    (compareIsoDates(startDate, endDate) ?? 1) > 0
  ) {
    return {
      ...baseMeta,
      range: { startDate, endDate },
      appliedRange: { startDate, endDate, isValid: false },
      validation: {
        isValid: false,
        errorMessage:
          "Start date cannot be after end date. Dates were not swapped.",
        warnings: [
          {
            code: "INVALID_DATE_RANGE",
            message: `Custom range startDate "${startDate}" cannot be after endDate "${endDate}".`,
          },
        ],
      },
    };
  }

  return {
    ...baseMeta,
    range: { startDate, endDate },
    appliedRange: { startDate, endDate, isValid: true },
    validation: { isValid: true, errorMessage: null, warnings: [] },
  };
}
