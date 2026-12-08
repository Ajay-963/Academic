import {
  compareIsoDates,
  enumerateIsoWeeksInRange,
  enumerateMonthsInRange,
  getIsoWeekdayFromDate,
  getIsoWeekInfo,
  getMonthInfo,
  getWeekdayLabel,
  parseIsoDateParts,
} from "./date-utils";
import type {
  AnalyticsAbsenceInput,
  AnalyticsDataWarning,
  AnalyticsReasonInput,
  AppliedDateRange,
  DateRangeFilter,
  FilteredAbsencesResult,
  IsoWeekday,
  MonthlyAbsenceBucket,
  MonthlyAbsenceTrendResult,
  ReasonBreakdownItem,
  ReasonBreakdownResult,
  TrendBucketOptions,
  WeekdayAbsenceBucket,
  WeekdayDistributionResult,
  WeeklyAbsenceBucket,
  WeeklyAbsenceTrendResult,
} from "./types";

const ISO_WEEKDAYS: readonly IsoWeekday[] = [1, 2, 3, 4, 5, 6, 7];

function validateDateRangeFilter(range?: DateRangeFilter): {
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
} {
  const startDate = range?.startDate ?? null;
  const endDate = range?.endDate ?? null;
  const warnings: AnalyticsDataWarning[] = [];

  if (startDate !== null && parseIsoDateParts(startDate) === null) {
    warnings.push({
      code: "INVALID_DATE_RANGE",
      message: `Invalid startDate "${startDate}" provided to date range filter.`,
    });
  }

  if (endDate !== null && parseIsoDateParts(endDate) === null) {
    warnings.push({
      code: "INVALID_DATE_RANGE",
      message: `Invalid endDate "${endDate}" provided to date range filter.`,
    });
  }

  if (
    warnings.length === 0 &&
    startDate !== null &&
    endDate !== null &&
    (compareIsoDates(startDate, endDate) ?? 1) > 0
  ) {
    warnings.push({
      code: "INVALID_DATE_RANGE",
      message: `Date range startDate "${startDate}" cannot be after endDate "${endDate}".`,
    });
  }

  return {
    appliedRange: {
      startDate,
      endDate,
      isValid: warnings.length === 0,
    },
    warnings,
  };
}

function compareStringsDeterministic(a: string, b: string): number {
  if (a < b) {
    return -1;
  }
  if (a > b) {
    return 1;
  }
  return 0;
}

/**
 * Filters absence records inclusively by an optional [startDate, endDate] range.
 * Invalid-date absence records are separated into `invalidAbsences` with warnings
 * and are never silently discarded.
 */
export function filterAbsencesByDateRange(
  absences: readonly AnalyticsAbsenceInput[],
  range?: DateRangeFilter
): FilteredAbsencesResult {
  const { appliedRange, warnings: rangeWarnings } =
    validateDateRangeFilter(range);
  const warnings: AnalyticsDataWarning[] = [...rangeWarnings];
  const matched: AnalyticsAbsenceInput[] = [];
  const invalidAbsences: AnalyticsAbsenceInput[] = [];
  let excludedOutOfRangeCount = 0;

  for (const absence of absences) {
    if (parseIsoDateParts(absence.date) === null) {
      invalidAbsences.push(absence);
      warnings.push({
        code: "INVALID_ABSENCE_DATE",
        message: `Absence "${absence.id}" has an invalid calendar date "${String(absence.date)}".`,
        entityId: absence.id,
      });
      continue;
    }

    if (!appliedRange.isValid) {
      continue;
    }

    const matchesStart =
      appliedRange.startDate === null ||
      (compareIsoDates(absence.date, appliedRange.startDate) ?? -1) >= 0;
    const matchesEnd =
      appliedRange.endDate === null ||
      (compareIsoDates(absence.date, appliedRange.endDate) ?? 1) <= 0;

    if (matchesStart && matchesEnd) {
      matched.push(absence);
    } else {
      excludedOutOfRangeCount += 1;
    }
  }

  return {
    matched,
    excludedOutOfRangeCount,
    invalidAbsences,
    totalInputCount: absences.length,
    appliedRange,
    warnings,
  };
}

/**
 * Aggregates logged absences by ISO-8601 week (Monday–Sunday) in chronological order.
 * Zero-fills empty weeks only when `fillEmptyBuckets` is true and both valid
 * `startDate` and `endDate` are provided; zero-filled buckets mark `hasRecordedAbsences: false`.
 */
