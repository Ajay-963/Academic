import { describe, expect, it } from "vitest";
import { buildScopedPacePredictions } from "../pace-view";
import type { AnalyticsDataset } from "../types";

function makePaceDataset(): AnalyticsDataset {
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
      {
        id: "sem-future",
        name: "Spring 2027",
        start_date: "2027-01-15",
        end_date: "2027-05-15",
        is_active: false,
      },
      {
        id: "sem-undated",
        name: "Summer Archive",
        start_date: null,
        end_date: null,
        is_active: false,
      },
    ],
    courses: [
      {
        id: "c-active-exceed",
        semester_id: "sem-active",
        name: "Distributed Systems",
        code: "CS401",
        max_absences: 4,
      },
      {
        id: "c-active-zero",
        semester_id: "sem-active",
        name: "Zero Policy Lab",
        code: "CS100",
        max_absences: 0,
      },
      {
        id: "c-hist",
        semester_id: "sem-hist",
        name: "Calculus II",
        code: "MATH201",
        max_absences: 5,
      },
      {
        id: "c-future",
        semester_id: "sem-future",
        name: "Compilers",
        code: "CS420",
        max_absences: 4,
      },
      {
        id: "c-undated",
        semester_id: "sem-undated",
        name: "Workshop",
        code: "GEN101",
        max_absences: 3,
      },
    ],
    absences: [
      {
        id: "a1",
        course_id: "c-active-exceed",
        reason_id: null,
        date: "2026-09-05",
      },
      {
        id: "a2",
        course_id: "c-active-exceed",
        reason_id: null,
        date: "2026-09-12",
      },
      {
        id: "a3",
        course_id: "c-hist",
        reason_id: null,
        date: "2026-03-01",
      },
    ],
    reasons: [],
  };
}

describe("pace-view", () => {
  it("groups predictions strictly by semester without mixing across terms when All Semesters is selected", () => {
    const dataset = makePaceDataset();
    const view = buildScopedPacePredictions(dataset, "all", "2026-09-15");

    expect(view.referenceDate).toBe("2026-09-15");
    expect(view.totalCoursesCount).toBe(5);
    expect(view.groups).toHaveLength(4);

    // Active semester first, then descending start_date, undated last
    expect(view.groups.map((g) => g.semester.id)).toEqual([
      "sem-active",
      "sem-future",
      "sem-hist",
      "sem-undated",
    ]);

    const activeGroup = view.groups[0]!;
    expect(activeGroup.predictions.map((p) => p.courseId)).toEqual([
      "c-active-exceed",
      "c-active-zero",
    ]);
    expect(activeGroup.predictions[0]?.status).toBe("projected_to_exceed");
    expect(activeGroup.predictions[1]?.status).toBe("no_allowance");

    const futureGroup = view.groups[1]!;
    expect(futureGroup.predictions[0]?.status).toBe("semester_not_started");

    const histGroup = view.groups[2]!;
    expect(histGroup.predictions[0]?.status).toBe("semester_ended");
    expect(histGroup.predictions[0]?.projectedExhaustionDate).toBeNull();

    const undatedGroup = view.groups[3]!;
    expect(undatedGroup.predictions[0]?.status).toBe("missing_semester_dates");
  });

  it("scopes predictions strictly to the selected individual semester", () => {
    const dataset = makePaceDataset();
    const view = buildScopedPacePredictions(dataset, "sem-hist", "2026-09-15");

    expect(view.groups).toHaveLength(1);
    expect(view.totalCoursesCount).toBe(1);
    expect(view.groups[0]?.semester.id).toBe("sem-hist");
    expect(view.groups[0]?.predictions[0]?.status).toBe("semester_ended");
    expect(view.groups[0]?.predictions[0]?.absencesTaken).toBe(1);
  });
});
