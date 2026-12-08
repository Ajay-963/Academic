/**
 * Shared TypeScript contracts for Academic V1.2 Phase 1 analytics.
 *
 * Strictly scoped to the absence-allowance model using existing database tables.
 * Contains zero React or Supabase runtime dependencies.
 */

// ============================================================================
// Calendar & Date Contracts (0001-01-01 through 9999-12-31)
// ============================================================================

/** ISO-8601 weekday number: 1 = Monday ... 7 = Sunday. */
export type IsoWeekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type IsoDateParts = {
  /** 4-digit Gregorian year (1..9999). */
  year: number;
  /** Calendar month (1..12). */
  month: number;
  /** Calendar day of month (1..31). */
  day: number;
};

export type IsoWeekInfo = {
  /** ISO week identifier formatted as "YYYY-Www", e.g. "2025-W01". */
  key: string;
  /** ISO week-numbering year (1..9999). */
  isoYear: number;
  /** ISO week number within isoYear (1..53). */
  isoWeek: number;
  /** Monday date ("YYYY-MM-DD") if within 0001-01-01..9999-12-31, otherwise null. */
  weekStart: string | null;
  /** Sunday date ("YYYY-MM-DD") if within 0001-01-01..9999-12-31, otherwise null. */
  weekEnd: string | null;
  /** True when weekStart or weekEnd falls outside 0001-01-01..9999-12-31. */
  isPartialBoundary: boolean;
};

export type MonthInfo = {
  /** Calendar month identifier formatted as "YYYY-MM", e.g. "2024-02". */
  key: string;
  /** 4-digit Gregorian year (1..9999). */
  year: number;
  /** Calendar month (1..12). */
  month: number;
  /** Human-readable month label, e.g. "Feb 2024". */
  label: string;
};

// ============================================================================
// Database Input Contracts (Matching Existing Supabase Schema)
// ============================================================================

export type AnalyticsSemesterInput = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
};

export type AnalyticsCourseInput = {
  id: string;
  /** Required FK matching public.courses.semester_id (NOT NULL). */
  semester_id: string;
  name: string;
  code: string;
  max_absences: number;
};

export type AnalyticsAbsenceInput = {
  id: string;
  course_id: string;
  reason_id?: string | null;
  /** Calendar date formatted as "YYYY-MM-DD" (public.absences.date). */
  date: string;
  /** Optional free-text absence note (public.absences.note). */
  note?: string | null;
};

export type AnalyticsReasonInput = {
  id: string;
  name: string;
};

// ============================================================================
// Warnings & Diagnostics
// ============================================================================

export type AnalyticsWarningCode =
  | "INVALID_MAX_ABSENCES"
  | "INVALID_ABSENCE_COUNT"
  | "ORPHAN_ABSENCE"
  | "ALLOWANCE_EXCEEDED"
  | "INVALID_ABSENCE_DATE"
  | "INVALID_DATE_RANGE"
  | "PARTIAL_BOUNDARY_WEEK"
  | "MISSING_SEMESTER_DATES"
  | "UNKNOWN_REASON_REFERENCE";

export type AnalyticsDataWarning = {
  code: AnalyticsWarningCode;
  message: string;
  entityId?: string;
};

// ============================================================================
// Allowance Classification & Metrics
// ============================================================================

export type AllowanceHealthTier =
  | "safe"
  | "getting_close"
  | "limit_reached"
  | "no_allowance"
  | "exceeded"
  | "invalid";

export type CourseAllowanceStatusLabel =
  | "Safe"
  | "Getting Close"
  | "Limit Reached"
  | "No absences allowed"
  | "Allowance exceeded"
  | "Invalid data";

export type CourseAllowanceStatus =
  | {
      tier: "safe";
      label: "Safe";
      isZeroAllowance: false;
      isExceeded: false;
      isInvalid: false;
    }
  | {
      tier: "getting_close";
      label: "Getting Close";
      isZeroAllowance: false;
      isExceeded: false;
      isInvalid: false;
    }
  | {
      tier: "limit_reached";
      label: "Limit Reached";
      isZeroAllowance: false;
      isExceeded: false;
      isInvalid: false;
    }
  | {
      tier: "no_allowance";
      label: "No absences allowed";
      isZeroAllowance: true;
      isExceeded: false;
      isInvalid: false;
    }
  | {
      tier: "exceeded";
      label: "Allowance exceeded";
      isZeroAllowance: boolean;
      isExceeded: true;
      isInvalid: false;
    }
  | {
      tier: "invalid";
      label: "Invalid data";
      isZeroAllowance: false;
      isExceeded: false;
      isInvalid: true;
    };

export type CourseAllowanceMetric = {
  courseId: string;
  semesterId: string;
  courseName: string;
  courseCode: string;
  maxAbsences: number;
  absencesTaken: number;
  /** Non-negative remaining allowance when valid; null when allowance data is invalid. */
  remainingAllowance: number | null;
  /** Absences above maxAbsences when valid; null when allowance data is invalid. */
  exceededBy: number | null;
  /** Descriptive allowance utilization % when maxAbsences > 0 and valid; otherwise null. */
  utilizationPercentage: number | null;
  /** Utilization % capped at 100 when maxAbsences > 0 and valid; otherwise null. */
  clampedUtilizationPercentage: number | null;
  status: CourseAllowanceStatus;
  warnings: AnalyticsDataWarning[];
};

