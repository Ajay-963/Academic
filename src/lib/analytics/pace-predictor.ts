import { classifyCourseAllowance } from "./allowance-metrics";
import { compareIsoDates, addDaysToIsoDate, parseIsoDateParts } from "./date-utils";
import type {
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsDataWarning,
  AnalyticsSemesterInput,
  CourseAllowanceStatus,
  IsoDateParts,
} from "./types";

const MS_PER_DAY = 86_400_000;

export type PacePredictorInput = {
  courseId?: string;
  semesterId?: string;
  courseName?: string;
  courseCode?: string;
  maxAbsences: number;
  absencesTaken: number;
  semesterStartDate: string | null | undefined;
  semesterEndDate: string | null | undefined;
  referenceDate: string;
};

export type CoursePaceStatusTier =
  | "invalid_reference_date"
  | "invalid_course_data"
  | "missing_semester_dates"
  | "invalid_semester_dates"
  | "reversed_semester_dates"
  | "allowance_exceeded"
  | "limit_reached"
  | "no_allowance"
  | "semester_not_started"
  | "semester_ended"
  | "no_absences_recorded"
  | "projected_to_exceed"
  | "projected_near_limit"
  | "within_allowance_pace";

export type PacePredictionSummaryLabel =
  | "Unavailable (Invalid reference date)"
  | "Unavailable (Invalid data)"
  | "Unavailable (Missing semester dates)"
  | "Unavailable (Invalid semester dates)"
  | "Unavailable (Reversed semester dates)"
  | "Allowance exceeded"
  | "Limit reached"
  | "No absences allowed"
  | "Semester not started"
  | "Semester ended"
  | "No absences logged yet"
  | "Projected to exceed"
  | "Projected near limit"
  | "Within allowance pace";

type BaseCoursePacePrediction = {
  courseId: string;
  semesterId: string;
  courseName: string;
  courseCode: string;
  referenceDate: string;
  semesterStartDate: string | null;
  semesterEndDate: string | null;
  maxAbsences: number;
  absencesTaken: number;
  remainingAllowance: number | null;
  allowanceStatus: CourseAllowanceStatus;
  totalSemesterDays: number | null;
  elapsedDays: number | null;
  remainingDays: number | null;
  elapsedAbsenceRate: number | null;
  weeklyAbsenceRate: number | null;
  estimatedDaysUntilExhaustion: number | null;
  projectedTotalAbsencesAtEnd: number | null;
  projectedRemainingAtEnd: number | null;
  projectedExhaustionDate: string | null;
  exhaustsOnOrBeforeSemesterEnd: boolean;
  projectedAfterSemesterEnd: boolean;
  isEstimate: boolean;
  isLowObservationSample: boolean;
  statusLabel: PacePredictionSummaryLabel;
  explanation: string;
  warnings: AnalyticsDataWarning[];
};

export type CoursePacePrediction =
  | (BaseCoursePacePrediction & {
      status: "invalid_reference_date";
    })
  | (BaseCoursePacePrediction & {
      status: "invalid_course_data";
      remainingAllowance: null;
    })
  | (BaseCoursePacePrediction & {
      status:
        | "missing_semester_dates"
        | "invalid_semester_dates"
        | "reversed_semester_dates";
      remainingAllowance: number;
      totalSemesterDays: null;
      elapsedDays: null;
      remainingDays: null;
    })
  | (BaseCoursePacePrediction & {
      status: "allowance_exceeded" | "limit_reached" | "no_allowance";
      remainingAllowance: number;
      projectedExhaustionDate: null;
    })
  | (BaseCoursePacePrediction & {
      status: "semester_not_started";
      remainingAllowance: number;
      totalSemesterDays: number;
      elapsedDays: 0;
      remainingDays: number;
      daysUntilStart: number;
      projectedExhaustionDate: null;
    })
  | (BaseCoursePacePrediction & {
      status: "semester_ended";
      remainingAllowance: number;
      totalSemesterDays: number;
      elapsedDays: number;
      remainingDays: 0;
      elapsedAbsenceRate: number;
      weeklyAbsenceRate: number;
      projectedExhaustionDate: null;
    })
  | (BaseCoursePacePrediction & {
      status: "no_absences_recorded";
      remainingAllowance: number;
      totalSemesterDays: number;
      elapsedDays: number;
      remainingDays: number;
      elapsedAbsenceRate: 0;
      weeklyAbsenceRate: 0;
      estimatedDaysUntilExhaustion: null;
      projectedTotalAbsencesAtEnd: number;
      projectedRemainingAtEnd: number;
      projectedExhaustionDate: null;
    })
  | (BaseCoursePacePrediction & {
      status:
        | "projected_to_exceed"
        | "projected_near_limit"
        | "within_allowance_pace";
      remainingAllowance: number;
      totalSemesterDays: number;
      elapsedDays: number;
      remainingDays: number;
      elapsedAbsenceRate: number;
      weeklyAbsenceRate: number;
      estimatedDaysUntilExhaustion: number;
      projectedTotalAbsencesAtEnd: number;
      projectedRemainingAtEnd: number;
      isEstimate: true;
    });

