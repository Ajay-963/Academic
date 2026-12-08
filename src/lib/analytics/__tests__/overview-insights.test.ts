import { describe, expect, it } from "vitest";
import { createAnalyticsReportSnapshot } from "@/lib/reports/analytics-report";
import { resolveDateRangeForPreset } from "../filters";
import {
  buildScopedAnalyticsView,
  filterCourseInsightRows,
  sortCourseInsightRows,
} from "../overview-insights";
import type { AnalyticsDataset } from "../types";

function makeFullDataset(): AnalyticsDataset {
  return {
    semesters: [
      {
        id: "sem-active",
        name: "Fall 2026",
        start_date: "2026-08-01",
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
        id: "c-safe",
        semester_id: "sem-active",
        name: "Algorithms",
        code: "CS201",
        max_absences: 6,
      },
      {
        id: "c-close",
        semester_id: "sem-active",
        name: "Operating Systems",
        code: "CS301",
        max_absences: 4,
      },
      {
        id: "c-limit",
        semester_id: "sem-active",
        name: "Databases",
        code: "CS310",
        max_absences: 2,
      },
      {
        id: "c-exceeded",
        semester_id: "sem-hist",
        name: "Linear Algebra",
        code: "MATH102",
        max_absences: 2,
      },
      {
        id: "c-zero",
        semester_id: "sem-active",
        name: "Honors Lab",
        code: "CS199",
        max_absences: 0,
      },
      {
        id: "c-invalid",
        semester_id: "sem-hist",
        name: "Corrupt Course",
        code: "ERR00",
        max_absences: -1,
      },
    ],
    absences: [
      {
        id: "a1",
        course_id: "c-safe",
        reason_id: "r1",
        date: "2026-09-05",
        note: "Fever",
      },
      {
        id: "a2",
        course_id: "c-close",
        reason_id: null,
        date: "2026-09-10",
        note: null,
      },
      {
        id: "a3",
        course_id: "c-close",
        reason_id: null,
        date: "2026-10-01",
        note: "Family travel",
      },
      {
        id: "a4",
        course_id: "c-limit",
        reason_id: null,
        date: "2026-09-15",
      },
      {
        id: "a5",
        course_id: "c-limit",
        reason_id: null,
        date: "2026-10-05",
      },
      {
        id: "a6",
        course_id: "c-exceeded",
        reason_id: "r1",
        date: "2026-02-10",
      },
      {
        id: "a7",
        course_id: "c-exceeded",
        reason_id: null,
        date: "2026-03-01",
      },
      {
        id: "a8",
        course_id: "c-exceeded",
        reason_id: null,
        date: "2026-03-20",
      },
      {
        id: "a-orphan",
        course_id: "non-existent-course",
        reason_id: null,
        date: "2026-09-20",
      },
    ],
    reasons: [{ id: "r1", name: "Medical" }],
  };
}

