import { findSelectedSemester, sortSemestersForSelector, type SemesterScopeSelection } from "./filters";
import {
  predictSemesterCoursesPace,
  type CoursePacePrediction,
  type CoursePaceStatusTier,
} from "./pace-predictor";
import type { AnalyticsDataset, AnalyticsSemesterInput } from "./types";

export const PACE_STATUS_PRIORITY: Record<CoursePaceStatusTier, number> = {
  invalid_course_data: 0,
  allowance_exceeded: 1,
  limit_reached: 2,
  projected_to_exceed: 3,
  projected_near_limit: 4,
  within_allowance_pace: 5,
  no_absences_recorded: 6,
  no_allowance: 7,
  semester_not_started: 8,
  semester_ended: 9,
  missing_semester_dates: 10,
  invalid_semester_dates: 11,
  reversed_semester_dates: 12,
  invalid_reference_date: 13,
};

export type PacePredictionSemesterGroup = {
  semester: AnalyticsSemesterInput;
  predictions: CoursePacePrediction[];
};

export type ScopedPacePredictorView = {
  referenceDate: string;
  groups: PacePredictionSemesterGroup[];
  totalCoursesCount: number;
};

function comparePredictions(
  a: CoursePacePrediction,
  b: CoursePacePrediction
): number {
  const rankA = PACE_STATUS_PRIORITY[a.status];
  const rankB = PACE_STATUS_PRIORITY[b.status];
  if (rankA !== rankB) {
    return rankA - rankB;
  }

  const nameCompare = a.courseName.localeCompare(b.courseName);
  if (nameCompare !== 0) {
    return nameCompare;
  }

  const codeCompare = a.courseCode.localeCompare(b.courseCode);
  if (codeCompare !== 0) {
    return codeCompare;
  }

  return a.courseId < b.courseId ? -1 : a.courseId > b.courseId ? 1 : 0;
}

/**
 * Builds semester-grouped Allowance Pace Predictor views using the existing
 * `predictSemesterCoursesPace()` engine without mixing courses across semesters.
 */
export function buildScopedPacePredictions(
  dataset: AnalyticsDataset,
  semesterScope: SemesterScopeSelection,
  referenceDate: string
): ScopedPacePredictorView {
  const sortedSemesters = sortSemestersForSelector(dataset.semesters);
  const selectedSemester = findSelectedSemester(sortedSemesters, semesterScope);

  const targetSemesters = selectedSemester
    ? [selectedSemester]
    : sortedSemesters;
  const targetSemesterIds = new Set(targetSemesters.map((sem) => sem.id));

  const targetCourses = dataset.courses.filter((course) =>
    targetSemesterIds.has(course.semester_id)
  );
  const targetCourseIds = new Set(targetCourses.map((course) => course.id));
  const targetAbsences = dataset.absences.filter((absence) =>
    targetCourseIds.has(absence.course_id)
  );

  const allPredictions = predictSemesterCoursesPace(
    targetSemesters,
    targetCourses,
    targetAbsences,
    referenceDate
  );

  const bySemesterId = new Map<string, CoursePacePrediction[]>();
  for (const prediction of allPredictions) {
    const existing = bySemesterId.get(prediction.semesterId);
    if (existing) {
      existing.push(prediction);
    } else {
      bySemesterId.set(prediction.semesterId, [prediction]);
    }
  }

  const groups: PacePredictionSemesterGroup[] = targetSemesters.map(
    (semester) => ({
      semester,
      predictions: [...(bySemesterId.get(semester.id) ?? [])].sort(
        comparePredictions
      ),
    })
  );

  return {
    referenceDate,
    groups,
    totalCoursesCount: allPredictions.length,
  };
}