function createUtcMidnight(parts: IsoDateParts): Date {
  // Use setUTCFullYear so Gregorian years 0001..0099 are never remapped to 1901..1999.
  const date = new Date(0);
  date.setUTCFullYear(parts.year, parts.month - 1, parts.day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

function isValidNonNegativeInteger(value: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function hasNonEmptyString(value: string | null | undefined): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

/**
 * Computes exact signed calendar days between two strict "YYYY-MM-DD" dates
 * (`endDate - startDate`). Returns 0 when equal, positive when `endDate > startDate`,
 * negative when `endDate < startDate`, or null if either string is invalid.
 */
export function getCalendarDayDifference(
  startDate: string | null | undefined,
  endDate: string | null | undefined
): number | null {
  const startParts = parseIsoDateParts(startDate);
  const endParts = parseIsoDateParts(endDate);

  if (!startParts || !endParts) {
    return null;
  }

  const startUtc = createUtcMidnight(startParts);
  const endUtc = createUtcMidnight(endParts);
  const diff = Math.round((endUtc.getTime() - startUtc.getTime()) / MS_PER_DAY);

  return diff === 0 ? 0 : diff;
}

/**
 * Estimates whether a course's current recorded absence pace could exhaust its
 * absence allowance on or before the semester end date.
 *
 * Inclusive date convention:
 * - Both `semesterStartDate` and `semesterEndDate` are inclusive calendar bounds
 *   (`totalSemesterDays = diff(start, end) + 1`).
 * - When `semesterStartDate <= referenceDate <= semesterEndDate`:
 *   - `elapsedDays = diff(start, referenceDate) + 1` (>= 1, includes start & today).
 *   - `remainingDays = diff(referenceDate, end)` (>= 0, strictly after today through end).
 *   - Identity: `elapsedDays + remainingDays === totalSemesterDays`.
 *
 * Deterministic near-limit rule:
 * - Active courses whose projected exhaustion is within the semester (`projectedRemainingAtEnd < 0`)
 *   are classified `"projected_to_exceed"`.
 * - Active courses with `0 <= projectedRemainingAtEnd < 1` are classified `"projected_near_limit"`.
 * - Active courses with `projectedRemainingAtEnd >= 1` are classified `"within_allowance_pace"`.
 */
export function predictAllowancePace(
  input: PacePredictorInput
): CoursePacePrediction {
  const courseId = input.courseId ?? "";
  const semesterId = input.semesterId ?? "";
  const courseName = input.courseName ?? "";
  const courseCode = input.courseCode ?? "";
  const rawStart = hasNonEmptyString(input.semesterStartDate)
    ? input.semesterStartDate
    : null;
  const rawEnd = hasNonEmptyString(input.semesterEndDate)
    ? input.semesterEndDate
    : null;

  const allowanceStatus = classifyCourseAllowance(
    input.maxAbsences,
    input.absencesTaken
  );

  const baseCommon = {
    courseId,
    semesterId,
    courseName,
    courseCode,
    referenceDate: input.referenceDate,
    semesterStartDate: rawStart,
    semesterEndDate: rawEnd,
    maxAbsences: input.maxAbsences,
    absencesTaken: input.absencesTaken,
    allowanceStatus,
    exhaustsOnOrBeforeSemesterEnd: false,
    projectedAfterSemesterEnd: false,
    isEstimate: false,
    isLowObservationSample: false,
  };

  if (parseIsoDateParts(input.referenceDate) === null) {
    return {
      ...baseCommon,
      status: "invalid_reference_date",
      remainingAllowance: allowanceStatus.isInvalid
        ? null
        : Math.max(input.maxAbsences - input.absencesTaken, 0),
      totalSemesterDays: null,
      elapsedDays: null,
      remainingDays: null,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Unavailable (Invalid reference date)",
      explanation: `Reference date "${String(input.referenceDate)}" is not a valid YYYY-MM-DD calendar date within 0001-01-01..9999-12-31.`,
      warnings: [
        {
          code: "INVALID_DATE_RANGE",
          message: `Invalid reference date "${String(input.referenceDate)}" provided to pace predictor.`,
          entityId: courseId || undefined,
        },
      ],
    };
  }

  if (allowanceStatus.isInvalid) {
    const warnings: AnalyticsDataWarning[] = [];
    if (!isValidNonNegativeInteger(input.maxAbsences)) {
      warnings.push({
        code: "INVALID_MAX_ABSENCES",
        message: `Maximum absence allowance (${String(input.maxAbsences)}) must be a non-negative integer.`,
        entityId: courseId || undefined,
      });
    }
    if (!isValidNonNegativeInteger(input.absencesTaken)) {
      warnings.push({
        code: "INVALID_ABSENCE_COUNT",
        message: `Absences taken (${String(input.absencesTaken)}) must be a non-negative integer.`,
        entityId: courseId || undefined,
      });
    }

    return {
      ...baseCommon,
      status: "invalid_course_data",
      remainingAllowance: null,
      totalSemesterDays: null,
      elapsedDays: null,
      remainingDays: null,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Unavailable (Invalid data)",
      explanation:
        "Allowance pace cannot be estimated because course allowance or absence count is invalid.",
      warnings,
    };
  }

  const normalizedMax = input.maxAbsences === 0 ? 0 : input.maxAbsences;
  const normalizedTaken = input.absencesTaken === 0 ? 0 : input.absencesTaken;
  const remainingAllowance = Math.max(normalizedMax - normalizedTaken, 0);

  if (rawStart === null || rawEnd === null) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "missing_semester_dates",
      remainingAllowance,
      totalSemesterDays: null,
      elapsedDays: null,
      remainingDays: null,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Unavailable (Missing semester dates)",
      explanation:
        "Semester start and end dates are required to estimate calendar-based absence pace.",
      warnings: [
        {
          code: "MISSING_SEMESTER_DATES",
          message:
            "Semester start and/or end dates are missing for pace prediction.",
          entityId: semesterId || courseId || undefined,
        },
      ],
    };
  }

  const startParts = parseIsoDateParts(rawStart);
  const endParts = parseIsoDateParts(rawEnd);
  if (!startParts || !endParts) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "invalid_semester_dates",
      remainingAllowance,
      totalSemesterDays: null,
      elapsedDays: null,
      remainingDays: null,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Unavailable (Invalid semester dates)",
      explanation:
        "Semester start or end date is not a valid YYYY-MM-DD date within 0001-01-01..9999-12-31.",
      warnings: [
        {
          code: "INVALID_DATE_RANGE",
          message: `Semester dates ("${rawStart}" to "${rawEnd}") are invalid.`,
          entityId: semesterId || courseId || undefined,
        },
      ],
    };
  }

  const spanComparison = compareIsoDates(rawStart, rawEnd);
  if (spanComparison === null || spanComparison > 0) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "reversed_semester_dates",
      remainingAllowance,
      totalSemesterDays: null,
      elapsedDays: null,
      remainingDays: null,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Unavailable (Reversed semester dates)",
      explanation: `Semester start date (${rawStart}) cannot be after end date (${rawEnd}).`,
      warnings: [
        {
          code: "INVALID_DATE_RANGE",
          message: `Semester start_date "${rawStart}" is after end_date "${rawEnd}".`,
          entityId: semesterId || courseId || undefined,
        },
      ],
    };
  }

  const totalSemesterDays = (getCalendarDayDifference(rawStart, rawEnd) ?? 0) + 1;
  const startVsRef = compareIsoDates(input.referenceDate, rawStart) ?? 0;
  const endVsRef = compareIsoDates(input.referenceDate, rawEnd) ?? 0;

  const computedElapsedDays =
    startVsRef < 0
      ? 0
      : endVsRef > 0
        ? totalSemesterDays
        : (getCalendarDayDifference(rawStart, input.referenceDate) ?? 0) + 1;

  const computedRemainingDays =
    startVsRef < 0
      ? totalSemesterDays
      : endVsRef > 0
        ? 0
        : (getCalendarDayDifference(input.referenceDate, rawEnd) ?? 0);

  if (allowanceStatus.tier === "exceeded") {
    const exceededBy = normalizedTaken - normalizedMax;
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "allowance_exceeded",
      remainingAllowance: 0,
      totalSemesterDays,
      elapsedDays: computedElapsedDays,
      remainingDays: computedRemainingDays,
      elapsedAbsenceRate:
        computedElapsedDays > 0 ? normalizedTaken / computedElapsedDays : null,
      weeklyAbsenceRate:
        computedElapsedDays > 0
          ? (normalizedTaken / computedElapsedDays) * 7
          : null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: normalizedTaken,
      projectedRemainingAtEnd: -exceededBy,
      projectedExhaustionDate: null,
      statusLabel: "Allowance exceeded",
      explanation:
        normalizedMax === 0
          ? `Zero-allowance policy exceeded with ${normalizedTaken} recorded absence(s).`
          : `Absence allowance already exceeded by ${exceededBy} (${normalizedTaken} of ${normalizedMax} allowed logged).`,
      warnings: [
        {
          code: "ALLOWANCE_EXCEEDED",
          message: `Allowance exceeded by ${exceededBy}.`,
          entityId: courseId || undefined,
        },
      ],
    };
  }

  if (allowanceStatus.tier === "limit_reached") {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "limit_reached",
      remainingAllowance: 0,
      totalSemesterDays,
      elapsedDays: computedElapsedDays,
      remainingDays: computedRemainingDays,
      elapsedAbsenceRate:
        computedElapsedDays > 0 ? normalizedTaken / computedElapsedDays : null,
      weeklyAbsenceRate:
        computedElapsedDays > 0
          ? (normalizedTaken / computedElapsedDays) * 7
          : null,
      estimatedDaysUntilExhaustion: 0,
      projectedTotalAbsencesAtEnd: normalizedTaken,
      projectedRemainingAtEnd: 0,
      projectedExhaustionDate: null,
      statusLabel: "Limit reached",
      explanation: `Maximum allowance reached (${normalizedTaken} of ${normalizedMax} absences logged); 0 remaining allowance.`,
      warnings: [],
    };
  }

  if (allowanceStatus.tier === "no_allowance") {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "no_allowance",
      remainingAllowance: 0,
      totalSemesterDays,
      elapsedDays: computedElapsedDays,
      remainingDays: computedRemainingDays,
      elapsedAbsenceRate: 0,
      weeklyAbsenceRate: 0,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: 0,
      projectedRemainingAtEnd: 0,
      projectedExhaustionDate: null,
      statusLabel: "No absences allowed",
      explanation:
        "Course has a zero-absence policy (max 0, 0 logged); pace projection is not applicable.",
      warnings: [],
    };
  }

  if (startVsRef < 0) {
    const daysUntilStart =
      getCalendarDayDifference(input.referenceDate, rawStart) ?? 0;
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "semester_not_started",
      remainingAllowance,
      totalSemesterDays,
      elapsedDays: 0,
      remainingDays: totalSemesterDays,
      daysUntilStart,
      elapsedAbsenceRate: null,
      weeklyAbsenceRate: null,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: null,
      projectedRemainingAtEnd: null,
      projectedExhaustionDate: null,
      statusLabel: "Semester not started",
      explanation: `Semester starts in ${daysUntilStart} calendar day(s) on ${rawStart}; pace estimation starts once the semester begins.`,
      warnings: [],
    };
  }

  if (endVsRef > 0) {
    const elapsedAbsenceRate = normalizedTaken / totalSemesterDays;
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "semester_ended",
      remainingAllowance,
      totalSemesterDays,
      elapsedDays: totalSemesterDays,
      remainingDays: 0,
      elapsedAbsenceRate,
      weeklyAbsenceRate: elapsedAbsenceRate * 7,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: normalizedTaken,
      projectedRemainingAtEnd: remainingAllowance,
      projectedExhaustionDate: null,
      statusLabel: "Semester ended",
      explanation: `Semester ended on ${rawEnd} with ${remainingAllowance} of ${normalizedMax} allowance remaining (${normalizedTaken} logged).`,
      warnings: [],
    };
  }

  // Semester is currently active (rawStart <= referenceDate <= rawEnd) and remainingAllowance > 0.
  const elapsedDays = computedElapsedDays;
  const remainingDays = computedRemainingDays;

  if (normalizedTaken === 0) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: 0,
      status: "no_absences_recorded",
      remainingAllowance,
      totalSemesterDays,
      elapsedDays,
      remainingDays,
      elapsedAbsenceRate: 0,
      weeklyAbsenceRate: 0,
      estimatedDaysUntilExhaustion: null,
      projectedTotalAbsencesAtEnd: 0,
      projectedRemainingAtEnd: normalizedMax,
      projectedExhaustionDate: null,
      statusLabel: "No absences logged yet",
      explanation:
        remainingDays === 0
          ? `Semester ends today (${rawEnd}) with 0 absences logged and ${normalizedMax} allowance remaining.`
          : `0 absences logged over ${elapsedDays} elapsed day(s); pace projection requires at least 1 logged absence.`,
      warnings: [],
    };
  }

  const taken = normalizedTaken;
  const elapsed = elapsedDays;
  const remaining = remainingDays;
  const allowance = remainingAllowance;

  const elapsedAbsenceRate = taken / elapsed;
  const weeklyAbsenceRate = elapsedAbsenceRate * 7;

  // Use BigInt integer cross-products for all boundary classifications and exhaustion
  // ceiling arithmetic so non-terminating binary floats (e.g. 1/49, 3/7) never cause
  // off-by-1e-16 misclassification at exact semester-end ties.
  const bigZero = BigInt(0);
  const bigTaken = BigInt(taken);
  const bigElapsed = BigInt(elapsed);
  const bigRemaining = BigInt(remaining);
  const bigAllowance = BigInt(allowance);

  const bigAllowanceTimesElapsed = bigAllowance * bigElapsed;
  const bigTakenTimesRemaining = bigTaken * bigRemaining;
  const projectedRemainingNumerator =
    bigAllowanceTimesElapsed - bigTakenTimesRemaining;

  const estimatedDaysUntilExhaustion =
    Number(bigAllowanceTimesElapsed) / taken;
  const projectedTotalAbsencesAtEnd =
    taken + Number(bigTakenTimesRemaining) / elapsed;
  const projectedRemainingAtEnd =
    projectedRemainingNumerator === bigZero
      ? 0
      : Number(projectedRemainingNumerator) / elapsed;
  const isLowObservationSample = taken < 2 || elapsed < 7;

  // Exhaustion occurs on or before semesterEndDate iff remaining > 0 and
  // (allowance * elapsed) / taken <= remaining  <=>  allowance * elapsed - taken * remaining <= 0.
  const exhaustsOnOrBeforeSemesterEnd =
    remaining > 0 && projectedRemainingNumerator <= bigZero;
  const projectedAfterSemesterEnd = !exhaustsOnOrBeforeSemesterEnd;

  let projectedExhaustionDate: string | null = null;
  if (exhaustsOnOrBeforeSemesterEnd) {
    const ceilDaysUntilExhaustionBig =
      (bigAllowanceTimesElapsed + bigTaken - BigInt(1)) / bigTaken;
    const ceilDaysUntilExhaustion = Number(ceilDaysUntilExhaustionBig);

    if (Number.isSafeInteger(ceilDaysUntilExhaustion)) {
      const candidateDate = addDaysToIsoDate(
        input.referenceDate,
        ceilDaysUntilExhaustion
      );
      if (
        candidateDate !== null &&
        (compareIsoDates(candidateDate, rawEnd) ?? 1) <= 0
      ) {
        projectedExhaustionDate = candidateDate;
      }
    }
  }

  const sampleCaveat = isLowObservationSample
    ? " Estimate is based on limited history."
    : "";

  if (projectedRemainingNumerator < bigZero) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "projected_to_exceed",
      remainingAllowance,
      totalSemesterDays,
      elapsedDays,
      remainingDays,
      elapsedAbsenceRate,
      weeklyAbsenceRate,
      estimatedDaysUntilExhaustion,
      projectedTotalAbsencesAtEnd,
      projectedRemainingAtEnd,
      projectedExhaustionDate,
      exhaustsOnOrBeforeSemesterEnd: true,
      projectedAfterSemesterEnd: false,
      isEstimate: true,
      isLowObservationSample,
      statusLabel: "Projected to exceed",
      explanation:
        projectedExhaustionDate !== null
          ? `At the recorded calendar pace (${weeklyAbsenceRate.toFixed(2)}/week over ${elapsedDays} day(s)), remaining allowance (${remainingAllowance}) is estimated to run out around ${projectedExhaustionDate}, before ${rawEnd}.${sampleCaveat}`
          : `At the recorded calendar pace, projected absences exceed the ${normalizedMax}-absence allowance before ${rawEnd}.${sampleCaveat}`,
      warnings: [],
    };
  }

  if (projectedRemainingNumerator < bigElapsed) {
    return {
      ...baseCommon,
      maxAbsences: normalizedMax,
      absencesTaken: normalizedTaken,
      status: "projected_near_limit",
      remainingAllowance,
      totalSemesterDays,
      elapsedDays,
      remainingDays,
      elapsedAbsenceRate,
      weeklyAbsenceRate,
      estimatedDaysUntilExhaustion,
      projectedTotalAbsencesAtEnd,
      projectedRemainingAtEnd,
      projectedExhaustionDate,
      exhaustsOnOrBeforeSemesterEnd,
      projectedAfterSemesterEnd,
      isEstimate: true,
      isLowObservationSample,
      statusLabel: "Projected near limit",
      explanation:
        projectedExhaustionDate !== null
          ? `At the recorded calendar pace (${weeklyAbsenceRate.toFixed(2)}/week), allowance is estimated to reach its limit around ${projectedExhaustionDate} (< 1 buffer remaining by ${rawEnd}).${sampleCaveat}`
          : `At the recorded calendar pace (${weeklyAbsenceRate.toFixed(2)}/week), projected remaining allowance by ${rawEnd} is less than 1.${sampleCaveat}`,
      warnings: [],
    };
  }

  return {
    ...baseCommon,
    maxAbsences: normalizedMax,
    absencesTaken: normalizedTaken,
    status: "within_allowance_pace",
    remainingAllowance,
    totalSemesterDays,
    elapsedDays,
    remainingDays,
    elapsedAbsenceRate,
    weeklyAbsenceRate,
    estimatedDaysUntilExhaustion,
    projectedTotalAbsencesAtEnd,
    projectedRemainingAtEnd,
    projectedExhaustionDate: null,
    exhaustsOnOrBeforeSemesterEnd: false,
    projectedAfterSemesterEnd: true,
    isEstimate: true,
    isLowObservationSample,
    statusLabel: "Within allowance pace",
    explanation:
      remainingDays === 0
        ? `Semester ends today (${rawEnd}) with ${remainingAllowance} of ${normalizedMax} allowance remaining.${sampleCaveat}`
        : `At the recorded calendar pace (${weeklyAbsenceRate.toFixed(2)}/week over ${elapsedDays} day(s)), estimated absences remain within allowance through ${rawEnd}.${sampleCaveat}`,
    warnings: [],
  };
}

