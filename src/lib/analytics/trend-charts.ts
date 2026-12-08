import {
  calculateAbsenceReasonBreakdown,
  calculateMonthlyAbsenceTrends,
  calculateWeekdayAbsenceDistribution,
  calculateWeeklyAbsenceTrends,
} from "./absence-trends";
import { compareIsoDates, getDaysInMonth, parseIsoDateParts } from "./date-utils";
import { findSelectedSemester, type ResolvedDateRangeFilter, type SemesterScopeSelection } from "./filters";
import { getCalendarDayDifference } from "./pace-predictor";
import type {
  AnalyticsDataWarning,
  AnalyticsDataset,
  AppliedDateRange,
  MonthlyAbsenceBucket,
  ReasonBreakdownResult,
  WeekdayDistributionResult,
  WeeklyAbsenceBucket,
} from "./types";

/**
 * Maximum bounded span (inclusive calendar days) for zero-filling empty chart periods
 * so extreme synthetic custom ranges (e.g. 0001-01-01..9999-12-31) do not generate
 * hundreds of thousands of empty SVG bars.
 */
export const MAX_TREND_ZERO_FILL_DAYS = 1096;

/**
 * Computes the SVG width matching `viewBox` for weekly/monthly trend bar charts
 * so long ranges trigger horizontal scrolling instead of compressing bars and text.
 */
export function computeTrendChartSvgWidth(
  pointCount: number,
  granularity: "weekly" | "monthly"
): number {
  const paddingLeft = 34;
  const paddingRight = 16;
  const minStep = granularity === "weekly" ? 48 : 58;
  const safeCount = Math.max(0, Math.floor(pointCount));

  return Math.max(540, paddingLeft + paddingRight + safeCount * minStep);
}

export type TrendChartPoint = {
  key: string;
  label: string;
  compactLabel: string;
  rangeDescription: string;
  count: number;
  hasRecordedAbsences: boolean;
  countLabel: string;
  isPartialRangeEdge: boolean;
  isPartialBoundary: boolean;
  boundaryNote: string | null;
};

export type TrendSeriesSummary = {
  points: TrendChartPoint[];
  totalMatchedAbsences: number;
  maxCount: number;
  isBoundedZeroFillActive: boolean;
  zeroFillSkippedForLargeSpan: boolean;
  appliedRange: AppliedDateRange;
  invalidAbsenceCount: number;
  warnings: AnalyticsDataWarning[];
};

export type ScopedAbsenceTrendsView = {
  weekly: TrendSeriesSummary;
  monthly: TrendSeriesSummary;
  weekday: WeekdayDistributionResult;
  reason: ReasonBreakdownResult;
  scopedAbsenceCount: number;
  warnings: AnalyticsDataWarning[];
};

function formatShortIsoDate(isoDate: string): string {
  const parts = parseIsoDateParts(isoDate);
  if (!parts) {
    return isoDate;
  }

  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ] as const;

  return `${months[parts.month - 1]} ${parts.day}, ${String(parts.year).padStart(4, "0")}`;
}

export function formatLoggedAbsenceCountLabel(
  count: number,
  hasRecordedAbsences: boolean
): string {
  if (!hasRecordedAbsences || count === 0) {
    return "0 absences logged";
  }

  return count === 1 ? "1 absence logged" : `${count} absences logged`;
}

/**
 * Maps a WeeklyAbsenceBucket into display-ready chart coordinates and honest labels,
 * handling partial boundary weeks (`weekStart === null` / `weekEnd === null`) and
 * partial weeks clipped by the active bounded date range.
 */
