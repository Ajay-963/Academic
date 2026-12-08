import { filterAbsencesByDateRange } from "./absence-trends";
import {
  calculateOverallAllowanceSummary,
  calculateSemesterAllowanceSummaries,
} from "./allowance-metrics";
import {
  findSelectedSemester,
  sortSemestersForSelector,
  type ResolvedDateRangeFilter,
  type SemesterScopeSelection,
} from "./filters";
import type {
  AllowanceHealthTier,
  AnalyticsAbsenceInput,
  AnalyticsDataWarning,
  AnalyticsDataset,
  CourseAllowanceMetric,
  FilteredAbsencesResult,
  OverallAllowanceSummary,
  SemesterAllowanceSummary,
} from "./types";

/**
 * Deterministic risk ordering for Course Insights:
 * 1. invalid, 2. exceeded, 3. limit_reached, 4. getting_close, 5. no_allowance, 6. safe.
 */
export const COURSE_RISK_PRIORITY: Record<AllowanceHealthTier, number> = {
  invalid: 0,
  exceeded: 1,
  limit_reached: 2,
  getting_close: 3,
  no_allowance: 4,
  safe: 5,
};

export type CourseInsightsFilterOption =
  | "all"
  | "needs_attention"
  | "no_allowance"
  | "safe";

export type CourseInsightsSortOption =
  | "risk_priority"
  | "most_absences"
  | "name_asc";

export type CourseInsightRow = {
  metric: CourseAllowanceMetric;
  semesterName: string;
  semesterIsActive: boolean;
};

export type ScopedAnalyticsView = {
  selectedSemester: AnalyticsDataset["semesters"][number] | null;
  sortedSemesters: AnalyticsDataset["semesters"];
  /** Lifetime course/semester allowance metrics (never filtered by date range). */
  overview: OverallAllowanceSummary;
  /** Semester-level summaries sorted active-first, descending start date. */
  semesterSummaries: SemesterAllowanceSummary[];
  /** Course insight rows sorted deterministically by risk priority. */
  courseRows: CourseInsightRow[];
  /** Secondary date-range filtering result over absences in the semester scope. */
  dateFilteredAbsences: FilteredAbsencesResult;
  /** Count of valid-date absences logged inside the active valid date range, or null if range is invalid. */
  dateRangeAbsenceCount: number | null;
  /** Deduplicated warnings across allowance metrics, orphan records, and date filtering. */
  warnings: AnalyticsDataWarning[];
};

function compareCourseInsightRowsByRisk(
  a: CourseInsightRow,
  b: CourseInsightRow
): number {
  const rankA = COURSE_RISK_PRIORITY[a.metric.status.tier];
  const rankB = COURSE_RISK_PRIORITY[b.metric.status.tier];
  if (rankA !== rankB) {
    return rankA - rankB;
  }

  // Within same tier, lowest remaining allowance comes first (nulls treated first).
  const remA = a.metric.remainingAllowance ?? -1;
  const remB = b.metric.remainingAllowance ?? -1;
  if (remA !== remB) {
    return remA - remB;
  }

  if (b.metric.absencesTaken !== a.metric.absencesTaken) {
    return b.metric.absencesTaken - a.metric.absencesTaken;
  }

  const nameCompare = a.metric.courseName.localeCompare(b.metric.courseName);
  if (nameCompare !== 0) {
    return nameCompare;
  }

  const codeCompare = a.metric.courseCode.localeCompare(b.metric.courseCode);
  if (codeCompare !== 0) {
    return codeCompare;
  }

  return a.metric.courseId < b.metric.courseId
    ? -1
    : a.metric.courseId > b.metric.courseId
      ? 1
      : 0;
}

/**
 * Sorts course insight rows by the chosen deterministic sort mode.
 */
export function sortCourseInsightRows(
  rows: readonly CourseInsightRow[],
  sortBy: CourseInsightsSortOption = "risk_priority"
): CourseInsightRow[] {
  const copy = [...rows];

  if (sortBy === "risk_priority") {
    return copy.sort(compareCourseInsightRowsByRisk);
  }

  if (sortBy === "most_absences") {
    return copy.sort((a, b) => {
      if (b.metric.absencesTaken !== a.metric.absencesTaken) {
        return b.metric.absencesTaken - a.metric.absencesTaken;
      }
      return compareCourseInsightRowsByRisk(a, b);
    });
  }

  return copy.sort((a, b) => {
    const nameCompare = a.metric.courseName.localeCompare(b.metric.courseName);
    if (nameCompare !== 0) {
      return nameCompare;
    }
    return compareCourseInsightRowsByRisk(a, b);
  });
}

