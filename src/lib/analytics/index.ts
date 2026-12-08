export type {
  AllowanceHealthTier,
  AllowanceTierCounts,
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsDataset,
  AnalyticsDatasetResult,
  AnalyticsDataWarning,
  AnalyticsQueryError,
  AnalyticsReasonInput,
  AnalyticsSemesterInput,
  AnalyticsWarningCode,
  AppliedDateRange,
  CourseAllowanceMetric,
  CourseAllowanceStatus,
  CourseAllowanceStatusLabel,
  DateRangeFilter,
  FilteredAbsencesResult,
  IsoDateParts,
  IsoWeekday,
  IsoWeekInfo,
  MonthlyAbsenceBucket,
  MonthlyAbsenceTrendResult,
  MonthInfo,
  OverallAllowanceSummary,
  OverallHealthStatus,
  OverallHealthTier,
  ReasonBreakdownItem,
  ReasonBreakdownResult,
  SemesterAllowanceSummary,
  TrendBucketOptions,
  WeekdayAbsenceBucket,
  WeekdayDistributionResult,
  WeeklyAbsenceBucket,
  WeeklyAbsenceTrendResult,
} from "./types";

export {
  addDaysToIsoDate,
  compareIsoDates,
  enumerateIsoWeeksInRange,
  enumerateMonthsInRange,
  formatIsoDateParts,
  getDaysInMonth,
  getIsoWeekdayFromDate,
  getIsoWeekInfo,
  getMonthInfo,
  getWeekdayLabel,
  isLeapYear,
  normalizeJsWeekdayToIso,
  parseIsoDateParts,
} from "./date-utils";

export {
  calculateCourseAllowanceMetric,
  calculateOverallAllowanceSummary,
  calculateSemesterAllowanceSummaries,
  classifyCourseAllowance,
} from "./allowance-metrics";

export {
  calculateAbsenceReasonBreakdown,
  calculateMonthlyAbsenceTrends,
  calculateWeekdayAbsenceDistribution,
  calculateWeeklyAbsenceTrends,
  filterAbsencesByDateRange,
} from "./absence-trends";

export {
  fetchAnalyticsDataset,
  type AnalyticsSupabaseClient,
  type FetchAnalyticsDatasetOptions,
} from "./queries";

export {
  getCalendarDayDifference,
  predictAllowancePace,
  predictCourseAllowancePace,
  predictSemesterCoursesPace,
  type CoursePacePrediction,
  type CoursePaceStatusTier,
  type PacePredictionSummaryLabel,
  type PacePredictorInput,
} from "./pace-predictor";

export {
  findSelectedSemester,
  getTodayLocalIsoDate,
  getTodayUtcIsoDate,
  hasValidSemesterDateRange,
  reconcileDatePresetOnSemesterChange,
  reconcileFiltersOnRefresh,
  resolveDateRangeForPreset,
  resolveDefaultSemesterSelection,
  sortSemestersForSelector,
  type AnalyticsFilterState,
  type CustomDateRangeInput,
  type DateRangePreset,
  type FilterValidationState,
  type ResolvedDateRangeFilter,
  type SemesterScopeSelection,
} from "./filters";

export {
  buildScopedAnalyticsView,
  COURSE_RISK_PRIORITY,
  filterCourseInsightRows,
  sortCourseInsightRows,
  type CourseInsightRow,
  type CourseInsightsFilterOption,
  type CourseInsightsSortOption,
  type ScopedAnalyticsView,
} from "./overview-insights";

export {
  buildScopedAbsenceTrendsView,
  computeTrendChartSvgWidth,
  formatLoggedAbsenceCountLabel,
  mapMonthlyBucketToChartPoint,
  mapWeeklyBucketToChartPoint,
  MAX_TREND_ZERO_FILL_DAYS,
  type ScopedAbsenceTrendsView,
  type TrendChartPoint,
  type TrendSeriesSummary,
} from "./trend-charts";

export {
  evaluateDashboardCourseHealth,
  getCourseAllowanceBadgeState,
  type CourseAllowanceUiState,
  type CourseUiBadgeVariant,
  type DashboardHealthSummary,
} from "./course-ui-status";

export {
  buildScopedPacePredictions,
  PACE_STATUS_PRIORITY,
  type PacePredictionSemesterGroup,
  type ScopedPacePredictorView,
} from "./pace-view";

export {
  calculateWhatIfAttendance,
  type WhatIfCalculationMetrics,
  type WhatIfCalculationResult,
  type WhatIfCalculatorInput,
  type WhatIfFieldErrors,
} from "./what-if-calculator";
