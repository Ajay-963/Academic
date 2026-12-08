import { describe, expect, it } from "vitest";
import {
  getCalendarDayDifference,
  predictAllowancePace,
  predictCourseAllowancePace,
  predictSemesterCoursesPace,
} from "../pace-predictor";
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
    name: "Distributed Systems",
    code: "CS401",
    max_absences: 6,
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
    end_date: "2026-11-30",
    is_active: true,
    ...overrides,
  };
}

function makeAbsence(
  id: string,
  courseId = "course-1",
  date = "2026-08-10"
): AnalyticsAbsenceInput {
  return {
    id,
    course_id: courseId,
    reason_id: null,
    date,
  };
}

describe("pace-predictor", () => {
  describe("getCalendarDayDifference", () => {
    it("computes inclusive and signed calendar day differences strictly", () => {
      expect(getCalendarDayDifference("2026-08-01", "2026-08-01")).toBe(0);
      expect(getCalendarDayDifference("2026-08-01", "2026-08-10")).toBe(9);
      expect(getCalendarDayDifference("2026-08-10", "2026-08-01")).toBe(-9);
    });

    it("handles leap-year February boundaries accurately", () => {
      expect(getCalendarDayDifference("2024-02-28", "2024-03-01")).toBe(2);
      expect(getCalendarDayDifference("2025-02-28", "2025-03-01")).toBe(1);
    });

    it("handles year 0001 and year 9999 boundaries without Date.UTC year remapping", () => {
      expect(getCalendarDayDifference("0001-01-01", "0001-01-31")).toBe(30);
      expect(getCalendarDayDifference("9999-12-01", "9999-12-31")).toBe(30);
      expect(getCalendarDayDifference("0001-01-01", "9999-12-31")).toBe(
        3_652_058
      );
    });

    it("returns null for invalid dates", () => {
      expect(getCalendarDayDifference("2025-02-29", "2025-03-01")).toBeNull();
      expect(getCalendarDayDifference("0000-01-01", "0001-01-01")).toBeNull();
      expect(getCalendarDayDifference(null, "2026-08-01")).toBeNull();
    });
  });

  describe("predictAllowancePace", () => {
    it("projects exhaustion before semester end when pace exceeds allowance", () => {
      // 30-day semester: 2026-08-01..2026-08-30. Ref: 2026-08-10 -> elapsed = 10, remaining = 20.
      // max = 5, taken = 3 -> rate = 0.3/day, remainingAllowance = 2.
      // daysToExhaust = 2 / 0.3 = 6.6667 -> ceil = 7 -> 2026-08-17 (before 2026-08-30).
      // projectedTotal = 3 + 0.3 * 20 = 9 -> projectedRemaining = -4.
      const result = predictAllowancePace({
        courseId: "c1",
        maxAbsences: 5,
        absencesTaken: 3,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-08-30",
        referenceDate: "2026-08-10",
      });

      expect(result.status).toBe("projected_to_exceed");
      expect(result.totalSemesterDays).toBe(30);
      expect(result.elapsedDays).toBe(10);
      expect(result.remainingDays).toBe(20);
      expect(result.remainingAllowance).toBe(2);
      expect(result.elapsedAbsenceRate).toBeCloseTo(0.3, 6);
      expect(result.weeklyAbsenceRate).toBeCloseTo(2.1, 6);
      expect(result.estimatedDaysUntilExhaustion).toBeCloseTo(20 / 3, 6);
      expect(result.projectedTotalAbsencesAtEnd).toBeCloseTo(9, 6);
      expect(result.projectedRemainingAtEnd).toBeCloseTo(-4, 6);
      expect(result.projectedExhaustionDate).toBe("2026-08-17");
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(true);
      expect(result.projectedAfterSemesterEnd).toBe(false);
      expect(result.isEstimate).toBe(true);
    });

    it("projects within_allowance_pace without claiming an in-semester exhaustion date", () => {
      // 60-day semester: 2026-08-01..2026-09-29. Ref: 2026-08-30 -> elapsed = 30, remaining = 30.
      // max = 8, taken = 1 -> rate = 1/30/day, projectedTotal = 2, projectedRemaining = 6 (>= 1).
      const result = predictAllowancePace({
        maxAbsences: 8,
        absencesTaken: 1,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-09-29",
        referenceDate: "2026-08-30",
      });

      expect(result.status).toBe("within_allowance_pace");
      expect(result.projectedTotalAbsencesAtEnd).toBeCloseTo(2, 6);
      expect(result.projectedRemainingAtEnd).toBeCloseTo(6, 6);
      expect(result.projectedExhaustionDate).toBeNull();
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(false);
      expect(result.projectedAfterSemesterEnd).toBe(true);
      expect(result.isLowObservationSample).toBe(true);
      expect(result.explanation).toContain("limited history");
    });

    it("classifies projected_near_limit when projected remaining allowance at semester end is < 1", () => {
      // 36-day semester: 2026-08-01..2026-09-05. Ref: 2026-08-30 -> elapsed = 30, remaining = 6.
      // max = 5, taken = 4 -> rate = 4/30/day, projectedTotal = 4 + (4/30)*6 = 4.8.
      // projectedRemaining = 0.2 (< 1, >= 0). Exhaustion occurs after semester end (7.5 > 6).
      const result = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 4,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-09-05",
        referenceDate: "2026-08-30",
      });

      expect(result.status).toBe("projected_near_limit");
      expect(result.projectedRemainingAtEnd).toBeCloseTo(0.2, 6);
      expect(result.projectedExhaustionDate).toBeNull();
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(false);
      expect(result.projectedAfterSemesterEnd).toBe(true);
    });

    it("classifies exact end-of-semester tie as projected_near_limit with end date", () => {
      // 10-day semester: 2026-08-01..2026-08-10. Ref: 2026-08-05 -> elapsed = 5, remaining = 5.
      // max = 4, taken = 2 -> rate = 0.4/day, projectedTotal = 4, projectedRemaining = 0.
      const result = predictAllowancePace({
        maxAbsences: 4,
        absencesTaken: 2,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-08-10",
        referenceDate: "2026-08-05",
      });

      expect(result.status).toBe("projected_near_limit");
      expect(result.projectedRemainingAtEnd).toBeCloseTo(0, 6);
      expect(result.projectedExhaustionDate).toBe("2026-08-10");
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(true);
    });

    it("handles no absences recorded during an active semester", () => {
      const result = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 0,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });

      expect(result.status).toBe("no_absences_recorded");
      expect(result.elapsedAbsenceRate).toBe(0);
      expect(result.estimatedDaysUntilExhaustion).toBeNull();
      expect(result.projectedExhaustionDate).toBeNull();
      expect(result.isEstimate).toBe(false);
    });

    it("handles zero allowance with zero absences and zero allowance with an absence", () => {
      const zeroSafe = predictAllowancePace({
        maxAbsences: 0,
        absencesTaken: 0,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(zeroSafe.status).toBe("no_allowance");
      expect(zeroSafe.statusLabel).toBe("No absences allowed");
      expect(zeroSafe.projectedExhaustionDate).toBeNull();

      const zeroExceeded = predictAllowancePace({
        maxAbsences: 0,
        absencesTaken: 1,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(zeroExceeded.status).toBe("allowance_exceeded");
      expect(zeroExceeded.remainingAllowance).toBe(0);
      expect(zeroExceeded.projectedExhaustionDate).toBeNull();
      expect(zeroExceeded.warnings[0]?.code).toBe("ALLOWANCE_EXCEEDED");
    });

    it("handles allowance exactly reached and allowance exceeded", () => {
      const reached = predictAllowancePace({
        maxAbsences: 4,
        absencesTaken: 4,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(reached.status).toBe("limit_reached");
      expect(reached.remainingAllowance).toBe(0);
      expect(reached.projectedExhaustionDate).toBeNull();

      const exceeded = predictAllowancePace({
        maxAbsences: 4,
        absencesTaken: 6,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(exceeded.status).toBe("allowance_exceeded");
      expect(exceeded.projectedRemainingAtEnd).toBe(-2);
      expect(exceeded.projectedExhaustionDate).toBeNull();
    });

    it("handles semester not yet started and semester already ended", () => {
      const upcoming = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 0,
        semesterStartDate: "2026-08-15",
        semesterEndDate: "2026-12-15",
        referenceDate: "2026-08-01",
      });
      expect(upcoming.status).toBe("semester_not_started");
      if (upcoming.status === "semester_not_started") {
        expect(upcoming.daysUntilStart).toBe(14);
      }
      expect(upcoming.elapsedDays).toBe(0);
      expect(upcoming.projectedExhaustionDate).toBeNull();

      const ended = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 3,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-05-01",
        referenceDate: "2026-09-01",
      });
      expect(ended.status).toBe("semester_ended");
      expect(ended.remainingDays).toBe(0);
      expect(ended.projectedExhaustionDate).toBeNull();
      expect(ended.isEstimate).toBe(false);
    });

    it("handles reference date on semester start (no div by zero) and on semester end", () => {
      const atStart = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-08-10",
        referenceDate: "2026-08-01",
      });
      expect(atStart.elapsedDays).toBe(1);
      expect(atStart.remainingDays).toBe(9);
      expect(atStart.elapsedAbsenceRate).toBe(1);
      expect(atStart.status).toBe("projected_to_exceed");
      expect(atStart.projectedExhaustionDate).toBe("2026-08-05");

      const atEnd = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 2,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-08-10",
        referenceDate: "2026-08-10",
      });
      expect(atEnd.elapsedDays).toBe(10);
      expect(atEnd.remainingDays).toBe(0);
      expect(atEnd.status).toBe("within_allowance_pace");
      expect(atEnd.projectedExhaustionDate).toBeNull();
    });

    it("handles missing, invalid, and reversed semester dates without inventing dates", () => {
      const missingStart = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: null,
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(missingStart.status).toBe("missing_semester_dates");
      expect(missingStart.warnings[0]?.code).toBe("MISSING_SEMESTER_DATES");

      const missingEnd = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "",
        referenceDate: "2026-09-01",
      });
      expect(missingEnd.status).toBe("missing_semester_dates");

      const invalidDate = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "2025-02-29",
        semesterEndDate: "2025-05-01",
        referenceDate: "2025-03-15",
      });
      expect(invalidDate.status).toBe("invalid_semester_dates");
      expect(invalidDate.warnings[0]?.code).toBe("INVALID_DATE_RANGE");

      const reversed = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "2026-12-01",
        semesterEndDate: "2026-08-01",
        referenceDate: "2026-09-01",
      });
      expect(reversed.status).toBe("reversed_semester_dates");
      expect(reversed.warnings[0]?.code).toBe("INVALID_DATE_RANGE");
    });

    it("rejects invalid reference date and invalid numeric inputs safely", () => {
      const badRef = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-99-01",
      });
      expect(badRef.status).toBe("invalid_reference_date");
      expect(badRef.projectedExhaustionDate).toBeNull();

      const negativeMax = predictAllowancePace({
        maxAbsences: -2,
        absencesTaken: 0,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(negativeMax.status).toBe("invalid_course_data");
      expect(negativeMax.warnings[0]?.code).toBe("INVALID_MAX_ABSENCES");

      const fractionalTaken = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1.5,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(fractionalTaken.status).toBe("invalid_course_data");
      expect(fractionalTaken.warnings[0]?.code).toBe("INVALID_ABSENCE_COUNT");

      const nanMax = predictAllowancePace({
        maxAbsences: Number.NaN,
        absencesTaken: 0,
        semesterStartDate: "2026-08-01",
        semesterEndDate: "2026-12-01",
        referenceDate: "2026-09-01",
      });
      expect(nanMax.status).toBe("invalid_course_data");
    });

    it("supports leap years and 0001..9999 extreme year boundaries", () => {
      // Leap year 2024: Feb has 29 days -> 2024-02-01..2024-03-31 has 60 days.
      // Ref 2024-03-01 -> elapsed = 30 days, remaining = 30 days.
      const leapYear = predictAllowancePace({
        maxAbsences: 4,
        absencesTaken: 2,
        semesterStartDate: "2024-02-01",
        semesterEndDate: "2024-03-31",
        referenceDate: "2024-03-01",
      });
      expect(leapYear.totalSemesterDays).toBe(60);
      expect(leapYear.elapsedDays).toBe(30);
      expect(leapYear.remainingDays).toBe(30);
      expect(leapYear.status).toBe("projected_near_limit");
      expect(leapYear.projectedExhaustionDate).toBe("2024-03-31");

      const yearOne = predictAllowancePace({
        maxAbsences: 4,
        absencesTaken: 2,
        semesterStartDate: "0001-01-01",
        semesterEndDate: "0001-01-10",
        referenceDate: "0001-01-05",
      });
      expect(yearOne.status).toBe("projected_near_limit");
      expect(yearOne.elapsedDays).toBe(5);
      expect(yearOne.projectedExhaustionDate).toBe("0001-01-10");

      const year9999 = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 1,
        semesterStartDate: "9999-12-01",
        semesterEndDate: "9999-12-31",
        referenceDate: "9999-12-20",
      });
      expect(year9999.totalSemesterDays).toBe(31);
      expect(year9999.status).toBe("within_allowance_pace");
      expect(year9999.projectedExhaustionDate).toBeNull();
    });
  });

  describe("exact integer cross-product precision", () => {
    it("handles non-terminating rate 1/49 with exact zero tie on semester final day", () => {
      // 2026-01-01..2026-02-18 inclusive = 49 elapsed days; 2026-02-19..2026-04-08 = 49 remaining days.
      // allowance = 1, taken = 1, rate = 1/49 -> exact exhaustion on 2026-04-08 with 0 remaining.
      const result = predictAllowancePace({
        maxAbsences: 2,
        absencesTaken: 1,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-04-08",
        referenceDate: "2026-02-18",
      });

      expect(result.elapsedDays).toBe(49);
      expect(result.remainingDays).toBe(49);
      expect(result.projectedRemainingAtEnd).toBe(0);
      expect(result.status).toBe("projected_near_limit");
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(true);
      expect(result.projectedExhaustionDate).toBe("2026-04-08");
    });

    it("handles non-terminating rate 3/7 for both exact zero and exact 1.0 boundaries", () => {
      // 2026-01-01..2026-01-07 = 7 elapsed days; 2026-01-08..2026-01-14 = 7 remaining days.
      const exactZeroTie = predictAllowancePace({
        maxAbsences: 6,
        absencesTaken: 3,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-01-14",
        referenceDate: "2026-01-07",
      });

      expect(exactZeroTie.elapsedDays).toBe(7);
      expect(exactZeroTie.remainingDays).toBe(7);
      expect(exactZeroTie.projectedRemainingAtEnd).toBe(0);
      expect(exactZeroTie.status).toBe("projected_near_limit");
      expect(exactZeroTie.exhaustsOnOrBeforeSemesterEnd).toBe(true);
      expect(exactZeroTie.projectedExhaustionDate).toBe("2026-01-14");

      // With maxAbsences = 7 (allowance = 4): numerator = 4*7 - 3*7 = 7 === elapsed -> exact 1.0 remaining.
      const exactOneRemaining = predictAllowancePace({
        maxAbsences: 7,
        absencesTaken: 3,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-01-14",
        referenceDate: "2026-01-07",
      });

      expect(exactOneRemaining.projectedRemainingAtEnd).toBe(1);
      expect(exactOneRemaining.status).toBe("within_allowance_pace");
      expect(exactOneRemaining.exhaustsOnOrBeforeSemesterEnd).toBe(false);
      expect(exactOneRemaining.projectedExhaustionDate).toBeNull();
    });

    it("distinguishes mathematically small negative vs positive remaining allowance near zero", () => {
      // 1/49 rate: elapsed = 49, allowance = 1.
      // remaining = 50 (end = 2026-04-09): numerator = 49 - 50 = -1 (-1/49 < 0) -> projected_to_exceed.
      const smallNegative = predictAllowancePace({
        maxAbsences: 2,
        absencesTaken: 1,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-04-09",
        referenceDate: "2026-02-18",
      });

      expect(smallNegative.projectedRemainingAtEnd).toBeCloseTo(-1 / 49, 10);
      expect(smallNegative.projectedRemainingAtEnd).toBeLessThan(0);
      expect(smallNegative.status).toBe("projected_to_exceed");
      expect(smallNegative.projectedExhaustionDate).toBe("2026-04-08");

      // remaining = 48 (end = 2026-04-07): numerator = 49 - 48 = +1 (+1/49 in (0, 1)) -> projected_near_limit.
      const smallPositive = predictAllowancePace({
        maxAbsences: 2,
        absencesTaken: 1,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-04-07",
        referenceDate: "2026-02-18",
      });

      expect(smallPositive.projectedRemainingAtEnd).toBeCloseTo(1 / 49, 10);
      expect(smallPositive.projectedRemainingAtEnd).toBeGreaterThan(0);
      expect(smallPositive.status).toBe("projected_near_limit");
      expect(smallPositive.exhaustsOnOrBeforeSemesterEnd).toBe(false);
      expect(smallPositive.projectedExhaustionDate).toBeNull();
    });

    it("rounds fractional exhaustion onto semester end date when ceil matches remaining days", () => {
      // elapsed = 7, taken = 3, remaining = 5 (end = 2026-01-12), allowance = 2.
      // daysUntilExhaustion = 14 / 3 = 4.666..., ceil = 5 -> ref + 5 = 2026-01-12 (semester end).
      const result = predictAllowancePace({
        maxAbsences: 5,
        absencesTaken: 3,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-01-12",
        referenceDate: "2026-01-07",
      });

      expect(result.status).toBe("projected_to_exceed");
      expect(result.projectedExhaustionDate).toBe("2026-01-12");
      expect(result.exhaustsOnOrBeforeSemesterEnd).toBe(true);
    });

    it("handles large safe-integer allowances without cross-product overflow or BigInt exposure", () => {
      // maxAbsences = 2e12, taken = 1e12, elapsed = 49, remaining = 49 -> exact zero tie
      const result = predictAllowancePace({
        maxAbsences: 2_000_000_000_000,
        absencesTaken: 1_000_000_000_000,
        semesterStartDate: "2026-01-01",
        semesterEndDate: "2026-04-08",
        referenceDate: "2026-02-18",
      });

      expect(result.status).toBe("projected_near_limit");
      expect(result.projectedRemainingAtEnd).toBe(0);
      expect(result.projectedExhaustionDate).toBe("2026-04-08");
      expect(() => JSON.stringify(result)).not.toThrow();
    });
  });

  describe("course and semester batch helpers", () => {
    it("predictCourseAllowancePace counts only matching course absences", () => {
      const course = makeCourse({ id: "c-1", max_absences: 5 });
      const semester = makeSemester({
        start_date: "2026-08-01",
        end_date: "2026-08-30",
      });
      const absences = [
        makeAbsence("a1", "c-1", "2026-08-03"),
        makeAbsence("a2", "c-1", "2026-08-06"),
        makeAbsence("a3", "other-course", "2026-08-07"),
      ];

      const prediction = predictCourseAllowancePace(
        course,
        absences,
        semester,
        "2026-08-10"
      );

      expect(prediction.absencesTaken).toBe(2);
      expect(prediction.remainingAllowance).toBe(3);
      expect(prediction.status).toBe("projected_to_exceed");
    });

    it("predictSemesterCoursesPace maps multiple courses across semesters", () => {
      const sem1 = makeSemester({
        id: "s1",
        start_date: "2026-08-01",
        end_date: "2026-11-30",
      });
      const sem2 = makeSemester({
        id: "s2",
        name: "Undated",
        start_date: null,
        end_date: null,
        is_active: false,
      });
      const courses = [
        makeCourse({ id: "c1", semester_id: "s1", max_absences: 6 }),
        makeCourse({ id: "c2", semester_id: "s2", max_absences: 4 }),
      ];
      const absences = [makeAbsence("a1", "c1", "2026-08-10")];

      const results = predictSemesterCoursesPace(
        [sem1, sem2],
        courses,
        absences,
        "2026-09-01"
      );

      expect(results).toHaveLength(2);
      expect(results[0]?.status).toBe("within_allowance_pace");
      expect(results[1]?.status).toBe("missing_semester_dates");
    });
  });
});