export type OverallHealthTier =
  | "empty"
  | "good"
  | "be_careful"
  | "attention_needed";

export type OverallHealthStatus =
  | { tier: "empty"; label: "No Courses" }
  | { tier: "good"; label: "Good" }
  | { tier: "be_careful"; label: "Be Careful" }
  | { tier: "attention_needed"; label: "Attention Needed" };

export type AllowanceTierCounts = {
  safe: number;
  gettingClose: number;
  limitReached: number;
  noAllowance: number;
  exceeded: number;
  invalid: number;
};

export type OverallAllowanceSummary = {
  courseCount: number;
  validCourseCount: number;
  invalidCourseCount: number;
  hasInvalidCourses: boolean;
  exceededCourseCount: number;
  totalAbsences: number;
  totalAllowedAbsences: number;
  totalRemainingAllowance: number;
  totalExceededBy: number;
  /** Descriptive ratio across positive-allowance courses; null when totalAllowedAbsences <= 0. */
  overallUtilizationPercentage: number | null;
  countsByTier: AllowanceTierCounts;
  overallHealth: OverallHealthStatus;
  courses: CourseAllowanceMetric[];
  orphanAbsences: AnalyticsAbsenceInput[];
  warnings: AnalyticsDataWarning[];
};

export type SemesterAllowanceSummary = {
  semesterId: string;
  semesterName: string;
  startDate: string | null;
  endDate: string | null;
  isActive: boolean;
  hasCompleteDates: boolean;
  summary: OverallAllowanceSummary;
};

// ============================================================================
// Absence Trends & Date-Range Filtering
// ============================================================================

export type DateRangeFilter = {
  startDate?: string | null;
  endDate?: string | null;
};

export type TrendBucketOptions = {
  range?: DateRangeFilter;
  /** When true with a valid [startDate, endDate] range, fills empty periods with 0 logged absences. */
  fillEmptyBuckets?: boolean;
};

export type AppliedDateRange = {
  startDate: string | null;
  endDate: string | null;
  isValid: boolean;
};

export type FilteredAbsencesResult = {
  matched: AnalyticsAbsenceInput[];
  excludedOutOfRangeCount: number;
  invalidAbsences: AnalyticsAbsenceInput[];
  totalInputCount: number;
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
};

export type WeeklyAbsenceBucket = {
  weekKey: string;
  isoYear: number;
  isoWeek: number;
  weekStart: string | null;
  weekEnd: string | null;
  isPartialBoundary: boolean;
  absenceCount: number;
  /** False for zero-filled weeks; zero logged absences does NOT prove attendance. */
  hasRecordedAbsences: boolean;
};

export type WeeklyAbsenceTrendResult = {
  buckets: WeeklyAbsenceBucket[];
  totalMatchedAbsences: number;
  invalidAbsences: AnalyticsAbsenceInput[];
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
};

export type MonthlyAbsenceBucket = {
  monthKey: string;
  year: number;
  month: number;
  label: string;
  absenceCount: number;
  /** False for zero-filled months; zero logged absences does NOT prove attendance. */
  hasRecordedAbsences: boolean;
};

export type MonthlyAbsenceTrendResult = {
  buckets: MonthlyAbsenceBucket[];
  totalMatchedAbsences: number;
  invalidAbsences: AnalyticsAbsenceInput[];
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
};

export type WeekdayAbsenceBucket = {
  dayOfWeek: IsoWeekday;
  label: string;
  shortLabel: string;
  absenceCount: number;
  sharePercentage: number;
};

export type WeekdayDistributionResult = {
  buckets: WeekdayAbsenceBucket[];
  totalMatchedAbsences: number;
  invalidAbsences: AnalyticsAbsenceInput[];
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
};

export type ReasonBreakdownItem = {
  reasonId: string | null;
  reasonName: string;
  isUnspecified: boolean;
  isUnknownReference: boolean;
  absenceCount: number;
  sharePercentage: number;
};

export type ReasonBreakdownResult = {
  items: ReasonBreakdownItem[];
  totalMatchedAbsences: number;
  unspecifiedCount: number;
  unknownReferenceCount: number;
  invalidAbsences: AnalyticsAbsenceInput[];
  appliedRange: AppliedDateRange;
  warnings: AnalyticsDataWarning[];
};

// ============================================================================
// Read-Only Supabase Dataset Contracts
// ============================================================================

export type AnalyticsDataset = {
  semesters: AnalyticsSemesterInput[];
  courses: AnalyticsCourseInput[];
  absences: AnalyticsAbsenceInput[];
  reasons: AnalyticsReasonInput[];
};

export type AnalyticsQueryError = {
  kind: "not_found" | "query_error" | "validation_error";
  source: "auth" | "semesters" | "courses" | "absences" | "absence_reasons";
  message: string;
  code: string | null;
};

export type AnalyticsDatasetResult =
  | { ok: true; data: AnalyticsDataset }
  | { ok: false; error: AnalyticsQueryError };