/**
 * Filters course insight rows by status category pill.
 */
export function filterCourseInsightRows(
  rows: readonly CourseInsightRow[],
  filter: CourseInsightsFilterOption
): CourseInsightRow[] {
  if (filter === "all") {
    return [...rows];
  }

  if (filter === "needs_attention") {
    return rows.filter((row) => {
      const tier = row.metric.status.tier;
      return (
        tier === "invalid" ||
        tier === "exceeded" ||
        tier === "limit_reached" ||
        tier === "getting_close"
      );
    });
  }

  if (filter === "no_allowance") {
    return rows.filter((row) => row.metric.status.tier === "no_allowance");
  }

  return rows.filter((row) => row.metric.status.tier === "safe");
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
 * Derives Academic Overview, Semester Comparison, Course Insights, and secondary
 * date-filtered absence counts from a single cached `AnalyticsDataset` snapshot.
 *
 * Lifetime allowance metrics depend ONLY on `semesterScope`, never on `resolvedRange`.
 */
export function buildScopedAnalyticsView(
  dataset: AnalyticsDataset,
  semesterScope: SemesterScopeSelection,
  resolvedRange: ResolvedDateRangeFilter
): ScopedAnalyticsView {
  const sortedSemesters = sortSemestersForSelector(dataset.semesters);
  const selectedSemester = findSelectedSemester(sortedSemesters, semesterScope);
  const semesterById = new Map(
    sortedSemesters.map((semester) => [semester.id, semester] as const)
  );

  const scopedCourses = selectedSemester
    ? dataset.courses.filter(
        (course) => course.semester_id === selectedSemester.id
      )
    : dataset.courses;

  const scopedCourseIds = new Set(scopedCourses.map((course) => course.id));
  const allCourseIds = new Set(dataset.courses.map((course) => course.id));

  // Global orphan absences (absences referencing non-existent courses anywhere in dataset)
  const globalOrphans: AnalyticsAbsenceInput[] = dataset.absences.filter(
    (absence) => !allCourseIds.has(absence.course_id)
  );

  // Scoped absences for overview: include global orphans when viewing All Semesters
  // so orphan diagnostics surface; scope strictly to semester courses otherwise.
  const scopedCourseAbsences = dataset.absences.filter((absence) =>
    scopedCourseIds.has(absence.course_id)
  );
  const absencesForOverview = selectedSemester
    ? scopedCourseAbsences
    : dataset.absences;

  const overview = calculateOverallAllowanceSummary(
    scopedCourses,
    absencesForOverview,
    selectedSemester
  );

  const semesterSummaries = calculateSemesterAllowanceSummaries(
    selectedSemester ? [selectedSemester] : sortedSemesters,
    scopedCourses,
    scopedCourseAbsences
  );

  // Secondary date-range count applies only to valid-course absences in the active semester scope
  const dateFilteredAbsences = filterAbsencesByDateRange(
    scopedCourseAbsences,
    resolvedRange.range
  );

  const dateRangeAbsenceCount =
    resolvedRange.validation.isValid && dateFilteredAbsences.appliedRange.isValid
      ? dateFilteredAbsences.matched.length
      : null;

  const unsortedCourseRows: CourseInsightRow[] = overview.courses.map(
    (metric) => {
      const parentSemester = semesterById.get(metric.semesterId);
      return {
        metric,
        semesterName: parentSemester?.name ?? "Unknown semester",
        semesterIsActive: parentSemester?.is_active ?? false,
      };
    }
  );

  const courseRows = sortCourseInsightRows(unsortedCourseRows, "risk_priority");

  const globalOrphanWarnings: AnalyticsDataWarning[] = selectedSemester
    ? globalOrphans.map((orphan) => ({
        code: "ORPHAN_ABSENCE",
        message: `Absence "${orphan.id}" references unknown course "${orphan.course_id}".`,
        entityId: orphan.id,
      }))
    : [];

  const warnings = deduplicateWarnings([
    ...overview.warnings,
    ...globalOrphanWarnings,
    ...dateFilteredAbsences.warnings,
    ...resolvedRange.validation.warnings,
  ]);

  return {
    selectedSemester,
    sortedSemesters,
    overview,
    semesterSummaries,
    courseRows,
    dateFilteredAbsences,
    dateRangeAbsenceCount,
    warnings,
  };
}
