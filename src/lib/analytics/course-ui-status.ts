import { classifyCourseAllowance } from "./allowance-metrics";
import type { CourseAllowanceStatus } from "./types";

export type CourseUiBadgeVariant = "safe" | "warning" | "danger" | "neutral";

export type CourseAllowanceUiState = {
  classification: CourseAllowanceStatus;
  badgeVariant: CourseUiBadgeVariant;
  label: CourseAllowanceStatus["label"];
  remaining: number;
  exceededBy: number;
  isExceeded: boolean;
  isLimitReached: boolean;
  isNoAllowance: boolean;
  isGettingClose: boolean;
  requiresAttention: boolean;
  blocksNewAbsence: boolean;
};

export type DashboardHealthSummary<T extends { max_absences: number }> = {
  safeCourses: T[];
  warningCourses: T[];
  attentionCourses: T[];
  noAllowanceCourses: T[];
  overallHealth: {
    title: string;
    description: string;
    alertVariant: "error" | "warning" | "success" | "info";
    badgeVariant: "danger" | "warning" | "safe" | "inactive" | "neutral";
  };
};

/**
 * Maps `classifyCourseAllowance(maxAbsences, absencesTaken)` into consistent
 * UI badge, health-risk, and absence-entry guard flags.
 */
export function getCourseAllowanceBadgeState(
  maxAbsences: number,
  absencesTaken: number
): CourseAllowanceUiState {
  const classification = classifyCourseAllowance(maxAbsences, absencesTaken);
  const remaining = classification.isInvalid
    ? 0
    : Math.max(maxAbsences - absencesTaken, 0);
  const exceededBy = classification.isInvalid
    ? 0
    : Math.max(absencesTaken - maxAbsences, 0);

  switch (classification.tier) {
    case "safe":
      return {
        classification,
        badgeVariant: "safe",
        label: classification.label,
        remaining,
        exceededBy: 0,
        isExceeded: false,
        isLimitReached: false,
        isNoAllowance: false,
        isGettingClose: false,
        requiresAttention: false,
        blocksNewAbsence: false,
      };

    case "getting_close":
      return {
        classification,
        badgeVariant: "warning",
        label: classification.label,
        remaining,
        exceededBy: 0,
        isExceeded: false,
        isLimitReached: false,
        isNoAllowance: false,
        isGettingClose: true,
        requiresAttention: false,
        blocksNewAbsence: false,
      };

    case "limit_reached":
      return {
        classification,
        badgeVariant: "danger",
        label: classification.label,
        remaining: 0,
        exceededBy: 0,
        isExceeded: false,
        isLimitReached: true,
        isNoAllowance: false,
        isGettingClose: false,
        requiresAttention: true,
        blocksNewAbsence: true,
      };

    case "exceeded":
      return {
        classification,
        badgeVariant: "danger",
        label: classification.label,
        remaining: 0,
        exceededBy,
        isExceeded: true,
        isLimitReached: false,
        isNoAllowance: classification.isZeroAllowance,
        isGettingClose: false,
        requiresAttention: true,
        blocksNewAbsence: true,
      };

    case "no_allowance":
      return {
        classification,
        badgeVariant: "neutral",
        label: classification.label,
        remaining: 0,
        exceededBy: 0,
        isExceeded: false,
        isLimitReached: false,
        isNoAllowance: true,
        isGettingClose: false,
        requiresAttention: false,
        blocksNewAbsence: true,
      };

    case "invalid":
      return {
        classification,
        badgeVariant: "danger",
        label: classification.label,
        remaining: 0,
        exceededBy: 0,
        isExceeded: false,
        isLimitReached: false,
        isNoAllowance: false,
        isGettingClose: false,
        requiresAttention: true,
        blocksNewAbsence: true,
      };
  }
}

/**
 * Evaluates Dashboard course buckets and overall semester health without
 * treating `(max_absences = 0, absencesTaken = 0)` as an exhausted limit or
 * escalating overall health to "Attention Needed".
 */
export function evaluateDashboardCourseHealth<
  T extends { max_absences: number },
>(
  courses: readonly T[],
  getAbsenceCount: (course: T) => number,
  hasActiveSemester = true
): DashboardHealthSummary<T> {
  const safeCourses: T[] = [];
  const warningCourses: T[] = [];
  const attentionCourses: T[] = [];
  const noAllowanceCourses: T[] = [];

  for (const course of courses) {
    const state = getCourseAllowanceBadgeState(
      course.max_absences,
      getAbsenceCount(course)
    );

    if (state.requiresAttention) {
      attentionCourses.push(course);
    } else if (state.isNoAllowance) {
      noAllowanceCourses.push(course);
    } else if (state.isGettingClose) {
      warningCourses.push(course);
    } else {
      safeCourses.push(course);
    }
  }

  if (!hasActiveSemester) {
    return {
      safeCourses,
      warningCourses,
      attentionCourses,
      noAllowanceCourses,
      overallHealth: {
        title: "No Active Semester",
        description:
          "Create or activate a semester to start tracking your attendance.",
        alertVariant: "info",
        badgeVariant: "inactive",
      },
    };
  }

  if (attentionCourses.length > 0) {
    return {
      safeCourses,
      warningCourses,
      attentionCourses,
      noAllowanceCourses,
      overallHealth: {
        title: "Attention Needed",
        description:
          "One or more courses have reached or exceeded their maximum absence limit.",
        alertVariant: "error",
        badgeVariant: "danger",
      },
    };
  }

  if (warningCourses.length > 0) {
    return {
      safeCourses,
      warningCourses,
      attentionCourses,
      noAllowanceCourses,
      overallHealth: {
        title: "Be Careful",
        description:
          "You are getting close to the absence limit in one or more courses.",
        alertVariant: "warning",
        badgeVariant: "warning",
      },
    };
  }

  if (courses.length > 0) {
    return {
      safeCourses,
      warningCourses,
      attentionCourses,
      noAllowanceCourses,
      overallHealth: {
        title: "Good",
        description:
          safeCourses.length > 0
            ? "Your current absence allowance looks comfortable across all courses."
            : "No courses have exceeded their allowance; zero-allowance courses have 0 logged absences.",
        alertVariant: "success",
        badgeVariant: "safe",
      },
    };
  }

  return {
    safeCourses,
    warningCourses,
    attentionCourses,
    noAllowanceCourses,
    overallHealth: {
      title: "No Courses",
      description: "Add courses to start tracking your semester health.",
      alertVariant: "info",
      badgeVariant: "neutral",
    },
  };
}