/**
 * Computes calendar-based pace prediction for a course using its recorded absences
 * and its parent semester record.
 */
export function predictCourseAllowancePace(
  course: AnalyticsCourseInput,
  absences: readonly AnalyticsAbsenceInput[],
  semester: AnalyticsSemesterInput | null | undefined,
  referenceDate: string
): CoursePacePrediction {
  let absencesTaken = 0;
  for (const absence of absences) {
    if (absence.course_id === course.id) {
      absencesTaken += 1;
    }
  }

  return predictAllowancePace({
    courseId: course.id,
    semesterId: course.semester_id,
    courseName: course.name,
    courseCode: course.code,
    maxAbsences: course.max_absences,
    absencesTaken,
    semesterStartDate: semester?.start_date ?? null,
    semesterEndDate: semester?.end_date ?? null,
    referenceDate,
  });
}

/**
 * Computes pace predictions for all supplied courses by pairing each course with its
 * matching semester in `semesters`.
 */
export function predictSemesterCoursesPace(
  semesters: readonly AnalyticsSemesterInput[],
  courses: readonly AnalyticsCourseInput[],
  absences: readonly AnalyticsAbsenceInput[],
  referenceDate: string
): CoursePacePrediction[] {
  const semestersById = new Map<string, AnalyticsSemesterInput>();
  for (const semester of semesters) {
    if (!semestersById.has(semester.id)) {
      semestersById.set(semester.id, semester);
    }
  }

  const countByCourseId = new Map<string, number>();
  for (const absence of absences) {
    countByCourseId.set(
      absence.course_id,
      (countByCourseId.get(absence.course_id) ?? 0) + 1
    );
  }

  return courses.map((course) => {
    const semester = semestersById.get(course.semester_id);
    const absencesTaken = countByCourseId.get(course.id) ?? 0;

    return predictAllowancePace({
      courseId: course.id,
      semesterId: course.semester_id,
      courseName: course.name,
      courseCode: course.code,
      maxAbsences: course.max_absences,
      absencesTaken,
      semesterStartDate: semester?.start_date ?? null,
      semesterEndDate: semester?.end_date ?? null,
      referenceDate,
    });
  });
}
