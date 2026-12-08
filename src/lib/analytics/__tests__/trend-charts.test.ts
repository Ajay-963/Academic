import { describe, expect, it } from "vitest";
import { resolveDateRangeForPreset } from "../filters";
import {
  buildScopedAbsenceTrendsView,
  computeTrendChartSvgWidth,
  formatLoggedAbsenceCountLabel,
  mapMonthlyBucketToChartPoint,
  mapWeeklyBucketToChartPoint,
} from "../trend-charts";
import type { AnalyticsDataset } from "../types";

function makeTrendDataset(): AnalyticsDataset {
  return {
    semesters: [
      {
        id: "sem-active",
        name: "Fall 2026",
        start_date: "2026-09-01",
        end_date: "2026-12-15",
        is_active: true,
      },
      {
        id: "sem-hist",
        name: "Spring 2026",
        start_date: "2026-01-15",
        end_date: "2026-05-15",
        is_active: false,
      },
    ],
    courses: [
      {
        id: "c-active",
        semester_id: "sem-active",
        name: "Algorithms",
        code: "CS201",
        max_absences: 6,
      },
      {
        id: "c-hist",
        semester_id: "sem-hist",
        name: "Linear Algebra",
        code: "MATH102",
        max_absences: 4,
      },
    ],
    reasons: [
      { id: "r-med", name: "Medical" },
      { id: "r-fam", name: "Family Event" },
    ],
    absences: [
      // Fall 2026
      {
        id: "a1",
        course_id: "c-active",
        reason_id: "r-med",
        date: "2026-09-03", // Thursday (2026-W36)
      },
      {
        id: "a2",
        course_id: "c-active",
        reason_id: null,
        date: "2026-09-16", // Wednesday (2026-W38) -> W37 in between has 0
      },
      {
        id: "a3",
        course_id: "c-active",
        reason_id: "missing-reason-id",
        date: "2026-10-05", // Monday (2026-W41)
      },
      // Spring 2026 (Historical)
      {
        id: "a4",
        course_id: "c-hist",
        reason_id: "r-med",
        date: "2026-02-09", // Monday
      },
    ],
  };
}

