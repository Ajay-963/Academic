import type {
  AllowanceTierCounts,
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsDataWarning,
  AnalyticsSemesterInput,
  CourseAllowanceMetric,
  CourseAllowanceStatus,
  OverallAllowanceSummary,
  OverallHealthStatus,
  SemesterAllowanceSummary,
} from "./types";

function isValidNonNegativeInteger(value: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function normalizeZero(value: number): number {
  return value === 0 ? 0 : value;
}

function createEmptyTierCounts(): AllowanceTierCounts {
  return {
    safe: 0,
    gettingClose: 0,
    limitReached: 0,
    noAllowance: 0,
    exceeded: 0,
    invalid: 0,
  };
}

function incrementTierCount(
  counts: AllowanceTierCounts,
  status: CourseAllowanceStatus
): void {
  switch (status.tier) {
    case "safe":
      counts.safe += 1;
      break;
    case "getting_close":
      counts.gettingClose += 1;
      break;
    case "limit_reached":
      counts.limitReached += 1;
      break;
    case "no_allowance":
      counts.noAllowance += 1;
      break;
    case "exceeded":
      counts.exceeded += 1;
      break;
    case "invalid":
      counts.invalid += 1;
      break;
  }
}

function resolveOverallHealth(
  courseCount: number,
  counts: AllowanceTierCounts
): OverallHealthStatus {
  if (courseCount === 0) {
    return { tier: "empty", label: "No Courses" };
  }

  if (counts.exceeded > 0 || counts.limitReached > 0 || counts.invalid > 0) {
    return { tier: "attention_needed", label: "Attention Needed" };
  }

  if (counts.gettingClose > 0) {
    return { tier: "be_careful", label: "Be Careful" };
  }

  return { tier: "good", label: "Good" };
}

function hasCompleteSemesterDates(semester: AnalyticsSemesterInput): boolean {
  return (
    typeof semester.start_date === "string" &&
    semester.start_date.trim().length > 0 &&
    typeof semester.end_date === "string" &&
    semester.end_date.trim().length > 0
  );
}

/**
 * Classifies a course's absence-allowance status from `maxAbsences` and `absencesTaken`.
 * Rejects negative, fractional, NaN, or infinite values as "invalid" (never "safe").
 */
export function classifyCourseAllowance(
  maxAbsences: number,
  absencesTaken: number
): CourseAllowanceStatus {
  if (
    !isValidNonNegativeInteger(maxAbsences) ||
    !isValidNonNegativeInteger(absencesTaken)
  ) {
    return {
      tier: "invalid",
      label: "Invalid data",
      isZeroAllowance: false,
      isExceeded: false,
      isInvalid: true,
    };
  }

  const normalizedMax = normalizeZero(maxAbsences);
  const normalizedTaken = normalizeZero(absencesTaken);

  if (normalizedMax === 0) {
    if (normalizedTaken === 0) {
      return {
        tier: "no_allowance",
        label: "No absences allowed",
        isZeroAllowance: true,
        isExceeded: false,
        isInvalid: false,
      };
    }

    return {
      tier: "exceeded",
      label: "Allowance exceeded",
      isZeroAllowance: true,
      isExceeded: true,
      isInvalid: false,
    };
  }

  if (normalizedTaken > normalizedMax) {
    return {
      tier: "exceeded",
      label: "Allowance exceeded",
      isZeroAllowance: false,
      isExceeded: true,
      isInvalid: false,
    };
  }

  if (normalizedTaken === normalizedMax) {
    return {
      tier: "limit_reached",
      label: "Limit Reached",
      isZeroAllowance: false,
      isExceeded: false,
      isInvalid: false,
    };
  }

  const remaining = normalizedMax - normalizedTaken;
  if (remaining <= 2) {
    return {
      tier: "getting_close",
      label: "Getting Close",
      isZeroAllowance: false,
      isExceeded: false,
      isInvalid: false,
    };
  }

  return {
    tier: "safe",
    label: "Safe",
    isZeroAllowance: false,
    isExceeded: false,
    isInvalid: false,
  };
}

/**
 * Calculates course-level absence allowance metrics for a single course.
 * Counts only absences matching `course.id`.
 */
export function calculateCourseAllowanceMetric(
  course: AnalyticsCourseInput,
  absences: readonly AnalyticsAbsenceInput[]
): CourseAllowanceMetric {
  let absencesTaken = 0;
  for (const absence of absences) {
    if (absence.course_id === course.id) {
      absencesTaken += 1;
    }
  }

  const status = classifyCourseAllowance(course.max_absences, absencesTaken);
  const warnings: AnalyticsDataWarning[] = [];

  if (status.isInvalid) {
    warnings.push({
      code: "INVALID_MAX_ABSENCES",
      message: `Course "${course.name}" (${course.code}) has an invalid maximum absence allowance (${String(course.max_absences)}).`,
      entityId: course.id,
    });

    return {
      courseId: course.id,
      semesterId: course.semester_id,
      courseName: course.name,
      courseCode: course.code,
      maxAbsences: course.max_absences,
      absencesTaken,
      remainingAllowance: null,
      exceededBy: null,
      utilizationPercentage: null,
      clampedUtilizationPercentage: null,
      status,
      warnings,
    };
  }

  const normalizedMax = normalizeZero(course.max_absences);
  const remainingAllowance = Math.max(normalizedMax - absencesTaken, 0);
  const exceededBy = Math.max(absencesTaken - normalizedMax, 0);
  const utilizationPercentage =
    normalizedMax > 0 ? (absencesTaken / normalizedMax) * 100 : null;
  const clampedUtilizationPercentage =
    utilizationPercentage !== null ? Math.min(utilizationPercentage, 100) : null;

  if (exceededBy > 0) {
    warnings.push({
      code: "ALLOWANCE_EXCEEDED",
      message: `Course "${course.name}" (${course.code}) exceeded its absence allowance by ${exceededBy}.`,
      entityId: course.id,
    });
  }

  return {
    courseId: course.id,
    semesterId: course.semester_id,
    courseName: course.name,
    courseCode: course.code,
    maxAbsences: normalizedMax,
    absencesTaken,
    remainingAllowance,
    exceededBy,
    utilizationPercentage,
    clampedUtilizationPercentage,
    status,
    warnings,
  };
}

/**
 * Calculates aggregate absence-allowance metrics across a set of courses.
 * Invalid courses are excluded from denominators and remaining-allowance sums.
 * Orphan absences are preserved in diagnostics and never counted in `totalAbsences`.
 */
export function calculateOverallAllowanceSummary(
  courses: readonly AnalyticsCourseInput[],
  absences: readonly AnalyticsAbsenceInput[],
  semester?: AnalyticsSemesterInput | null
): OverallAllowanceSummary {
  const courseIds = new Set(courses.map((course) => course.id));
  const absencesByCourseId = new Map<string, AnalyticsAbsenceInput[]>();
  const orphanAbsences: AnalyticsAbsenceInput[] = [];
  let totalAbsences = 0;

  for (const absence of absences) {
    if (!courseIds.has(absence.course_id)) {
      orphanAbsences.push(absence);
      continue;
    }

    totalAbsences += 1;
    const list = absencesByCourseId.get(absence.course_id);
    if (list) {
      list.push(absence);
    } else {
      absencesByCourseId.set(absence.course_id, [absence]);
    }
  }

  const courseMetrics: CourseAllowanceMetric[] = [];
  const countsByTier = createEmptyTierCounts();
  const warnings: AnalyticsDataWarning[] = [];

  let validCourseCount = 0;
  let invalidCourseCount = 0;
  let exceededCourseCount = 0;
  let totalAllowedAbsences = 0;
  let totalRemainingAllowance = 0;
  let totalExceededBy = 0;
  let positiveAllowanceAbsences = 0;

  for (const course of courses) {
    const courseAbsences = absencesByCourseId.get(course.id) ?? [];
    const metric = calculateCourseAllowanceMetric(course, courseAbsences);
    courseMetrics.push(metric);
    incrementTierCount(countsByTier, metric.status);
    warnings.push(...metric.warnings);

    if (metric.status.isInvalid) {
      invalidCourseCount += 1;
      continue;
    }

    validCourseCount += 1;
    if (metric.status.isExceeded) {
      exceededCourseCount += 1;
    }

    totalAllowedAbsences += metric.maxAbsences;
    totalRemainingAllowance += metric.remainingAllowance ?? 0;
    totalExceededBy += metric.exceededBy ?? 0;

    if (metric.maxAbsences > 0) {
      positiveAllowanceAbsences += metric.absencesTaken;
    }
  }

  for (const orphan of orphanAbsences) {
    warnings.push({
      code: "ORPHAN_ABSENCE",
      message: `Absence "${orphan.id}" references unknown course "${orphan.course_id}".`,
      entityId: orphan.id,
    });
  }

  if (semester && !hasCompleteSemesterDates(semester)) {
    warnings.push({
      code: "MISSING_SEMESTER_DATES",
      message: `Semester "${semester.name}" is missing start and/or end dates.`,
      entityId: semester.id,
    });
  }

  const overallUtilizationPercentage =
    totalAllowedAbsences > 0
      ? (positiveAllowanceAbsences / totalAllowedAbsences) * 100
      : null;

  return {
    courseCount: courses.length,
    validCourseCount,
    invalidCourseCount,
    hasInvalidCourses: invalidCourseCount > 0,
    exceededCourseCount,
    totalAbsences,
    totalAllowedAbsences,
    totalRemainingAllowance,
    totalExceededBy,
    overallUtilizationPercentage,
    countsByTier,
    overallHealth: resolveOverallHealth(courses.length, countsByTier),
    courses: courseMetrics,
    orphanAbsences,
    warnings,
  };
}

/**
 * Calculates semester-level allowance summaries by grouping courses by `semester_id`
 * and matching absences to each semester's courses.
 */
export function calculateSemesterAllowanceSummaries(
  semesters: readonly AnalyticsSemesterInput[],
  courses: readonly AnalyticsCourseInput[],
  absences: readonly AnalyticsAbsenceInput[]
): SemesterAllowanceSummary[] {
  const coursesBySemester = new Map<string, AnalyticsCourseInput[]>();

  for (const course of courses) {
    const list = coursesBySemester.get(course.semester_id);
    if (list) {
      list.push(course);
    } else {
      coursesBySemester.set(course.semester_id, [course]);
    }
  }

  const absencesByCourseId = new Map<string, AnalyticsAbsenceInput[]>();
  for (const absence of absences) {
    const list = absencesByCourseId.get(absence.course_id);
    if (list) {
      list.push(absence);
    } else {
      absencesByCourseId.set(absence.course_id, [absence]);
    }
  }

  return semesters.map((semester) => {
    const semesterCourses = coursesBySemester.get(semester.id) ?? [];
    const semesterCourseIds = new Set(semesterCourses.map((c) => c.id));
    const semesterAbsences: AnalyticsAbsenceInput[] = [];

    for (const courseId of semesterCourseIds) {
      const matched = absencesByCourseId.get(courseId);
      if (matched) {
        semesterAbsences.push(...matched);
      }
    }

    return {
      semesterId: semester.id,
      semesterName: semester.name,
      startDate: semester.start_date,
      endDate: semester.end_date,
      isActive: semester.is_active,
      hasCompleteDates: hasCompleteSemesterDates(semester),
      summary: calculateOverallAllowanceSummary(
        semesterCourses,
        semesterAbsences,
        semester
      ),
    };
  });
}
