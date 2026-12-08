import { describe, expect, it } from "vitest";
import {
  calculateAbsenceReasonBreakdown,
  calculateMonthlyAbsenceTrends,
  calculateWeekdayAbsenceDistribution,
  calculateWeeklyAbsenceTrends,
  filterAbsencesByDateRange,
} from "../absence-trends";
import type { AnalyticsAbsenceInput, AnalyticsReasonInput } from "../types";

function makeAbsence(
  overrides: Partial<AnalyticsAbsenceInput> = {}
): AnalyticsAbsenceInput {
  return {
    id: "abs-1",
    course_id: "course-1",
    reason_id: null,
    date: "2026-01-12",
    ...overrides,
  };
}

function makeReason(
  overrides: Partial<AnalyticsReasonInput> = {}
): AnalyticsReasonInput {
  return {
    id: "reason-1",
    name: "Medical",
    ...overrides,
  };
}

describe("absence-trends", () => {
  describe("filterAbsencesByDateRange", () => {
    it("filters inclusively by start and end dates and preserves original records", () => {
      const a1 = makeAbsence({ id: "a1", date: "2026-01-09" });
      const a2 = makeAbsence({ id: "a2", date: "2026-01-10" });
      const a3 = makeAbsence({ id: "a3", date: "2026-01-15" });
      const a4 = makeAbsence({ id: "a4", date: "2026-01-20" });
      const a5 = makeAbsence({ id: "a5", date: "2026-01-21" });

      const result = filterAbsencesByDateRange([a1, a2, a3, a4, a5], {
        startDate: "2026-01-10",
        endDate: "2026-01-20",
      });

      expect(result.matched).toEqual([a2, a3, a4]);
      expect(result.matched[0]).toBe(a2);
      expect(result.excludedOutOfRangeCount).toBe(2);
      expect(result.invalidAbsences).toEqual([]);
      expect(result.totalInputCount).toBe(5);
      expect(result.appliedRange).toEqual({
        startDate: "2026-01-10",
        endDate: "2026-01-20",
        isValid: true,
      });
      expect(result.warnings).toEqual([]);
    });

    it("supports start-only and end-only filters", () => {
      const records = [
        makeAbsence({ id: "a1", date: "2026-01-05" }),
        makeAbsence({ id: "a2", date: "2026-01-10" }),
        makeAbsence({ id: "a3", date: "2026-01-15" }),
      ];

      const startOnly = filterAbsencesByDateRange(records, {
        startDate: "2026-01-10",
      });
      expect(startOnly.matched.map((r) => r.id)).toEqual(["a2", "a3"]);
      expect(startOnly.excludedOutOfRangeCount).toBe(1);
      expect(startOnly.appliedRange).toEqual({
        startDate: "2026-01-10",
        endDate: null,
        isValid: true,
      });

      const endOnly = filterAbsencesByDateRange(records, {
        endDate: "2026-01-10",
      });
      expect(endOnly.matched.map((r) => r.id)).toEqual(["a1", "a2"]);
      expect(endOnly.excludedOutOfRangeCount).toBe(1);
      expect(endOnly.appliedRange).toEqual({
        startDate: null,
        endDate: "2026-01-10",
        isValid: true,
      });
    });

    it("separates invalid-date absence records without silently discarding them", () => {
      const valid = makeAbsence({ id: "a-ok", date: "2024-02-29" });
      const badLeap = makeAbsence({ id: "a-bad-leap", date: "2025-02-29" });
      const badFormat = makeAbsence({ id: "a-bad-fmt", date: "2026/01/10" });

      const result = filterAbsencesByDateRange([valid, badLeap, badFormat]);

      expect(result.matched).toEqual([valid]);
      expect(result.invalidAbsences).toEqual([badLeap, badFormat]);
      expect(result.excludedOutOfRangeCount).toBe(0);
      expect(result.warnings.map((w) => [w.code, w.entityId])).toEqual([
        ["INVALID_ABSENCE_DATE", "a-bad-leap"],
        ["INVALID_ABSENCE_DATE", "a-bad-fmt"],
      ]);
    });

    it("rejects invalid range dates and reversed ranges while still auditing invalid absence dates", () => {
      const valid = makeAbsence({ id: "a1", date: "2026-01-10" });
      const badRecord = makeAbsence({ id: "a2", date: "invalid-date" });

      const badRange = filterAbsencesByDateRange([valid, badRecord], {
        startDate: "2025-02-29",
        endDate: "2026-01-31",
      });
      expect(badRange.matched).toEqual([]);
      expect(badRange.invalidAbsences).toEqual([badRecord]);
      expect(badRange.appliedRange.isValid).toBe(false);
      expect(badRange.warnings.map((w) => w.code)).toEqual([
        "INVALID_DATE_RANGE",
        "INVALID_ABSENCE_DATE",
      ]);

      const reversed = filterAbsencesByDateRange([valid], {
        startDate: "2026-02-01",
        endDate: "2026-01-01",
      });
      expect(reversed.matched).toEqual([]);
      expect(reversed.appliedRange).toEqual({
        startDate: "2026-02-01",
        endDate: "2026-01-01",
        isValid: false,
      });
      expect(reversed.warnings.map((w) => w.code)).toEqual([
        "INVALID_DATE_RANGE",
      ]);
    });
  });

  describe("calculateWeeklyAbsenceTrends", () => {
    it("aggregates chronologically across ISO week-year transitions", () => {
      const absences = [
        makeAbsence({ id: "a1", date: "2025-01-05" }), // Sun of 2025-W01
        makeAbsence({ id: "a2", date: "2024-12-30" }), // Mon of 2025-W01
        makeAbsence({ id: "a3", date: "2024-12-29" }), // Sun of 2024-W52
        makeAbsence({ id: "a4", date: "2025-01-01" }), // Wed of 2025-W01
      ];

      const result = calculateWeeklyAbsenceTrends(absences);

      expect(result.totalMatchedAbsences).toBe(4);
      expect(result.buckets).toEqual([
        {
          weekKey: "2024-W52",
          isoYear: 2024,
          isoWeek: 52,
          weekStart: "2024-12-23",
          weekEnd: "2024-12-29",
          isPartialBoundary: false,
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
        {
          weekKey: "2025-W01",
          isoYear: 2025,
          isoWeek: 1,
          weekStart: "2024-12-30",
          weekEnd: "2025-01-05",
          isPartialBoundary: false,
          absenceCount: 3,
          hasRecordedAbsences: true,
        },
      ]);
    });

    it("zero-fills weeks only when valid start and end dates are provided and marks zero-filled buckets as hasRecordedAbsences: false", () => {
      const absences = [
        makeAbsence({ id: "a1", date: "2026-01-06" }), // 2026-W02
        makeAbsence({ id: "a2", date: "2026-01-21" }), // 2026-W04
      ];

      const filled = calculateWeeklyAbsenceTrends(absences, {
        range: { startDate: "2026-01-05", endDate: "2026-01-25" },
        fillEmptyBuckets: true,
      });

      expect(filled.buckets).toEqual([
        {
          weekKey: "2026-W02",
          isoYear: 2026,
          isoWeek: 2,
          weekStart: "2026-01-05",
          weekEnd: "2026-01-11",
          isPartialBoundary: false,
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
        {
          weekKey: "2026-W03",
          isoYear: 2026,
          isoWeek: 3,
          weekStart: "2026-01-12",
          weekEnd: "2026-01-18",
          isPartialBoundary: false,
          absenceCount: 0,
          hasRecordedAbsences: false,
        },
        {
          weekKey: "2026-W04",
          isoYear: 2026,
          isoWeek: 4,
          weekStart: "2026-01-19",
          weekEnd: "2026-01-25",
          isPartialBoundary: false,
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
      ]);

      // Start-only range cannot zero-fill; keeps sparse buckets cleanly
      const startOnlyNoFill = calculateWeeklyAbsenceTrends(absences, {
        range: { startDate: "2026-01-05" },
        fillEmptyBuckets: true,
      });
      expect(startOnlyNoFill.buckets.map((b) => b.weekKey)).toEqual([
        "2026-W02",
        "2026-W04",
      ]);
    });

    it("preserves partial boundary week information and emits PARTIAL_BOUNDARY_WEEK", () => {
      const absences = [makeAbsence({ id: "a1", date: "9999-12-31" })];

      const sparse = calculateWeeklyAbsenceTrends(absences);
      expect(sparse.buckets).toEqual([
        {
          weekKey: "9999-W52",
          isoYear: 9999,
          isoWeek: 52,
          weekStart: "9999-12-27",
          weekEnd: null,
          isPartialBoundary: true,
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
      ]);
      expect(sparse.warnings.map((w) => [w.code, w.entityId])).toEqual([
        ["PARTIAL_BOUNDARY_WEEK", "9999-W52"],
      ]);

      const zeroFilledBoundary = calculateWeeklyAbsenceTrends([], {
        range: { startDate: "9999-12-20", endDate: "9999-12-31" },
        fillEmptyBuckets: true,
      });
      expect(zeroFilledBoundary.buckets).toEqual([
        {
          weekKey: "9999-W51",
          isoYear: 9999,
          isoWeek: 51,
          weekStart: "9999-12-20",
          weekEnd: "9999-12-26",
          isPartialBoundary: false,
          absenceCount: 0,
          hasRecordedAbsences: false,
        },
        {
          weekKey: "9999-W52",
          isoYear: 9999,
          isoWeek: 52,
          weekStart: "9999-12-27",
          weekEnd: null,
          isPartialBoundary: true,
          absenceCount: 0,
          hasRecordedAbsences: false,
        },
      ]);
      expect(zeroFilledBoundary.warnings.map((w) => w.code)).toEqual([
        "PARTIAL_BOUNDARY_WEEK",
      ]);
    });

    it("handles empty datasets cleanly", () => {
      const result = calculateWeeklyAbsenceTrends([]);
      expect(result).toEqual({
        buckets: [],
        totalMatchedAbsences: 0,
        invalidAbsences: [],
        appliedRange: { startDate: null, endDate: null, isValid: true },
        warnings: [],
      });
    });
  });

  describe("calculateMonthlyAbsenceTrends", () => {
    it("aggregates monthly counts across leap years and year transitions", () => {
      const absences = [
        makeAbsence({ id: "a1", date: "2024-12-31" }),
        makeAbsence({ id: "a2", date: "2024-02-29" }),
        makeAbsence({ id: "a3", date: "2025-01-01" }),
        makeAbsence({ id: "a4", date: "2024-12-15" }),
        makeAbsence({ id: "a5", date: "2025-02-29" }), // invalid leap date
      ];

      const result = calculateMonthlyAbsenceTrends(absences);

      expect(result.totalMatchedAbsences).toBe(4);
      expect(result.invalidAbsences.map((a) => a.id)).toEqual(["a5"]);
      expect(result.buckets).toEqual([
        {
          monthKey: "2024-02",
          year: 2024,
          month: 2,
          label: "Feb 2024",
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
        {
          monthKey: "2024-12",
          year: 2024,
          month: 12,
          label: "Dec 2024",
          absenceCount: 2,
          hasRecordedAbsences: true,
        },
        {
          monthKey: "2025-01",
          year: 2025,
          month: 1,
          label: "Jan 2025",
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
      ]);
    });

    it("zero-fills months within valid [startDate, endDate] ranges", () => {
      const absences = [
        makeAbsence({ id: "a1", date: "2024-11-25" }),
        makeAbsence({ id: "a2", date: "2025-02-02" }),
      ];

      const result = calculateMonthlyAbsenceTrends(absences, {
        range: { startDate: "2024-11-20", endDate: "2025-02-10" },
        fillEmptyBuckets: true,
      });

      expect(result.buckets).toEqual([
        {
          monthKey: "2024-11",
          year: 2024,
          month: 11,
          label: "Nov 2024",
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
        {
          monthKey: "2024-12",
          year: 2024,
          month: 12,
          label: "Dec 2024",
          absenceCount: 0,
          hasRecordedAbsences: false,
        },
        {
          monthKey: "2025-01",
          year: 2025,
          month: 1,
          label: "Jan 2025",
          absenceCount: 0,
          hasRecordedAbsences: false,
        },
        {
          monthKey: "2025-02",
          year: 2025,
          month: 2,
          label: "Feb 2025",
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
      ]);
    });
  });

  describe("calculateWeekdayAbsenceDistribution", () => {
    it("returns ordered ISO weekdays Monday (1) through Sunday (7) including zero-count days and invalid diagnostics", () => {
      const absences = [
        makeAbsence({ id: "mon", date: "2026-12-07" }), // Monday (1)
        makeAbsence({ id: "tue", date: "2026-12-08" }), // Tuesday (2)
        makeAbsence({ id: "sun-1", date: "2026-12-06" }), // Sunday (7)
        makeAbsence({ id: "sun-2", date: "2026-12-13" }), // Sunday (7)
        makeAbsence({ id: "bad", date: "2026-02-30" }), // Invalid
      ];

      const result = calculateWeekdayAbsenceDistribution(absences);

      expect(result.totalMatchedAbsences).toBe(4);
      expect(result.invalidAbsences.map((a) => a.id)).toEqual(["bad"]);
      expect(result.warnings.map((w) => w.code)).toEqual([
        "INVALID_ABSENCE_DATE",
      ]);

      expect(result.buckets).toEqual([
        {
          dayOfWeek: 1,
          label: "Monday",
          shortLabel: "Mon",
          absenceCount: 1,
          sharePercentage: 25,
        },
        {
          dayOfWeek: 2,
          label: "Tuesday",
          shortLabel: "Tue",
          absenceCount: 1,
          sharePercentage: 25,
        },
        {
          dayOfWeek: 3,
          label: "Wednesday",
          shortLabel: "Wed",
          absenceCount: 0,
          sharePercentage: 0,
        },
        {
          dayOfWeek: 4,
          label: "Thursday",
          shortLabel: "Thu",
          absenceCount: 0,
          sharePercentage: 0,
        },
        {
          dayOfWeek: 5,
          label: "Friday",
          shortLabel: "Fri",
          absenceCount: 0,
          sharePercentage: 0,
        },
        {
          dayOfWeek: 6,
          label: "Saturday",
          shortLabel: "Sat",
          absenceCount: 0,
          sharePercentage: 0,
        },
        {
          dayOfWeek: 7,
          label: "Sunday",
          shortLabel: "Sun",
          absenceCount: 2,
          sharePercentage: 50,
        },
      ]);
    });

    it("returns 0 sharePercentage across all 7 days for empty input", () => {
      const empty = calculateWeekdayAbsenceDistribution([]);
      expect(empty.buckets).toHaveLength(7);
      expect(empty.buckets.every((b) => b.absenceCount === 0)).toBe(true);
      expect(empty.buckets.every((b) => b.sharePercentage === 0)).toBe(true);
    });
  });

  describe("calculateAbsenceReasonBreakdown", () => {
    it("groups known, null (Unspecified), and unknown reasons deterministically with warnings", () => {
      const reasons: AnalyticsReasonInput[] = [
        makeReason({ id: "r-med", name: "Medical" }),
        makeReason({ id: "r-fam", name: "Family" }),
        makeReason({ id: "r-unused", name: "Travel" }),
      ];

      const absences: AnalyticsAbsenceInput[] = [
        makeAbsence({ id: "a1", reason_id: "r-med", date: "2026-01-10" }),
        makeAbsence({ id: "a2", reason_id: "r-med", date: "2026-01-11" }),
        makeAbsence({ id: "a3", reason_id: null, date: "2026-01-12" }),
        makeAbsence({ id: "a4", reason_id: null, date: "2026-01-13" }),
        makeAbsence({ id: "a5", reason_id: "r-fam", date: "2026-01-14" }),
        makeAbsence({ id: "a6", reason_id: "missing-r", date: "2026-01-15" }),
        makeAbsence({ id: "a7", reason_id: "r-med", date: "2025-02-29" }), // invalid date
      ];

      const result = calculateAbsenceReasonBreakdown(absences, reasons);

      expect(result.totalMatchedAbsences).toBe(6);
      expect(result.unspecifiedCount).toBe(2);
      expect(result.unknownReferenceCount).toBe(1);
      expect(result.invalidAbsences.map((a) => a.id)).toEqual(["a7"]);
      expect(result.warnings.map((w) => [w.code, w.entityId])).toEqual([
        ["INVALID_ABSENCE_DATE", "a7"],
        ["UNKNOWN_REASON_REFERENCE", "a6"],
      ]);

      // Tied count (2): known "Medical" before "Unspecified"; then count (1): known "Family" before "Unknown reason"
      expect(result.items).toEqual([
        {
          reasonId: "r-med",
          reasonName: "Medical",
          isUnspecified: false,
          isUnknownReference: false,
          absenceCount: 2,
          sharePercentage: (2 / 6) * 100,
        },
        {
          reasonId: null,
          reasonName: "Unspecified",
          isUnspecified: true,
          isUnknownReference: false,
          absenceCount: 2,
          sharePercentage: (2 / 6) * 100,
        },
        {
          reasonId: "r-fam",
          reasonName: "Family",
          isUnspecified: false,
          isUnknownReference: false,
          absenceCount: 1,
          sharePercentage: (1 / 6) * 100,
        },
        {
          reasonId: "missing-r",
          reasonName: "Unknown reason",
          isUnspecified: false,
          isUnknownReference: true,
          absenceCount: 1,
          sharePercentage: (1 / 6) * 100,
        },
      ]);
    });

    it("handles duplicate reason catalog entries without double-counting and handles multiple absences on the same date", () => {
      const duplicateReasons = [
        makeReason({ id: "r1", name: "Medical" }),
        makeReason({ id: "r1", name: "Medical Duplicate" }),
      ];
      const absences = [
        makeAbsence({ id: "a1", course_id: "c1", reason_id: "r1", date: "2026-01-10" }),
        makeAbsence({ id: "a2", course_id: "c2", reason_id: "r1", date: "2026-01-10" }),
      ];

      const breakdown = calculateAbsenceReasonBreakdown(
        absences,
        duplicateReasons
      );
      expect(breakdown.totalMatchedAbsences).toBe(2);
      expect(breakdown.items).toEqual([
        {
          reasonId: "r1",
          reasonName: "Medical",
          isUnspecified: false,
          isUnknownReference: false,
          absenceCount: 2,
          sharePercentage: 100,
        },
      ]);

      const weekly = calculateWeeklyAbsenceTrends(absences);
      expect(weekly.totalMatchedAbsences).toBe(2);
      expect(weekly.buckets[0].absenceCount).toBe(2);
    });

    it("handles empty datasets cleanly", () => {
      const result = calculateAbsenceReasonBreakdown([], []);
      expect(result).toEqual({
        items: [],
        totalMatchedAbsences: 0,
        unspecifiedCount: 0,
        unknownReferenceCount: 0,
        invalidAbsences: [],
        appliedRange: { startDate: null, endDate: null, isValid: true },
        warnings: [],
      });
    });
  });
});