describe("trend-charts", () => {
  describe("zero-filled labels and boundary mappings", () => {
    it("labels zero-filled periods strictly as '0 absences logged'", () => {
      expect(formatLoggedAbsenceCountLabel(0, false)).toBe("0 absences logged");
      expect(formatLoggedAbsenceCountLabel(0, true)).toBe("0 absences logged");
      expect(formatLoggedAbsenceCountLabel(1, true)).toBe("1 absence logged");
      expect(formatLoggedAbsenceCountLabel(3, true)).toBe("3 absences logged");
    });

    it("handles partial boundary weeks including weekEnd === null for 9999-12-31", () => {
      const point = mapWeeklyBucketToChartPoint(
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
        { startDate: "9999-12-01", endDate: "9999-12-31", isValid: true }
      );

      expect(point.isPartialBoundary).toBe(true);
      expect(point.isPartialRangeEdge).toBe(true);
      expect(point.rangeDescription).toContain("Beyond 9999-12-31");
      expect(point.boundaryNote).toContain("9999-12-31");
      expect(point.countLabel).toBe("1 absence logged");
    });

    it("marks partial first and last ISO weeks and calendar months inside a bounded range", () => {
      const appliedRange = {
        startDate: "2026-09-03",
        endDate: "2026-10-12",
        isValid: true,
      };

      const partialWeek = mapWeeklyBucketToChartPoint(
        {
          weekKey: "2026-W36",
          isoYear: 2026,
          isoWeek: 36,
          weekStart: "2026-08-31",
          weekEnd: "2026-09-06",
          isPartialBoundary: false,
          absenceCount: 1,
          hasRecordedAbsences: true,
        },
        appliedRange
      );
      expect(partialWeek.isPartialRangeEdge).toBe(true);
      expect(partialWeek.rangeDescription).toContain("Sep 3, 2026");

      const partialMonth = mapMonthlyBucketToChartPoint(
        {
          monthKey: "2026-09",
          year: 2026,
          month: 9,
          label: "Sep 2026",
          absenceCount: 2,
          hasRecordedAbsences: true,
        },
        appliedRange
      );
      expect(partialMonth.isPartialRangeEdge).toBe(true);
      expect(partialMonth.rangeDescription).toContain("Sep 3, 2026");
      expect(partialMonth.rangeDescription).toContain("Sep 30, 2026");
    });
  });

  describe("buildScopedAbsenceTrendsView", () => {
    it("zero-fills bounded valid date ranges for weekly and monthly trends and labels empty buckets as 0 absences logged", () => {
      const dataset = makeTrendDataset();
      const bounded = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-10-15",
        customRange: { startDate: "2026-09-03", endDate: "2026-09-16" },
      });

      const view = buildScopedAbsenceTrendsView(dataset, "sem-active", bounded);

      expect(view.weekly.isBoundedZeroFillActive).toBe(true);
      // 2026-W36 (1), 2026-W37 (0), 2026-W38 (1)
      expect(view.weekly.points.map((p) => p.key)).toEqual([
        "2026-W36",
        "2026-W37",
        "2026-W38",
      ]);
      expect(view.weekly.points[1]?.hasRecordedAbsences).toBe(false);
      expect(view.weekly.points[1]?.countLabel).toBe("0 absences logged");

      expect(view.monthly.isBoundedZeroFillActive).toBe(true);
      expect(view.monthly.points).toHaveLength(1);
      expect(view.monthly.points[0]?.count).toBe(2);
    });

    it("does not zero-fill unbounded date ranges", () => {
      const dataset = makeTrendDataset();
      const unbounded = resolveDateRangeForPreset({
        preset: "all",
        referenceDate: "2026-10-15",
      });

      const view = buildScopedAbsenceTrendsView(
        dataset,
        "sem-active",
        unbounded
      );

      expect(view.weekly.isBoundedZeroFillActive).toBe(false);
      // Only weeks with absences (W36, W38, W41) appear—not zero-filled W37/W39/W40
      expect(view.weekly.points.map((p) => p.key)).toEqual([
        "2026-W36",
        "2026-W38",
        "2026-W41",
      ]);
      expect(view.monthly.points.map((p) => p.key)).toEqual([
        "2026-09",
        "2026-10",
      ]);
    });

    it("preserves ISO weekday order Monday..Sunday including zero-count weekdays", () => {
      const dataset = makeTrendDataset();
      const allRange = resolveDateRangeForPreset({
        preset: "all",
        referenceDate: "2026-10-15",
      });

      const view = buildScopedAbsenceTrendsView(dataset, "sem-active", allRange);
      expect(view.weekday.buckets.map((b) => b.dayOfWeek)).toEqual([
        1, 2, 3, 4, 5, 6, 7,
      ]);
      expect(view.weekday.buckets.map((b) => b.shortLabel)).toEqual([
        "Mon",
        "Tue",
        "Wed",
        "Thu",
        "Fri",
        "Sat",
        "Sun",
      ]);
      expect(view.weekday.buckets.map((b) => b.absenceCount)).toEqual([
        1, 0, 1, 1, 0, 0, 0,
      ]);
    });

    it("computes reason breakdown with Unspecified, Unknown reason, warnings, and deterministic ordering", () => {
      const dataset = makeTrendDataset();
      const allRange = resolveDateRangeForPreset({
        preset: "all",
        referenceDate: "2026-10-15",
      });

      // All Semesters includes 2 Medical (a1, a4), 1 Unspecified (a2), 1 Unknown reason (a3)
      const allView = buildScopedAbsenceTrendsView(dataset, "all", allRange);

      expect(allView.reason.totalMatchedAbsences).toBe(4);
      expect(allView.reason.unspecifiedCount).toBe(1);
      expect(allView.reason.unknownReferenceCount).toBe(1);
      expect(
        allView.reason.items.map((item) => ({
          name: item.reasonName,
          count: item.absenceCount,
          pct: item.sharePercentage,
        }))
      ).toEqual([
        { name: "Medical", count: 2, pct: 50 },
        { name: "Unspecified", count: 1, pct: 25 },
        { name: "Unknown reason", count: 1, pct: 25 },
      ]);
      expect(
        allView.warnings.some((w) => w.code === "UNKNOWN_REASON_REFERENCE")
      ).toBe(true);
    });

    it("respects semester scoping and handles empty or invalid date ranges cleanly", () => {
      const dataset = makeTrendDataset();
      const allRange = resolveDateRangeForPreset({
        preset: "all",
        referenceDate: "2026-10-15",
      });

      const histOnly = buildScopedAbsenceTrendsView(
        dataset,
        "sem-hist",
        allRange
      );
      expect(histOnly.scopedAbsenceCount).toBe(1);
      expect(histOnly.weekly.totalMatchedAbsences).toBe(1);

      const emptyRange = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-10-15",
        customRange: { startDate: "2027-01-01", endDate: "2027-01-10" },
      });
      const noMatches = buildScopedAbsenceTrendsView(
        dataset,
        "sem-active",
        emptyRange
      );
      expect(noMatches.weekly.totalMatchedAbsences).toBe(0);
      expect(noMatches.weekly.points.every((p) => p.count === 0)).toBe(true);
      expect(noMatches.reason.items).toEqual([]);

      const reversed = resolveDateRangeForPreset({
        preset: "custom",
        referenceDate: "2026-10-15",
        customRange: { startDate: "2026-10-10", endDate: "2026-09-01" },
      });
      const invalidView = buildScopedAbsenceTrendsView(
        dataset,
        "sem-active",
        reversed
      );
      expect(invalidView.weekly.points).toEqual([]);
      expect(invalidView.monthly.points).toEqual([]);
      expect(invalidView.weekly.appliedRange.isValid).toBe(false);
      expect(
        invalidView.warnings.some((w) => w.code === "INVALID_DATE_RANGE")
      ).toBe(true);
    });
  });

  describe("computeTrendChartSvgWidth (BH-01)", () => {
    it("maintains 540px minimum width for short ranges and expands proportionally for long weekly/monthly ranges", () => {
      expect(computeTrendChartSvgWidth(0, "weekly")).toBe(540);
      expect(computeTrendChartSvgWidth(4, "weekly")).toBe(540);
      expect(computeTrendChartSvgWidth(4, "monthly")).toBe(540);

      // 30 weeks -> 50 + 30 * 48 = 1490px; 52 weeks -> 2546px (prevents label/bar compression)
      expect(computeTrendChartSvgWidth(30, "weekly")).toBe(1490);
      expect(computeTrendChartSvgWidth(52, "weekly")).toBe(2546);

      // 24 months -> 50 + 24 * 58 = 1442px
      expect(computeTrendChartSvgWidth(24, "monthly")).toBe(1442);
    });
  });
});
