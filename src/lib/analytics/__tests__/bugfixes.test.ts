import { describe, expect, it } from "vitest";
import {
  getWeekdayNameForJsDay,
  selectEntriesForJsWeekday,
} from "@/app/dashboard/todays-classes-utils";
import type { TimetableEntry } from "@/app/semester/timetable-types";
import {
  evaluateDashboardCourseHealth,
  getCourseAllowanceBadgeState,
} from "../course-ui-status";
import { normalizeJsWeekdayToIso } from "../date-utils";

function makeEntry(
  overrides: Partial<TimetableEntry> = {}
): TimetableEntry {
  return {
    id: "entry-1",
    user_id: "user-1",
    semester_id: "sem-1",
    course_id: "course-1",
    day_of_week: 1,
    start_time: "09:00:00",
    end_time: "10:00:00",
    venue: "Room 101",
    notes: null,
    created_at: "2026-08-01T00:00:00Z",
    ...overrides,
  };
}

describe("targeted bug fixes (BH-02 & BH-03)", () => {
  describe("BH-02: Sunday timetable ISO weekday normalization", () => {
    it("normalizes Sunday (0) to ISO 7, Monday (1) to 1, and Saturday (6) to 6", () => {
      expect(normalizeJsWeekdayToIso(0)).toBe(7);
      expect(normalizeJsWeekdayToIso(1)).toBe(1);
      expect(normalizeJsWeekdayToIso(6)).toBe(6);

      expect(getWeekdayNameForJsDay(0)).toBe("Sunday");
      expect(getWeekdayNameForJsDay(1)).toBe("Monday");
      expect(getWeekdayNameForJsDay(6)).toBe("Saturday");
    });

    it("selects Sunday (day_of_week = 7) entries chronologically when JS weekday is 0", () => {
      const entries: TimetableEntry[] = [
        makeEntry({ id: "mon", day_of_week: 1, start_time: "08:00:00" }),
        makeEntry({ id: "sun-late", day_of_week: 7, start_time: "14:00:00" }),
        makeEntry({ id: "sat", day_of_week: 6, start_time: "11:00:00" }),
        makeEntry({ id: "sun-early", day_of_week: 7, start_time: "09:30:00" }),
      ];

      expect(
        selectEntriesForJsWeekday(entries, 0).map((entry) => entry.id)
      ).toEqual(["sun-early", "sun-late"]);
      expect(
        selectEntriesForJsWeekday(entries, 1).map((entry) => entry.id)
      ).toEqual(["mon"]);
      expect(
        selectEntriesForJsWeekday(entries, 6).map((entry) => entry.id)
      ).toEqual(["sat"]);
    });
  });

  describe("BH-03: Zero-allowance UI status and Dashboard health", () => {
    it("maps all allowance combinations accurately without labeling (0,0) as Limit Reached", () => {
      const zeroSafe = getCourseAllowanceBadgeState(0, 0);
      expect(zeroSafe.classification.tier).toBe("no_allowance");
      expect(zeroSafe.badgeVariant).toBe("neutral");
      expect(zeroSafe.label).toBe("No absences allowed");
      expect(zeroSafe.requiresAttention).toBe(false);
      expect(zeroSafe.blocksNewAbsence).toBe(true);

      const zeroExceeded = getCourseAllowanceBadgeState(0, 1);
      expect(zeroExceeded.classification.tier).toBe("exceeded");
      expect(zeroExceeded.badgeVariant).toBe("danger");
      expect(zeroExceeded.label).toBe("Allowance exceeded");
      expect(zeroExceeded.requiresAttention).toBe(true);
      expect(zeroExceeded.blocksNewAbsence).toBe(true);

      const positiveSafe = getCourseAllowanceBadgeState(5, 0);
      expect(positiveSafe.classification.tier).toBe("safe");
      expect(positiveSafe.badgeVariant).toBe("safe");
      expect(positiveSafe.label).toBe("Safe");
      expect(positiveSafe.requiresAttention).toBe(false);
      expect(positiveSafe.blocksNewAbsence).toBe(false);

      const positiveLimitReached = getCourseAllowanceBadgeState(5, 5);
      expect(positiveLimitReached.classification.tier).toBe("limit_reached");
      expect(positiveLimitReached.badgeVariant).toBe("danger");
      expect(positiveLimitReached.label).toBe("Limit Reached");
      expect(positiveLimitReached.requiresAttention).toBe(true);
      expect(positiveLimitReached.blocksNewAbsence).toBe(true);

      const positiveExceeded = getCourseAllowanceBadgeState(5, 6);
      expect(positiveExceeded.classification.tier).toBe("exceeded");
      expect(positiveExceeded.badgeVariant).toBe("danger");
      expect(positiveExceeded.label).toBe("Allowance exceeded");
      expect(positiveExceeded.requiresAttention).toBe(true);
      expect(positiveExceeded.blocksNewAbsence).toBe(true);
    });

    it("does not escalate Dashboard overall health to Attention Needed solely due to (0, 0)", () => {
      const counts = new Map<string, number>([
        ["zero-course", 0],
        ["safe-course", 0],
      ]);

      const onlyZeroAndSafe = evaluateDashboardCourseHealth(
        [
          { id: "zero-course", max_absences: 0 },
          { id: "safe-course", max_absences: 5 },
        ],
        (course) => counts.get(course.id) ?? 0,
        true
      );

      expect(onlyZeroAndSafe.overallHealth.title).toBe("Good");
      expect(onlyZeroAndSafe.attentionCourses).toHaveLength(0);
      expect(onlyZeroAndSafe.noAllowanceCourses).toHaveLength(1);

      const onlyZeroCourses = evaluateDashboardCourseHealth(
        [{ id: "zero-course", max_absences: 0 }],
        () => 0,
        true
      );
      expect(onlyZeroCourses.overallHealth.title).toBe("Good");
      expect(onlyZeroCourses.attentionCourses).toHaveLength(0);
      expect(onlyZeroCourses.noAllowanceCourses).toHaveLength(1);

      // Historical/imported absence on a zero-allowance course DOES escalate to Attention Needed
      const zeroCourseWithAbsence = evaluateDashboardCourseHealth(
        [{ id: "zero-course", max_absences: 0 }],
        () => 1,
        true
      );
      expect(zeroCourseWithAbsence.overallHealth.title).toBe(
        "Attention Needed"
      );
      expect(zeroCourseWithAbsence.attentionCourses).toHaveLength(1);
    });
  });
});
