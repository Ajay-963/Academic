import { describe, expect, it } from "vitest";
import {
  calculateCourseAllowanceMetric,
  calculateOverallAllowanceSummary,
  calculateSemesterAllowanceSummaries,
  classifyCourseAllowance,
} from "../allowance-metrics";
import type {
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsSemesterInput,
} from "../types";

function makeCourse(
  overrides: Partial<AnalyticsCourseInput> = {}
): AnalyticsCourseInput {
  return {
    id: "course-1",
    semester_id: "sem-1",
    name: "Algorithms",
    code: "CS201",
    max_absences: 5,
    ...overrides,
  };
}

function makeAbsence(
  overrides: Partial<AnalyticsAbsenceInput> = {}
): AnalyticsAbsenceInput {
  return {
    id: "abs-1",
    course_id: "course-1",
    reason_id: null,
    date: "2026-09-10",
    ...overrides,
  };
}

function makeSemester(
  overrides: Partial<AnalyticsSemesterInput> = {}
): AnalyticsSemesterInput {
  return {
    id: "sem-1",
    name: "Fall 2026",
    start_date: "2026-08-01",
    end_date: "2026-12-15",
    is_active: true,
    ...overrides,
  };
}

describe("allowance-metrics", () => {
  describe("classifyCourseAllowance", () => {
    it("classifies safe, getting_close, and limit_reached boundaries accurately", () => {
      // max = 6: remaining 3 -> safe; remaining 2,1 -> getting_close; remaining 0 -> limit_reached
      expect(classifyCourseAllowance(6, 0)).toEqual({
        tier: "safe",
        label: "Safe",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: false,
      });
      expect(classifyCourseAllowance(6, 3)).toEqual({
        tier: "safe",
        label: "Safe",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: false,
      });
      expect(classifyCourseAllowance(6, 4)).toEqual({
        tier: "getting_close",
        label: "Getting Close",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: false,
      });
      expect(classifyCourseAllowance(6, 5)).toEqual({
        tier: "getting_close",
        label: "Getting Close",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: false,
      });
      expect(classifyCourseAllowance(6, 6)).toEqual({
        tier: "limit_reached",
        label: "Limit Reached",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: false,
      });
    });

    it("handles zero-allowance courses distinctly for 0 and >=1 absences", () => {
      expect(classifyCourseAllowance(0, 0)).toEqual({
        tier: "no_allowance",
        label: "No absences allowed",
        isZeroAllowance: true,
        isExceeded: false,
        isInvalid: false,
      });

      expect(classifyCourseAllowance(0, 1)).toEqual({
        tier: "exceeded",
        label: "Allowance exceeded",
        isZeroAllowance: true,
        isExceeded: true,
        isInvalid: false,
      });

      expect(classifyCourseAllowance(0, 3)).toEqual({
        tier: "exceeded",
        label: "Allowance exceeded",
        isZeroAllowance: true,
        isExceeded: true,
        isInvalid: false,
      });
    });

    it("classifies taken > max as exceeded", () => {
      expect(classifyCourseAllowance(4, 5)).toEqual({
        tier: "exceeded",
        label: "Allowance exceeded",
        isZeroAllowance: false,
        isExceeded: true,
        isInvalid: false,
      });
    });

    it("rejects negative, fractional, NaN, and infinite inputs as invalid", () => {
      const invalidNumbers = [
        -1,
        -5,
        1.5,
        0.25,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
      ];

      for (const badMax of invalidNumbers) {
        const status = classifyCourseAllowance(badMax, 0);
        expect(status).toEqual({
          tier: "invalid",
          label: "Invalid data",
          isZeroAllowance: false,
          isExceeded: false,
          isInvalid: true,
        });
      }

      for (const badTaken of invalidNumbers) {
        const status = classifyCourseAllowance(5, badTaken);
        expect(status).toEqual({
          tier: "invalid",
          label: "Invalid data",
          isZeroAllowance: false,
          isExceeded: false,
          isInvalid: true,
        });
      }
    });
  });

  describe("calculateCourseAllowanceMetric", () => {
    it("counts only matching course absences and computes utilization", () => {
      const course = makeCourse({ id: "c1", max_absences: 5 });
      const absences = [
        makeAbsence({ id: "a1", course_id: "c1" }),
        makeAbsence({ id: "a2", course_id: "c1" }),
        makeAbsence({ id: "a3", course_id: "other-course" }),
      ];

      const metric = calculateCourseAllowanceMetric(course, absences);
      expect(metric).toEqual({
        courseId: "c1",
        semesterId: "sem-1",
        courseName: "Algorithms",
        courseCode: "CS201",
        maxAbsences: 5,
        absencesTaken: 2,
        remainingAllowance: 3,
        exceededBy: 0,
        utilizationPercentage: 40,
        clampedUtilizationPercentage: 40,
        status: {
          tier: "safe",
          label: "Safe",
          isZeroAllowance: false,
          isExceeded: false,
          isInvalid: false,
        },
        warnings: [],
      });
    });

    it("clamps remainingAllowance to 0, exposes raw & clamped utilization, and warns on exceeded allowance", () => {
      const course = makeCourse({ id: "c1", max_absences: 4 });
      const absences = Array.from({ length: 6 }, (_, i) =>
        makeAbsence({ id: `a-${i}`, course_id: "c1" })
      );

      const metric = calculateCourseAllowanceMetric(course, absences);
      expect(metric.absencesTaken).toBe(6);
      expect(metric.remainingAllowance).toBe(0);
      expect(metric.exceededBy).toBe(2);
      expect(metric.utilizationPercentage).toBe(150);
      expect(metric.clampedUtilizationPercentage).toBe(100);
      expect(metric.status.tier).toBe("exceeded");
      expect(metric.warnings).toHaveLength(1);
      expect(metric.warnings[0]).toMatchObject({
        code: "ALLOWANCE_EXCEEDED",
        entityId: "c1",
      });
    });

    it("returns null utilization for max_absences = 0 without dividing by zero", () => {
      const course = makeCourse({ id: "c0", max_absences: 0 });

      const zeroTaken = calculateCourseAllowanceMetric(course, []);
      expect(zeroTaken.remainingAllowance).toBe(0);
      expect(zeroTaken.exceededBy).toBe(0);
      expect(zeroTaken.utilizationPercentage).toBeNull();
      expect(zeroTaken.clampedUtilizationPercentage).toBeNull();
      expect(zeroTaken.status.tier).toBe("no_allowance");
      expect(zeroTaken.warnings).toEqual([]);

      const oneTaken = calculateCourseAllowanceMetric(course, [
        makeAbsence({ id: "a1", course_id: "c0" }),
      ]);
      expect(oneTaken.remainingAllowance).toBe(0);
      expect(oneTaken.exceededBy).toBe(1);
      expect(oneTaken.utilizationPercentage).toBeNull();
      expect(oneTaken.clampedUtilizationPercentage).toBeNull();
      expect(oneTaken.status).toEqual({
        tier: "exceeded",
        label: "Allowance exceeded",
        isZeroAllowance: true,
        isExceeded: true,
        isInvalid: false,
      });
      expect(oneTaken.warnings.map((w) => w.code)).toEqual([
        "ALLOWANCE_EXCEEDED",
      ]);
    });

    it("returns null dependent numeric metrics and emits INVALID_MAX_ABSENCES for invalid max_absences", () => {
      const invalidCourse = makeCourse({ id: "c-bad", max_absences: -2 });
      const metric = calculateCourseAllowanceMetric(invalidCourse, [
        makeAbsence({ id: "a1", course_id: "c-bad" }),
      ]);

      expect(metric.absencesTaken).toBe(1);
      expect(metric.remainingAllowance).toBeNull();
      expect(metric.exceededBy).toBeNull();
      expect(metric.utilizationPercentage).toBeNull();
      expect(metric.clampedUtilizationPercentage).toBeNull();
      expect(metric.status).toEqual({
        tier: "invalid",
        label: "Invalid data",
        isZeroAllowance: false,
        isExceeded: false,
        isInvalid: true,
      });
      expect(metric.warnings).toHaveLength(1);
      expect(metric.warnings[0]).toMatchObject({
        code: "INVALID_MAX_ABSENCES",
        entityId: "c-bad",
      });
    });
  });

  describe("calculateOverallAllowanceSummary", () => {
    it("handles empty course datasets safely while preserving any orphan absences", () => {
      const empty = calculateOverallAllowanceSummary([], []);
      expect(empty).toEqual({
        courseCount: 0,
        validCourseCount: 0,
        invalidCourseCount: 0,
        hasInvalidCourses: false,
        exceededCourseCount: 0,
        totalAbsences: 0,
        totalAllowedAbsences: 0,
        totalRemainingAllowance: 0,
        totalExceededBy: 0,
        overallUtilizationPercentage: null,
        countsByTier: {
          safe: 0,
          gettingClose: 0,
          limitReached: 0,
          noAllowance: 0,
          exceeded: 0,
          invalid: 0,
        },
        overallHealth: { tier: "empty", label: "No Courses" },
        courses: [],
        orphanAbsences: [],
        warnings: [],
      });

      const orphan = makeAbsence({ id: "a-orphan", course_id: "missing" });
      const emptyWithOrphan = calculateOverallAllowanceSummary([], [orphan]);
      expect(emptyWithOrphan.totalAbsences).toBe(0);
      expect(emptyWithOrphan.orphanAbsences).toEqual([orphan]);
      expect(emptyWithOrphan.warnings.map((w) => w.code)).toEqual([
        "ORPHAN_ABSENCE",
      ]);
    });

    it("covers every overallHealth branch deterministically", () => {
      // 1. good: safe + zero-allowance with 0 absences
      const goodSummary = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c1", max_absences: 5 }),
          makeCourse({ id: "c2", max_absences: 0 }),
        ],
        [makeAbsence({ id: "a1", course_id: "c1" })]
      );
      expect(goodSummary.overallHealth).toEqual({
        tier: "good",
        label: "Good",
      });
      expect(goodSummary.overallUtilizationPercentage).toBe(20);

      // 2. be_careful: getting_close + safe + no_allowance
      const carefulSummary = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c1", max_absences: 4 }),
          makeCourse({ id: "c2", max_absences: 10 }),
          makeCourse({ id: "c3", max_absences: 0 }),
        ],
        [
          makeAbsence({ id: "a1", course_id: "c1" }),
          makeAbsence({ id: "a2", course_id: "c1" }),
        ]
      );
      expect(carefulSummary.overallHealth).toEqual({
        tier: "be_careful",
        label: "Be Careful",
      });

      // 3. attention_needed: limit_reached overrides safe courses
      const limitSummary = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c1", max_absences: 2 }),
          makeCourse({ id: "c2", max_absences: 10 }),
        ],
        [
          makeAbsence({ id: "a1", course_id: "c1" }),
          makeAbsence({ id: "a2", course_id: "c1" }),
        ]
      );
      expect(limitSummary.overallHealth).toEqual({
        tier: "attention_needed",
        label: "Attention Needed",
      });

      // 4. attention_needed: exceeded course not overridden by low aggregate utilization
      const exceededLowRatioSummary = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c1", max_absences: 2 }),
          makeCourse({ id: "c2", max_absences: 10 }),
          makeCourse({ id: "c3", max_absences: 10 }),
        ],
        [
          makeAbsence({ id: "a1", course_id: "c1" }),
          makeAbsence({ id: "a2", course_id: "c1" }),
          makeAbsence({ id: "a3", course_id: "c1" }),
        ]
      );
      expect(exceededLowRatioSummary.overallUtilizationPercentage).toBeCloseTo(
        (3 / 22) * 100,
        5
      );
      expect(exceededLowRatioSummary.exceededCourseCount).toBe(1);
      expect(exceededLowRatioSummary.totalExceededBy).toBe(1);
      expect(exceededLowRatioSummary.overallHealth).toEqual({
        tier: "attention_needed",
        label: "Attention Needed",
      });

      // 5. attention_needed: invalid course prevents "good"
      const invalidSummary = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c1", max_absences: -1 }),
          makeCourse({ id: "c2", max_absences: 10 }),
        ],
        []
      );
      expect(invalidSummary.hasInvalidCourses).toBe(true);
      expect(invalidSummary.invalidCourseCount).toBe(1);
      expect(invalidSummary.overallHealth).toEqual({
        tier: "attention_needed",
        label: "Attention Needed",
      });
    });

    it("excludes invalid courses from denominators, uses per-course clamped remaining, and separates zero-allowance absences from positive-allowance utilization", () => {
      const courses = [
        makeCourse({ id: "c-pos-safe", max_absences: 6 }), // 1 taken -> 5 rem
        makeCourse({ id: "c-pos-exc", max_absences: 2 }), // 4 taken -> 0 rem, +2 exceeded
        makeCourse({ id: "c-zero-exc", max_absences: 0 }), // 1 taken -> 0 rem, +1 exceeded
        makeCourse({ id: "c-invalid", max_absences: -3 }), // 2 taken -> excluded from sums
      ];
      const absences = [
        makeAbsence({ id: "a1", course_id: "c-pos-safe" }),
        makeAbsence({ id: "a2", course_id: "c-pos-exc" }),
        makeAbsence({ id: "a3", course_id: "c-pos-exc" }),
        makeAbsence({ id: "a4", course_id: "c-pos-exc" }),
        makeAbsence({ id: "a5", course_id: "c-pos-exc" }),
        makeAbsence({ id: "a6", course_id: "c-zero-exc" }),
        makeAbsence({ id: "a7", course_id: "c-invalid" }),
        makeAbsence({ id: "a8", course_id: "c-invalid" }),
        makeAbsence({ id: "a9", course_id: "does-not-exist" }),
      ];

      const summary = calculateOverallAllowanceSummary(courses, absences);

      expect(summary.courseCount).toBe(4);
      expect(summary.validCourseCount).toBe(3);
      expect(summary.invalidCourseCount).toBe(1);
      expect(summary.hasInvalidCourses).toBe(true);
      expect(summary.exceededCourseCount).toBe(2);

      // totalAbsences includes matched courses (including zero-allowance and invalid), excludes 1 orphan
      expect(summary.totalAbsences).toBe(8);
      // Denominator excludes invalid (-3): 6 + 2 + 0 = 8
      expect(summary.totalAllowedAbsences).toBe(8);
      // Clamped remaining per valid course: 5 + 0 + 0 = 5 (never netted down by exceeded courses)
      expect(summary.totalRemainingAllowance).toBe(5);
      // Total exceeded across valid courses: 0 + 2 + 1 = 3
      expect(summary.totalExceededBy).toBe(3);
      // Utilization only from valid courses with positive allowance: (1 + 4) / (6 + 2) = 62.5%
      expect(summary.overallUtilizationPercentage).toBe(62.5);

      expect(summary.orphanAbsences).toHaveLength(1);
      expect(summary.orphanAbsences[0].id).toBe("a9");
      expect(summary.warnings.map((w) => w.code)).toEqual([
        "ALLOWANCE_EXCEEDED",
        "ALLOWANCE_EXCEEDED",
        "INVALID_MAX_ABSENCES",
        "ORPHAN_ABSENCE",
      ]);
    });

    it("returns null overallUtilizationPercentage when no positive-allowance valid courses exist", () => {
      const onlyZeroAndInvalid = calculateOverallAllowanceSummary(
        [
          makeCourse({ id: "c0", max_absences: 0 }),
          makeCourse({ id: "cbad", max_absences: 1.5 }),
        ],
        [makeAbsence({ id: "a1", course_id: "c0" })]
      );

      expect(onlyZeroAndInvalid.totalAllowedAbsences).toBe(0);
      expect(onlyZeroAndInvalid.overallUtilizationPercentage).toBeNull();
      expect(onlyZeroAndInvalid.totalAbsences).toBe(1);
      expect(onlyZeroAndInvalid.exceededCourseCount).toBe(1);
    });

    it("emits MISSING_SEMESTER_DATES when semester dates are null and handles duplicate course IDs predictably", () => {
      const semester = makeSemester({
        id: "sem-undated",
        start_date: null,
        end_date: null,
      });
      const duplicateCourses = [
        makeCourse({ id: "c1", max_absences: 4 }),
        makeCourse({ id: "c1", max_absences: 4 }),
      ];
      const absences = [makeAbsence({ id: "a1", course_id: "c1" })];

      const summary = calculateOverallAllowanceSummary(
        duplicateCourses,
        absences,
        semester
      );

      expect(summary.courses).toHaveLength(2);
      // totalAbsences counts matched absence records once without double-counting
      expect(summary.totalAbsences).toBe(1);
      expect(summary.warnings.map((w) => w.code)).toContain(
        "MISSING_SEMESTER_DATES"
      );
    });
  });

  describe("calculateSemesterAllowanceSummaries", () => {
    it("groups courses and absences per semester without cross-semester orphan warnings", () => {
      const semesters: AnalyticsSemesterInput[] = [
        makeSemester({ id: "sem-1", name: "Fall 2026", is_active: true }),
        makeSemester({
          id: "sem-2",
          name: "Spring 2026",
          start_date: null,
          end_date: "2026-05-20",
          is_active: false,
        }),
        makeSemester({
          id: "sem-empty",
          name: "Summer 2026",
          start_date: "2026-06-01",
          end_date: "2026-07-15",
          is_active: false,
        }),
      ];

      const courses: AnalyticsCourseInput[] = [
        makeCourse({ id: "c1", semester_id: "sem-1", max_absences: 5 }),
        makeCourse({ id: "c2", semester_id: "sem-1", max_absences: 0 }),
        makeCourse({ id: "c3", semester_id: "sem-2", max_absences: -1 }),
      ];

      const absences: AnalyticsAbsenceInput[] = [
        makeAbsence({ id: "a1", course_id: "c1" }),
        makeAbsence({ id: "a2", course_id: "c2" }),
      ];

      const results = calculateSemesterAllowanceSummaries(
        semesters,
        courses,
        absences
      );

      expect(results).toHaveLength(3);

      // sem-1: 1 safe, 1 zero-allowance exceeded
      expect(results[0]).toMatchObject({
        semesterId: "sem-1",
        semesterName: "Fall 2026",
        isActive: true,
        hasCompleteDates: true,
      });
      expect(results[0].summary.courseCount).toBe(2);
      expect(results[0].summary.totalAbsences).toBe(2);
      expect(results[0].summary.exceededCourseCount).toBe(1);
      expect(results[0].summary.orphanAbsences).toEqual([]);
      expect(results[0].summary.overallHealth.tier).toBe("attention_needed");

      // sem-2: missing start_date + invalid course
      expect(results[1].hasCompleteDates).toBe(false);
      expect(results[1].summary.invalidCourseCount).toBe(1);
      expect(results[1].summary.orphanAbsences).toEqual([]);
      expect(results[1].summary.warnings.map((w) => w.code)).toEqual([
        "INVALID_MAX_ABSENCES",
        "MISSING_SEMESTER_DATES",
      ]);

      // sem-empty: no courses, no cross-semester orphan warnings
      expect(results[2].hasCompleteDates).toBe(true);
      expect(results[2].summary.courseCount).toBe(0);
      expect(results[2].summary.overallHealth).toEqual({
        tier: "empty",
        label: "No Courses",
      });
      expect(results[2].summary.orphanAbsences).toEqual([]);
      expect(results[2].summary.warnings).toEqual([]);
    });
  });
});