export function calculateWeeklyAbsenceTrends(
  absences: readonly AnalyticsAbsenceInput[],
  options?: TrendBucketOptions
): WeeklyAbsenceTrendResult {
  const filtered = filterAbsencesByDateRange(absences, options?.range);
  const warnings: AnalyticsDataWarning[] = [...filtered.warnings];

  const grouped = new Map<
    string,
    {
      isoYear: number;
      isoWeek: number;
      weekStart: string | null;
      weekEnd: string | null;
      isPartialBoundary: boolean;
      count: number;
    }
  >();

  for (const absence of filtered.matched) {
    const info = getIsoWeekInfo(absence.date);
    if (!info) {
      continue;
    }

    const existing = grouped.get(info.key);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(info.key, {
        isoYear: info.isoYear,
        isoWeek: info.isoWeek,
        weekStart: info.weekStart,
        weekEnd: info.weekEnd,
        isPartialBoundary: info.isPartialBoundary,
        count: 1,
      });
    }
  }

  const canZeroFill =
    options?.fillEmptyBuckets === true &&
    filtered.appliedRange.isValid &&
    filtered.appliedRange.startDate !== null &&
    filtered.appliedRange.endDate !== null;

  let buckets: WeeklyAbsenceBucket[];

  if (canZeroFill) {
    const weeks = enumerateIsoWeeksInRange(
      filtered.appliedRange.startDate!,
      filtered.appliedRange.endDate!
    );

    buckets = weeks.map((week) => {
      const count = grouped.get(week.key)?.count ?? 0;
      return {
        weekKey: week.key,
        isoYear: week.isoYear,
        isoWeek: week.isoWeek,
        weekStart: week.weekStart,
        weekEnd: week.weekEnd,
        isPartialBoundary: week.isPartialBoundary,
        absenceCount: count,
        hasRecordedAbsences: count > 0,
      };
    });
  } else {
    buckets = Array.from(grouped.entries())
      .sort(
        ([, a], [, b]) => a.isoYear - b.isoYear || a.isoWeek - b.isoWeek
      )
      .map(([weekKey, entry]) => ({
        weekKey,
        isoYear: entry.isoYear,
        isoWeek: entry.isoWeek,
        weekStart: entry.weekStart,
        weekEnd: entry.weekEnd,
        isPartialBoundary: entry.isPartialBoundary,
        absenceCount: entry.count,
        hasRecordedAbsences: true,
      }));
  }

  for (const bucket of buckets) {
    if (bucket.isPartialBoundary) {
      warnings.push({
        code: "PARTIAL_BOUNDARY_WEEK",
        message: `ISO week "${bucket.weekKey}" crosses the supported 0001-01-01..9999-12-31 calendar boundary.`,
        entityId: bucket.weekKey,
      });
    }
  }

  return {
    buckets,
    totalMatchedAbsences: filtered.matched.length,
    invalidAbsences: filtered.invalidAbsences,
    appliedRange: filtered.appliedRange,
    warnings,
  };
}

/**
 * Aggregates logged absences by calendar month ("YYYY-MM") in chronological order.
 * Zero-fills empty months only when `fillEmptyBuckets` is true and both valid
 * `startDate` and `endDate` are provided; zero-filled buckets mark `hasRecordedAbsences: false`.
 */
export function calculateMonthlyAbsenceTrends(
  absences: readonly AnalyticsAbsenceInput[],
  options?: TrendBucketOptions
): MonthlyAbsenceTrendResult {
  const filtered = filterAbsencesByDateRange(absences, options?.range);

  const grouped = new Map<
    string,
    {
      year: number;
      month: number;
      label: string;
      count: number;
    }
  >();

  for (const absence of filtered.matched) {
    const info = getMonthInfo(absence.date);
    if (!info) {
      continue;
    }

    const existing = grouped.get(info.key);
    if (existing) {
      existing.count += 1;
    } else {
      grouped.set(info.key, {
        year: info.year,
        month: info.month,
        label: info.label,
        count: 1,
      });
    }
  }

  const canZeroFill =
    options?.fillEmptyBuckets === true &&
    filtered.appliedRange.isValid &&
    filtered.appliedRange.startDate !== null &&
    filtered.appliedRange.endDate !== null;

  let buckets: MonthlyAbsenceBucket[];

  if (canZeroFill) {
    const months = enumerateMonthsInRange(
      filtered.appliedRange.startDate!,
      filtered.appliedRange.endDate!
    );

    buckets = months.map((monthInfo) => {
      const count = grouped.get(monthInfo.key)?.count ?? 0;
      return {
        monthKey: monthInfo.key,
        year: monthInfo.year,
        month: monthInfo.month,
        label: monthInfo.label,
        absenceCount: count,
        hasRecordedAbsences: count > 0,
      };
    });
  } else {
    buckets = Array.from(grouped.entries())
      .sort(([, a], [, b]) => a.year - b.year || a.month - b.month)
      .map(([monthKey, entry]) => ({
        monthKey,
        year: entry.year,
        month: entry.month,
        label: entry.label,
        absenceCount: entry.count,
        hasRecordedAbsences: true,
      }));
  }

  return {
    buckets,
    totalMatchedAbsences: filtered.matched.length,
    invalidAbsences: filtered.invalidAbsences,
    appliedRange: filtered.appliedRange,
    warnings: filtered.warnings,
  };
}

/**
 * Computes logged absence counts and share percentages across all 7 ISO weekdays
 * ordered Monday (1) through Sunday (7).
 */