describe("overview-insights", () => {
  it("builds lifetime overview and risk-sorted course insights across active and historical semesters", () => {
    const dataset = makeFullDataset();
    const allRange = resolveDateRangeForPreset({
      preset: "all",
      referenceDate: "2026-10-15",
    });

    const view = buildScopedAnalyticsView(dataset, "all", allRange);

    expect(view.selectedSemester).toBeNull();
    expect(view.semesterSummaries).toHaveLength(2);
    expect(view.overview.courseCount).toBe(6);
    expect(view.overview.validCourseCount).toBe(5);
    expect(view.overview.invalidCourseCount).toBe(1);
    expect(view.overview.hasInvalidCourses).toBe(true);
    // 8 absences belong to real courses (a-orphan is excluded from totalAbsences and warned)
    expect(view.overview.totalAbsences).toBe(8);
    expect(view.overview.totalAllowedAbsences).toBe(14); // 6 + 4 + 2 + 2 + 0
    expect(view.overview.totalRemainingAllowance).toBe(7); // 5 + 2 + 0 + 0 + 0
    expect(view.overview.totalExceededBy).toBe(1);
    expect(view.overview.countsByTier).toEqual({
      invalid: 1,
      exceeded: 1,
      limitReached: 1,
      gettingClose: 1,
      noAllowance: 1,
      safe: 1,
    });
    expect(view.overview.overallHealth.tier).toBe("attention_needed");
    expect(view.dateRangeAbsenceCount).toBe(8);

    // Risk priority ordering: invalid -> exceeded -> limit_reached -> getting_close -> no_allowance -> safe
    expect(view.courseRows.map((row) => row.metric.status.tier)).toEqual([
      "invalid",
      "exceeded",
      "limit_reached",
      "getting_close",
      "no_allowance",
      "safe",
    ]);

    // Zero-allowance stays distinct from limit_reached
    const zeroCourse = view.courseRows.find(
      (r) => r.metric.courseId === "c-zero"
    );
    expect(zeroCourse?.metric.status.label).toBe("No absences allowed");

    // Orphan and invalid-max warnings preserved
    expect(view.warnings.some((w) => w.code === "ORPHAN_ABSENCE")).toBe(true);
    expect(view.warnings.some((w) => w.code === "INVALID_MAX_ABSENCES")).toBe(
      true
    );
  });

  it("scopes courses and absences cleanly to a selected semester while keeping lifetime allowance metrics invariant to date range", () => {
    const dataset = makeFullDataset();

    const allDates = resolveDateRangeForPreset({
      preset: "all",
      referenceDate: "2026-10-15",
    });
    const narrowSeptember = resolveDateRangeForPreset({
      preset: "custom",
      referenceDate: "2026-10-15",
      customRange: { startDate: "2026-09-01", endDate: "2026-09-30" },
    });

    const activeAllDates = buildScopedAnalyticsView(
      dataset,
      "sem-active",
      allDates
    );
    const activeSeptOnly = buildScopedAnalyticsView(
      dataset,
      "sem-active",
      narrowSeptember
    );

    // Active semester has 4 courses (CS201, CS301, CS310, CS199) and 5 lifetime absences
    expect(activeAllDates.overview.courseCount).toBe(4);
    expect(activeAllDates.overview.totalAbsences).toBe(5);
    expect(activeAllDates.dateRangeAbsenceCount).toBe(5);

    // Changing date range updates ONLY the secondary dateRangeAbsenceCount (3 in Sept),
    // leaving lifetime allowance metrics identical.
    expect(activeSeptOnly.dateRangeAbsenceCount).toBe(3);
    expect(activeSeptOnly.overview).toEqual(activeAllDates.overview);
    expect(activeSeptOnly.courseRows).toEqual(activeAllDates.courseRows);
  });

  it("returns null dateRangeAbsenceCount when date range is invalid without breaking lifetime overview", () => {
    const dataset = makeFullDataset();
    const reversed = resolveDateRangeForPreset({
      preset: "custom",
      referenceDate: "2026-10-15",
      customRange: { startDate: "2026-10-15", endDate: "2026-09-01" },
    });

    const view = buildScopedAnalyticsView(dataset, "sem-active", reversed);
    expect(view.dateRangeAbsenceCount).toBeNull();
    expect(view.overview.totalAbsences).toBe(5);
    expect(view.warnings.some((w) => w.code === "INVALID_DATE_RANGE")).toBe(
      true
    );
  });

  it("propagates fetched absence notes into report snapshots", () => {
    const dataset = makeFullDataset();
    const snapshot = createAnalyticsReportSnapshot({
      dataset,
      generatedAt: "2026-10-15",
      semesterId: "sem-active",
    });

    const feverEntry = snapshot.absenceEntries.find((e) => e.id === "a1");
    expect(feverEntry?.note).toBe("Fever");
    const travelEntry = snapshot.absenceEntries.find((e) => e.id === "a3");
    expect(travelEntry?.note).toBe("Family travel");
  });

  it("supports empty datasets without throwing or fabricating data", () => {
    const empty: AnalyticsDataset = {
      semesters: [],
      courses: [],
      absences: [],
      reasons: [],
    };
    const range = resolveDateRangeForPreset({
      preset: "all",
      referenceDate: "2026-10-15",
    });

    const view = buildScopedAnalyticsView(empty, "all", range);
    expect(view.overview.courseCount).toBe(0);
    expect(view.overview.totalAbsences).toBe(0);
    expect(view.overview.overallUtilizationPercentage).toBeNull();
    expect(view.overview.overallHealth.tier).toBe("empty");
    expect(view.courseRows).toEqual([]);
    expect(view.dateRangeAbsenceCount).toBe(0);
  });

  it("filters and sorts course insight rows deterministically", () => {
    const dataset = makeFullDataset();
    const range = resolveDateRangeForPreset({
      preset: "all",
      referenceDate: "2026-10-15",
    });
    const view = buildScopedAnalyticsView(dataset, "all", range);

    expect(
      filterCourseInsightRows(view.courseRows, "needs_attention")
    ).toHaveLength(4);
    expect(
      filterCourseInsightRows(view.courseRows, "no_allowance")
    ).toHaveLength(1);
    expect(filterCourseInsightRows(view.courseRows, "safe")).toHaveLength(1);

    const alpha = sortCourseInsightRows(view.courseRows, "name_asc");
    expect(alpha[0]?.metric.courseName).toBe("Algorithms");

    const byTaken = sortCourseInsightRows(view.courseRows, "most_absences");
    expect(byTaken[0]?.metric.courseId).toBe("c-exceeded");
  });
});