export function mapWeeklyBucketToChartPoint(
  bucket: WeeklyAbsenceBucket,
  appliedRange: AppliedDateRange
): TrendChartPoint {
  const compactLabel = `W${String(bucket.isoWeek).padStart(2, "0")}`;
  const label = bucket.weekKey;
  const countLabel = formatLoggedAbsenceCountLabel(
    bucket.absenceCount,
    bucket.hasRecordedAbsences
  );

  if (bucket.isPartialBoundary) {
    const startText =
      bucket.weekStart !== null
        ? formatShortIsoDate(bucket.weekStart)
        : "Before 0001-01-01";
    const endText =
      bucket.weekEnd !== null
        ? formatShortIsoDate(bucket.weekEnd)
        : "Beyond 9999-12-31";

    return {
      key: bucket.weekKey,
      label,
      compactLabel,
      rangeDescription: `${startText} – ${endText}`,
      count: bucket.absenceCount,
      hasRecordedAbsences: bucket.hasRecordedAbsences,
      countLabel,
      isPartialRangeEdge: true,
      isPartialBoundary: true,
      boundaryNote:
        bucket.weekEnd === null
          ? "Partial calendar boundary (week extends past 9999-12-31)"
          : "Partial calendar boundary (week begins before 0001-01-01)",
    };
  }

  const rawStart = bucket.weekStart!;
  const rawEnd = bucket.weekEnd!;

  let effectiveStart = rawStart;
  let effectiveEnd = rawEnd;
  let isPartialRangeEdge = false;

  if (appliedRange.isValid) {
    if (
      appliedRange.startDate !== null &&
      (compareIsoDates(rawStart, appliedRange.startDate) ?? 0) < 0 &&
      (compareIsoDates(rawEnd, appliedRange.startDate) ?? -1) >= 0
    ) {
      effectiveStart = appliedRange.startDate;
      isPartialRangeEdge = true;
    }

    if (
      appliedRange.endDate !== null &&
      (compareIsoDates(rawEnd, appliedRange.endDate) ?? 0) > 0 &&
      (compareIsoDates(rawStart, appliedRange.endDate) ?? 1) <= 0
    ) {
      effectiveEnd = appliedRange.endDate;
      isPartialRangeEdge = true;
    }
  }

  const rangeDescription = isPartialRangeEdge
    ? `${formatShortIsoDate(effectiveStart)} – ${formatShortIsoDate(effectiveEnd)} (partial week in range; ISO Mon ${rawStart}–Sun ${rawEnd})`
    : `${formatShortIsoDate(rawStart)} – ${formatShortIsoDate(rawEnd)}`;

  return {
    key: bucket.weekKey,
    label,
    compactLabel,
    rangeDescription,
    count: bucket.absenceCount,
    hasRecordedAbsences: bucket.hasRecordedAbsences,
    countLabel,
    isPartialRangeEdge,
    isPartialBoundary: false,
    boundaryNote: isPartialRangeEdge
      ? "Partial ISO week overlapping filter boundary"
      : null,
  };
}

/**
 * Maps a MonthlyAbsenceBucket into display-ready chart data, detecting partial first
 * or last months when clipped by a valid date range.
 */
export function mapMonthlyBucketToChartPoint(
  bucket: MonthlyAbsenceBucket,
  appliedRange: AppliedDateRange
): TrendChartPoint {
  const yearStr = String(bucket.year).padStart(4, "0");
  const monthStr = String(bucket.month).padStart(2, "0");
  const monthStart = `${yearStr}-${monthStr}-01`;
  const monthEnd = `${yearStr}-${monthStr}-${String(
    getDaysInMonth(bucket.year, bucket.month)
  ).padStart(2, "0")}`;

  let effectiveStart = monthStart;
  let effectiveEnd = monthEnd;
  let isPartialRangeEdge = false;

  if (appliedRange.isValid) {
    if (
      appliedRange.startDate !== null &&
      (compareIsoDates(monthStart, appliedRange.startDate) ?? 0) < 0 &&
      (compareIsoDates(monthEnd, appliedRange.startDate) ?? -1) >= 0
    ) {
      effectiveStart = appliedRange.startDate;
      isPartialRangeEdge = true;
    }

    if (
      appliedRange.endDate !== null &&
      (compareIsoDates(monthEnd, appliedRange.endDate) ?? 0) > 0 &&
      (compareIsoDates(monthStart, appliedRange.endDate) ?? 1) <= 0
    ) {
      effectiveEnd = appliedRange.endDate;
      isPartialRangeEdge = true;
    }
  }

  const compactLabel = bucket.label.split(" ")[0] ?? bucket.label;
  const countLabel = formatLoggedAbsenceCountLabel(
    bucket.absenceCount,
    bucket.hasRecordedAbsences
  );

  return {
    key: bucket.monthKey,
    label: bucket.label,
    compactLabel,
    rangeDescription: isPartialRangeEdge
      ? `${formatShortIsoDate(effectiveStart)} – ${formatShortIsoDate(effectiveEnd)} (partial month in range)`
      : `${formatShortIsoDate(monthStart)} – ${formatShortIsoDate(monthEnd)}`,
    count: bucket.absenceCount,
    hasRecordedAbsences: bucket.hasRecordedAbsences,
    countLabel,
    isPartialRangeEdge,
    isPartialBoundary: false,
    boundaryNote: isPartialRangeEdge
      ? "Partial calendar month overlapping filter boundary"
      : null,
  };
}