export function calculateWeekdayAbsenceDistribution(
  absences: readonly AnalyticsAbsenceInput[],
  options?: { range?: DateRangeFilter }
): WeekdayDistributionResult {
  const filtered = filterAbsencesByDateRange(absences, options?.range);
  const counts = new Map<IsoWeekday, number>();

  for (const day of ISO_WEEKDAYS) {
    counts.set(day, 0);
  }

  for (const absence of filtered.matched) {
    const day = getIsoWeekdayFromDate(absence.date);
    if (day !== null) {
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
  }

  const totalMatchedAbsences = filtered.matched.length;
  const buckets: WeekdayAbsenceBucket[] = ISO_WEEKDAYS.map((day) => {
    const count = counts.get(day) ?? 0;
    return {
      dayOfWeek: day,
      label: getWeekdayLabel(day, "long"),
      shortLabel: getWeekdayLabel(day, "short"),
      absenceCount: count,
      sharePercentage:
        totalMatchedAbsences > 0 ? (count / totalMatchedAbsences) * 100 : 0,
    };
  });

  return {
    buckets,
    totalMatchedAbsences,
    invalidAbsences: filtered.invalidAbsences,
    appliedRange: filtered.appliedRange,
    warnings: filtered.warnings,
  };
}

/**
 * Aggregates logged absences by absence reason.
 * Maps null/undefined `reason_id` to "Unspecified", and missing references to
 * "Unknown reason" with UNKNOWN_REASON_REFERENCE warnings.
 */
export function calculateAbsenceReasonBreakdown(
  absences: readonly AnalyticsAbsenceInput[],
  reasons: readonly AnalyticsReasonInput[],
  options?: { range?: DateRangeFilter }
): ReasonBreakdownResult {
  const filtered = filterAbsencesByDateRange(absences, options?.range);
  const warnings: AnalyticsDataWarning[] = [...filtered.warnings];

  const reasonNameById = new Map<string, string>();
  for (const reason of reasons) {
    if (!reasonNameById.has(reason.id)) {
      reasonNameById.set(reason.id, reason.name);
    }
  }

  type ReasonAccumulator = {
    reasonId: string | null;
    reasonName: string;
    isUnspecified: boolean;
    isUnknownReference: boolean;
    absenceCount: number;
  };

  const groups = new Map<string, ReasonAccumulator>();
  let unspecifiedCount = 0;
  let unknownReferenceCount = 0;

  for (const absence of filtered.matched) {
    const reasonId = absence.reason_id ?? null;

    if (reasonId === null) {
      unspecifiedCount += 1;
      const key = "unspecified";
      const existing = groups.get(key);
      if (existing) {
        existing.absenceCount += 1;
      } else {
        groups.set(key, {
          reasonId: null,
          reasonName: "Unspecified",
          isUnspecified: true,
          isUnknownReference: false,
          absenceCount: 1,
        });
      }
      continue;
    }

    const knownName = reasonNameById.get(reasonId);
    if (knownName !== undefined) {
      const key = `known:${reasonId}`;
      const existing = groups.get(key);
      if (existing) {
        existing.absenceCount += 1;
      } else {
        groups.set(key, {
          reasonId,
          reasonName: knownName,
          isUnspecified: false,
          isUnknownReference: false,
          absenceCount: 1,
        });
      }
      continue;
    }

    unknownReferenceCount += 1;
    warnings.push({
      code: "UNKNOWN_REASON_REFERENCE",
      message: `Absence "${absence.id}" references unknown reason_id "${reasonId}".`,
      entityId: absence.id,
    });

    const key = `unknown:${reasonId}`;
    const existing = groups.get(key);
    if (existing) {
      existing.absenceCount += 1;
    } else {
      groups.set(key, {
        reasonId,
        reasonName: "Unknown reason",
        isUnspecified: false,
        isUnknownReference: true,
        absenceCount: 1,
      });
    }
  }

  const totalMatchedAbsences = filtered.matched.length;
  const items: ReasonBreakdownItem[] = Array.from(groups.values())
    .sort((a, b) => {
      if (b.absenceCount !== a.absenceCount) {
        return b.absenceCount - a.absenceCount;
      }

      const aSpecial = a.isUnspecified ? 1 : a.isUnknownReference ? 2 : 0;
      const bSpecial = b.isUnspecified ? 1 : b.isUnknownReference ? 2 : 0;
      if (aSpecial !== bSpecial) {
        return aSpecial - bSpecial;
      }

      const nameOrder = compareStringsDeterministic(a.reasonName, b.reasonName);
      if (nameOrder !== 0) {
        return nameOrder;
      }

      return compareStringsDeterministic(a.reasonId ?? "", b.reasonId ?? "");
    })
    .map((group) => ({
      ...group,
      sharePercentage:
        totalMatchedAbsences > 0
          ? (group.absenceCount / totalMatchedAbsences) * 100
          : 0,
    }));

  return {
    items,
    totalMatchedAbsences,
    unspecifiedCount,
    unknownReferenceCount,
    invalidAbsences: filtered.invalidAbsences,
    appliedRange: filtered.appliedRange,
    warnings,
  };
}
