import { describe, expect, it } from "vitest";
import { getCalendarDayDifference } from "../pace-predictor";
import {
  findSelectedSemester,
  getTodayLocalIsoDate,
  getTodayUtcIsoDate,
  hasValidSemesterDateRange,
  reconcileDatePresetOnSemesterChange,
  reconcileFiltersOnRefresh,
  resolveDateRangeForPreset,
  resolveDefaultSemesterSelection,
  sortSemestersForSelector,
} from "../filters";
import type { AnalyticsSemesterInput } from "../types";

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

describe("analytics filters", () => {
  describe("semester selection defaults and sorting", () => {
    it("defaults to 'all' when multiple semesters exist or none exist, and single semester when 1 exists", () => {
      expect(resolveDefaultSemesterSelection([])).toBe("all");

      const singleActive = [makeSemester({ id: "sem-a", is_active: true })];
      expect(resolveDefaultSemesterSelection(singleActive)).toBe("sem-a");

      const singleInactive = [
        makeSemester({ id: "sem-old", is_active: false }),
      ];
      expect(resolveDefaultSemesterSelection(singleInactive)).toBe("sem-old");

      const multiple = [
        makeSemester({ id: "sem-old", is_active: false }),
        makeSemester({ id: "sem-active", is_active: true }),
      ];
      expect(resolveDefaultSemesterSelection(multiple)).toBe("all");
    });

    it("sorts active semester first, then descending start_date, with undated semesters last", () => {
      const sorted = sortSemestersForSelector([
        makeSemester({
          id: "s-undated",
          name: "Legacy",
          start_date: null,
          end_date: null,
          is_active: false,
        }),
        makeSemester({
          id: "s-2025",
          name: "Fall 2025",
          start_date: "2025-08-15",
          end_date: "2025-12-10",
          is_active: false,
        }),
        makeSemester({
          id: "s-2026-spring",
          name: "Spring 2026",
          start_date: "2026-01-10",
          end_date: "2026-05-15",
          is_active: false,
        }),
        makeSemester({
          id: "s-active",
          name: "Fall 2026",
          start_date: "2026-08-01",
          end_date: "2026-12-15",
          is_active: true,
        }),
      ]);

      expect(sorted.map((s) => s.id)).toEqual([
        "s-active",
        "s-2026-spring",
        "s-2025",
        "s-undated",
      ]);
      expect(findSelectedSemester(sorted, "all")).toBeNull();
      expect(findSelectedSemester(sorted, "s-2025")?.name).toBe("Fall 2025");
    });

    it("reconciles 'selected_semester' preset predictably when changing semesters", () => {
      const dated = makeSemester({
        id: "sem-dated",
        start_date: "2026-01-01",
        end_date: "2026-05-01",
      });
      const undated = makeSemester({
        id: "sem-undated",
        start_date: null,
        end_date: null,
      });

      expect(
        reconcileDatePresetOnSemesterChange("selected_semester", dated)
      ).toBe("selected_semester");
      expect(
        reconcileDatePresetOnSemesterChange("selected_semester", undated)
      ).toBe("all");
      expect(
        reconcileDatePresetOnSemesterChange("selected_semester", null)
      ).toBe("all");
      expect(reconcileDatePresetOnSemesterChange("last_30_days", null)).toBe(
        "last_30_days"
      );
    });
  });

  describe("UTC reference date helper", () => {
    it("formats explicit UTC dates and clamps outside 0001..9999", () => {
      const utcDate = new Date(Date.UTC(2026, 8, 15, 23, 59, 59));
      expect(getTodayUtcIsoDate(utcDate)).toBe("2026-09-15");

      const preYear1 = new Date(0);
      preYear1.setUTCFullYear(0, 5, 1);
      expect(getTodayUtcIsoDate(preYear1)).toBe("0001-01-01");

      const postYear9999 = new Date(0);
      postYear9999.setUTCFullYear(10000, 0, 1);
      expect(getTodayUtcIsoDate(postYear9999)).toBe("9999-12-31");
    });

    it("formats local calendar dates using local calendar getters and clamps bounds", () => {
      const localDate = new Date(2026, 8, 15, 23, 55, 0);
      expect(getTodayLocalIsoDate(localDate)).toBe("2026-09-15");

      const preYear1 = new Date(0);
      preYear1.setFullYear(0, 5, 1);
      expect(getTodayLocalIsoDate(preYear1)).toBe("0001-01-01");

      const postYear9999 = new Date(0);
      postYear9999.setFullYear(10000, 0, 1);
      expect(getTodayLocalIsoDate(postYear9999)).toBe("9999-12-31");
    });
  });

  describe("refresh filter reconciliation", () => {
    it("preserves existing selected semester, valid preset, and custom range on refresh", () => {
      const semesters = [
        makeSemester({ id: "sem-1", is_active: true }),
        makeSemester({ id: "sem-2", is_active: false }),
      ];

      const reconciled = reconcileFiltersOnRefresh(
        {
          semesterScope: "sem-2",
          preset: "custom",
          customRange: { startDate: "2026-09-01", endDate: "2026-09-30" },
        },
        semesters
      );

      expect(reconciled).toEqual({
        semesterScope: "sem-2",
        preset: "custom",
        customRange: { startDate: "2026-09-01", endDate: "2026-09-30" },
      });
    });

    it("falls back to default semester when previously selected semester is removed and reconciles selected_semester preset", () => {
      const remaining = [
        makeSemester({ id: "sem-1", is_active: true }),
        makeSemester({ id: "sem-3", is_active: false }),
      ];

      const removedScope = reconcileFiltersOnRefresh(
        {
          semesterScope: "sem-removed",
          preset: "selected_semester",
          customRange: { startDate: "", endDate: "" },
        },
        remaining
      );

      expect(removedScope).toEqual({
        semesterScope: "all",
        preset: "all",
        customRange: { startDate: "", endDate: "" },
      });
    });

    it("reconciles selected_semester if dates are cleared on refresh without altering invalid custom dates", () => {
      const undated = [
        makeSemester({
          id: "sem-1",
          start_date: null,
          end_date: null,
          is_active: true,
        }),
      ];

      expect(
        reconcileFiltersOnRefresh(
          {
            semesterScope: "sem-1",
            preset: "selected_semester",
            customRange: { startDate: "", endDate: "" },
          },
          undated
        )
      ).toEqual({
        semesterScope: "sem-1",
        preset: "all",
        customRange: { startDate: "", endDate: "" },
      });

      const invalidCustomPreserved = reconcileFiltersOnRefresh(
        {
          semesterScope: "sem-1",
          preset: "custom",
          customRange: { startDate: "2026-10-15", endDate: "2026-09-01" },
        },
        undated
      );
      expect(invalidCustomPreserved.customRange).toEqual({
        startDate: "2026-10-15",
        endDate: "2026-09-01",
      });
    });
  });

  describe("date presets and custom range validation", () => {
    it("resolves All Dates cleanly", () => {
      const result = resolveDateRangeForPreset({
        preset: "all",
        referenceDate: "2026-09-15",
      });

      expect(result.appliedRange).toEqual({
        startDate: null,
        endDate: null,
        isValid: true,
      });
      expect(result.validation.isValid).toBe(true);
    });

    it("calculates inclusive Last 30 Days accurately", () => {
      const result = resolveDateRangeForPreset({
        preset: "last_30_days",
        referenceDate: "2026-09-30",
      });

      expect(result.appliedRange).toEqual({
        startDate: "2026-09-01",
        endDate: "2026-09-30",
        isValid: true,
      });
      // Inclusive span = diff + 1 = 29 + 1 = 30 days
      expect(
        getCalendarDayDifference(
          result.appliedRange.startDate,
          result.appliedRange.endDate
        )! + 1
      ).toBe(30);
    });

    it("calculates inclusive Last 90 Days accurately across leap years", () => {
      // 2024 is a leap year (Feb has 29 days). 2024-03-31 minus 89 days = 2024-01-02 (30 + 29 + 31 = 90 days)
      const result = resolveDateRangeForPreset({
        preset: "last_90_days",
        referenceDate: "2024-03-31",
      });

      expect(result.appliedRange).toEqual({
        startDate: "2024-01-02",
        endDate: "2024-03-31",
        isValid: true,
      });
      expect(
        getCalendarDayDifference(
          result.appliedRange.startDate,
          result.appliedRange.endDate
        )! + 1
      ).toBe(90);
    });

    it("calculates This Month boundaries including leap-year February", () => {
      const leapFeb = resolveDateRangeForPreset({
        preset: "this_month",
        referenceDate: "2024-02-15",
      });
      expect(leapFeb.appliedRange).toEqual({
        startDate: "2024-02-01",
        endDate: "2024-02-29",
        isValid: true,
      });

      const nonLeapFeb = resolveDateRangeForPreset({
        preset: "this_month",
        referenceDate: "2025-02-15",
      });
      expect(nonLeapFeb.appliedRange).toEqual({
        startDate: "2025-02-01",
        endDate: "2025-02-28",
        isValid: true,
      });
    });

    it("handles Selected Semester with complete dates vs missing or invalid dates", () => {
      const complete = makeSemester({
        start_date: "2026-08-01",
        end_date: "2026-12-15",
      });
      expect(hasValidSemesterDateRange(complete)).toBe(true);

      const resolvedComplete = resolveDateRangeForPreset({
        preset: "selected_semester",
        referenceDate: "2026-09-15",
        selectedSemester: complete,
      });
      expect(resolvedComplete.appliedRange).toEqual({
        startDate: "2026-08-01",
        endDate: "2026-12-15",
        isValid: true,
      });

      const missingEnd = makeSemester({
        start_date: "2026-08-01",
        end_date: null,
      });
      expect(hasValidSemesterDateRange(missingEnd)).toBe(false);

      const resolvedMissing = resolveDateRangeForPreset({
        preset: "selected_semester",
        referenceDate: "2026-09-15",
        selectedSemester: missingEnd,
      });
      expect(resolvedMissing.appliedRange.isValid).toBe(false);
      expect(resolvedMissing.selectedSemesterMissingDates).toBe(true);
      expect(resolvedMissing.validation.warnings[0]?.code).toBe(
        "MISSING_SEMESTER_DATES"
      );

      const resolvedNone = resolveDateRangeForPreset({
        preset: "selected_semester",
        referenceDate: "2026-09-15",
        selectedSemester: null,
      });
      expect(resolvedNone.validation.isValid).toBe(false);
    });

    it("supports custom start-only, end-only, and closed inclusive ranges", () => {
      const startOnly = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "2026-08-10", endDate: "" },
      });
      expect(startOnly.appliedRange).toEqual({
        startDate: "2026-08-10",
        endDate: null,
        isValid: true,
      });

      const endOnly = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "", endDate: "2026-11-30" },
      });
      expect(endOnly.appliedRange).toEqual({
        startDate: null,
        endDate: "2026-11-30",
        isValid: true,
      });

      const closed = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "2026-09-01", endDate: "2026-09-01" },
      });
      expect(closed.appliedRange).toEqual({
        startDate: "2026-09-01",
        endDate: "2026-09-01",
        isValid: true,
      });
    });

    it("never swaps reversed custom dates and rejects invalid date strings", () => {
      const reversed = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "2026-10-01", endDate: "2026-09-01" },
      });
      expect(reversed.appliedRange).toEqual({
        startDate: "2026-10-01",
        endDate: "2026-09-01",
        isValid: false,
      });
      expect(reversed.validation.errorMessage).toContain("cannot be after");
      expect(reversed.validation.warnings[0]?.code).toBe("INVALID_DATE_RANGE");

      const invalidLeap = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "2025-02-29", endDate: "2025-03-01" },
      });
      expect(invalidLeap.validation.isValid).toBe(false);
      expect(invalidLeap.validation.warnings[0]?.code).toBe(
        "INVALID_DATE_RANGE"
      );

      const paddedYearZero = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "0000-01-01", endDate: "" },
      });
      expect(paddedYearZero.validation.isValid).toBe(false);
    });

    it("handles year 0001 and year 9999 boundaries safely for presets and custom inputs", () => {
      const yearOneLookback = resolveDateRangeForPreset({
        preset: "last_30_days",
        referenceDate: "0001-01-10",
      });
      expect(yearOneLookback.clampedToMinDateBoundary).toBe(true);
      expect(yearOneLookback.appliedRange).toEqual({
        startDate: "0001-01-01",
        endDate: "0001-01-10",
        isValid: true,
      });

      const year9999Month = resolveDateRangeForPreset({
        preset: "this_month",
        referenceDate: "9999-12-15",
      });
      expect(year9999Month.appliedRange).toEqual({
        startDate: "9999-12-01",
        endDate: "9999-12-31",
        isValid: true,
      });

      const customExtremes = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-09-15",
        customRange: { startDate: "0001-01-01", endDate: "9999-12-31" },
      });
      expect(customExtremes.appliedRange).toEqual({
        startDate: "0001-01-01",
        endDate: "9999-12-31",
        isValid: true,
      });
    });
  });
});