function deduplicateWarnings(
  warnings: readonly AnalyticsDataWarning[]
): AnalyticsDataWarning[] {
  const seen = new Set<string>();
  const result: AnalyticsDataWarning[] = [];

  for (const warning of warnings) {
    const key = `${warning.code}::${warning.entityId ?? ""}::${warning.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(warning);
    }
  }

  return result;
}

/**
 * Computes Weekly, Monthly, Weekday, and Reason trend views strictly from a single
 * dataset snapshot and controlled semester/date-range filters.
 */
export function buildScopedAbsenceTrendsView(
  dataset: AnalyticsDataset,
  semesterScope: SemesterScopeSelection,
  resolvedRange: ResolvedDateRangeFilter
): ScopedAbsenceTrendsView {
  const selectedSemester = findSelectedSemester(
    dataset.semesters,
    semesterScope
  );

  const scopedCourseIds = new Set(
    (selectedSemester
      ? dataset.courses.filter(
          (course) => course.semester_id === selectedSemester.id
        )
      : dataset.courses
    ).map((course) => course.id)
  );

  const scopedAbsences = dataset.absences.filter((absence) =>
    scopedCourseIds.has(absence.course_id)
  );

  const hasBoundedValidRange =
    resolvedRange.validation.isValid &&
    resolvedRange.appliedRange.isValid &&
    resolvedRange.appliedRange.startDate !== null &&
    resolvedRange.appliedRange.endDate !== null;

  const boundedDaySpan = hasBoundedValidRange
    ? getCalendarDayDifference(
        resolvedRange.appliedRange.startDate,
        resolvedRange.appliedRange.endDate
      )
    : null;

  const zeroFillSkippedForLargeSpan =
    hasBoundedValidRange &&
    boundedDaySpan !== null &&
    boundedDaySpan + 1 > MAX_TREND_ZERO_FILL_DAYS;

  const shouldZeroFill = hasBoundedValidRange && !zeroFillSkippedForLargeSpan;

  const weeklyResult = calculateWeeklyAbsenceTrends(scopedAbsences, {
    range: resolvedRange.range,
    fillEmptyBuckets: shouldZeroFill,
  });

  const monthlyResult = calculateMonthlyAbsenceTrends(scopedAbsences, {
    range: resolvedRange.range,
    fillEmptyBuckets: shouldZeroFill,
  });

  const weekday = calculateWeekdayAbsenceDistribution(scopedAbsences, {
    range: resolvedRange.range,
  });

  const reason = calculateAbsenceReasonBreakdown(
    scopedAbsences,
    dataset.reasons,
    { range: resolvedRange.range }
  );

  const weeklyPoints = weeklyResult.buckets.map((bucket) =>
    mapWeeklyBucketToChartPoint(bucket, weeklyResult.appliedRange)
  );
  const monthlyPoints = monthlyResult.buckets.map((bucket) =>
    mapMonthlyBucketToChartPoint(bucket, monthlyResult.appliedRange)
  );

  const weeklyMax = weeklyPoints.reduce(
    (max, point) => Math.max(max, point.count),
    0
  );
  const monthlyMax = monthlyPoints.reduce(
    (max, point) => Math.max(max, point.count),
    0
  );

  const allWarnings = deduplicateWarnings([
    ...weeklyResult.warnings,
    ...monthlyResult.warnings,
    ...weekday.warnings,
    ...reason.warnings,
  ]);

  return {
    weekly: {
      points: weeklyPoints,
      totalMatchedAbsences: weeklyResult.totalMatchedAbsences,
      maxCount: weeklyMax,
      isBoundedZeroFillActive: shouldZeroFill,
      zeroFillSkippedForLargeSpan,
      appliedRange: weeklyResult.appliedRange,
      invalidAbsenceCount: weeklyResult.invalidAbsences.length,
      warnings: deduplicateWarnings(weeklyResult.warnings),
    },
    monthly: {
      points: monthlyPoints,
      totalMatchedAbsences: monthlyResult.totalMatchedAbsences,
      maxCount: monthlyMax,
      isBoundedZeroFillActive: shouldZeroFill,
      zeroFillSkippedForLargeSpan,
      appliedRange: monthlyResult.appliedRange,
      invalidAbsenceCount: monthlyResult.invalidAbsences.length,
      warnings: deduplicateWarnings(monthlyResult.warnings),
    },
    weekday,
    reason,
    scopedAbsenceCount: scopedAbsences.length,
    warnings: allWarnings,
  };
}
