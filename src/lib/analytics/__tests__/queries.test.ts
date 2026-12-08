import { describe, expect, it, vi } from "vitest";
import {
  fetchAnalyticsDataset,
  type AnalyticsSupabaseClient,
} from "../queries";
import type {
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsReasonInput,
  AnalyticsSemesterInput,
} from "../types";

type TableName = "semesters" | "courses" | "absences" | "absence_reasons";

type MockResponse = {
  data?: unknown;
  error?: unknown;
  delayMs?: number;
  rejectWith?: unknown;
};

type RecordedQueryCall = {
  table: string;
  selectColumns: string | null;
  eqFilters: Array<[string, unknown]>;
  inFilters: Array<[string, unknown[]]>;
  orderCalls: Array<[string, unknown?]>;
  usedMaybeSingle: boolean;
  writeAttempted: string | null;
};

function createMockSupabase(
  handlers: Partial<Record<TableName, MockResponse | (() => MockResponse)>>
) {
  const recordedCalls: RecordedQueryCall[] = [];
  const writeAttempts: string[] = [];

  const from = vi.fn((table: string) => {
    const record: RecordedQueryCall = {
      table,
      selectColumns: null,
      eqFilters: [],
      inFilters: [],
      orderCalls: [],
      usedMaybeSingle: false,
      writeAttempted: null,
    };
    recordedCalls.push(record);

    const resolveOutcome = (): Promise<{ data: unknown; error: unknown }> => {
      const entry = handlers[table as TableName];
      const response: MockResponse =
        typeof entry === "function"
          ? entry()
          : (entry ?? { data: [], error: null });

      if (response.rejectWith !== undefined) {
        if (response.delayMs && response.delayMs > 0) {
          return new Promise((_, reject) => {
            setTimeout(() => reject(response.rejectWith), response.delayMs);
          });
        }
        return Promise.reject(response.rejectWith);
      }

      const payload = {
        data: response.data ?? null,
        error: response.error ?? null,
      };
      if (response.delayMs && response.delayMs > 0) {
        return new Promise((resolve) => {
          setTimeout(() => resolve(payload), response.delayMs);
        });
      }
      return Promise.resolve(payload);
    };

    const recordWrite = (method: string) => {
      record.writeAttempted = method;
      writeAttempts.push(`${table}.${method}`);
      throw new Error(`Unexpected write operation attempted: ${table}.${method}`);
    };

    const builder = {
      select: vi.fn((columns: string) => {
        record.selectColumns = columns;
        return builder;
      }),
      eq: vi.fn((column: string, value: unknown) => {
        record.eqFilters.push([column, value]);
        return builder;
      }),
      in: vi.fn((column: string, values: unknown[]) => {
        record.inFilters.push([column, values]);
        return builder;
      }),
      order: vi.fn((column: string, options?: unknown) => {
        record.orderCalls.push([column, options]);
        return builder;
      }),
      maybeSingle: vi.fn(() => {
        record.usedMaybeSingle = true;
        return resolveOutcome();
      }),
      insert: vi.fn(() => recordWrite("insert")),
      update: vi.fn(() => recordWrite("update")),
      upsert: vi.fn(() => recordWrite("upsert")),
      delete: vi.fn(() => recordWrite("delete")),
      then: (
        onfulfilled?: (value: { data: unknown; error: unknown }) => unknown,
        onrejected?: (reason: unknown) => unknown
      ) => resolveOutcome().then(onfulfilled, onrejected),
    };

    return builder;
  });

  return {
    supabase: { from } as unknown as AnalyticsSupabaseClient,
    from,
    recordedCalls,
    writeAttempts,
  };
}

const SAMPLE_SEMESTERS: AnalyticsSemesterInput[] = [
  {
    id: "sem-1",
    name: "Fall 2026",
    start_date: "2026-08-01",
    end_date: "2026-12-15",
    is_active: true,
  },
];

const SAMPLE_COURSES: AnalyticsCourseInput[] = [
  {
    id: "course-1",
    semester_id: "sem-1",
    name: "Algorithms",
    code: "CS201",
    max_absences: 5,
  },
];

const SAMPLE_ABSENCES: AnalyticsAbsenceInput[] = [
  {
    id: "abs-1",
    course_id: "course-1",
    reason_id: "reason-1",
    date: "2026-09-10",
    note: "Medical checkup",
  },
];

const SAMPLE_REASONS: AnalyticsReasonInput[] = [
  {
    id: "reason-1",
    name: "Medical",
  },
];

describe("fetchAnalyticsDataset", () => {
  describe("input validation", () => {
    it("rejects blank or whitespace-padded userId without querying Supabase", async () => {
      const { supabase, from } = createMockSupabase({});

      for (const badUserId of ["", "   ", " user-1", "user-1 "]) {
        const result = await fetchAnalyticsDataset(supabase, badUserId);
        expect(result).toEqual({
          ok: false,
          error: {
            kind: "validation_error",
            source: "auth",
            message:
              "Authenticated user ID must be a non-empty string without surrounding whitespace.",
            code: "INVALID_USER_ID",
          },
        });
      }

      expect(from).not.toHaveBeenCalled();
    });

    it("rejects blank or whitespace-padded semesterId when supplied without querying Supabase", async () => {
      const { supabase, from } = createMockSupabase({});

      for (const badSemesterId of ["", "   ", " sem-1", "sem-1 "]) {
        const result = await fetchAnalyticsDataset(supabase, "user-1", {
          semesterId: badSemesterId,
        });
        expect(result).toEqual({
          ok: false,
          error: {
            kind: "validation_error",
            source: "semesters",
            message:
              "Semester ID must be a non-empty string without surrounding whitespace.",
            code: "INVALID_SEMESTER_ID",
          },
        });
      }

      expect(from).not.toHaveBeenCalled();
    });
  });

  describe("unfiltered reads", () => {
    it("executes four parallel user-scoped reads with minimal projections and no writes", async () => {
      const { supabase, from, recordedCalls, writeAttempts } =
        createMockSupabase({
          semesters: { data: SAMPLE_SEMESTERS, error: null },
          courses: { data: SAMPLE_COURSES, error: null },
          absences: { data: SAMPLE_ABSENCES, error: null },
          absence_reasons: { data: SAMPLE_REASONS, error: null },
        });

      const result = await fetchAnalyticsDataset(supabase, "user-123");

      expect(result).toEqual({
        ok: true,
        data: {
          semesters: SAMPLE_SEMESTERS,
          courses: SAMPLE_COURSES,
          absences: SAMPLE_ABSENCES,
          reasons: SAMPLE_REASONS,
        },
      });

      expect(from).toHaveBeenCalledTimes(4);
      expect(recordedCalls.map((c) => c.table)).toEqual([
        "semesters",
        "courses",
        "absences",
        "absence_reasons",
      ]);

      expect(recordedCalls[0]).toMatchObject({
        table: "semesters",
        selectColumns: "id, name, start_date, end_date, is_active",
        eqFilters: [["user_id", "user-123"]],
        usedMaybeSingle: false,
      });
      expect(recordedCalls[1]).toMatchObject({
        table: "courses",
        selectColumns: "id, semester_id, name, code, max_absences",
        eqFilters: [["user_id", "user-123"]],
      });
      expect(recordedCalls[2]).toMatchObject({
        table: "absences",
        selectColumns: "id, course_id, reason_id, date, note",
        eqFilters: [["user_id", "user-123"]],
      });
      expect(recordedCalls[3]).toMatchObject({
        table: "absence_reasons",
        selectColumns: "id, name",
        eqFilters: [["user_id", "user-123"]],
      });
      expect(writeAttempts).toEqual([]);
    });

    it("retains absence note strings and null notes from fetched absence records", async () => {
      const absencesWithNotes: AnalyticsAbsenceInput[] = [
        {
          id: "abs-1",
          course_id: "course-1",
          reason_id: "reason-1",
          date: "2026-09-10",
          note: "Doctor appointment",
        },
        {
          id: "abs-2",
          course_id: "course-1",
          reason_id: null,
          date: "2026-09-12",
          note: null,
        },
      ];

      const { supabase } = createMockSupabase({
        semesters: { data: SAMPLE_SEMESTERS, error: null },
        courses: { data: SAMPLE_COURSES, error: null },
        absences: { data: absencesWithNotes, error: null },
        absence_reasons: { data: SAMPLE_REASONS, error: null },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-123");
      expect(result.ok).toBe(true);
      if (result.ok) {
        expect(result.data.absences[0]?.note).toBe("Doctor appointment");
        expect(result.data.absences[1]?.note).toBeNull();
      }
    });

    it("returns structured errors for each failing unfiltered source and never substitutes empty datasets", async () => {
      const sources: Array<
        "semesters" | "courses" | "absences" | "absence_reasons"
      > = ["semesters", "courses", "absences", "absence_reasons"];

      for (const failingSource of sources) {
        const { supabase } = createMockSupabase({
          semesters:
            failingSource === "semesters"
              ? { data: null, error: { message: "sem err", code: "500" } }
              : { data: [], error: null },
          courses:
            failingSource === "courses"
              ? { data: null, error: { message: "course err", code: "42501" } }
              : { data: [], error: null },
          absences:
            failingSource === "absences"
              ? { data: null, error: { message: "abs err", code: "PGRST" } }
              : { data: [], error: null },
          absence_reasons:
            failingSource === "absence_reasons"
              ? { data: null, error: { message: "reason err", code: "503" } }
              : { data: [], error: null },
        });

        const result = await fetchAnalyticsDataset(supabase, "user-1");
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.error.kind).toBe("query_error");
          expect(result.error.source).toBe(failingSource);
        }
      }
    });

    it("selects errors deterministically when multiple parallel queries fail regardless of completion timing", async () => {
      // absence_reasons resolves fastest (1ms), semesters fails slowest (20ms) -> semesters wins deterministically
      const { supabase } = createMockSupabase({
        semesters: {
          data: null,
          error: { message: "Semesters failed", code: "E_SEM" },
          delayMs: 20,
        },
        courses: {
          data: null,
          error: { message: "Courses failed", code: "E_CRS" },
          delayMs: 10,
        },
        absences: {
          data: null,
          rejectWith: new Error("Absences network drop"),
          delayMs: 5,
        },
        absence_reasons: {
          data: null,
          error: { message: "Reasons failed", code: "E_RSN" },
          delayMs: 1,
        },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1");

      expect(result).toEqual({
        ok: false,
        error: {
          kind: "query_error",
          source: "semesters",
          message: "Semesters failed",
          code: "E_SEM",
        },
      });
    });
  });

  describe("semester-filtered two-stage reads", () => {
    it("fetches Stage 1 in parallel and Stage 2 absences using deduplicated course IDs", async () => {
      const coursesWithDuplicateId: AnalyticsCourseInput[] = [
        SAMPLE_COURSES[0],
        {
          id: "course-2",
          semester_id: "sem-1",
          name: "Networks",
          code: "CS301",
          max_absences: 4,
        },
        SAMPLE_COURSES[0],
      ];

      const { supabase, from, recordedCalls, writeAttempts } =
        createMockSupabase({
          semesters: { data: SAMPLE_SEMESTERS[0], error: null },
          courses: { data: coursesWithDuplicateId, error: null },
          absence_reasons: { data: SAMPLE_REASONS, error: null },
          absences: { data: SAMPLE_ABSENCES, error: null },
        });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "sem-1",
      });

      expect(result).toEqual({
        ok: true,
        data: {
          semesters: [SAMPLE_SEMESTERS[0]],
          courses: coursesWithDuplicateId,
          absences: SAMPLE_ABSENCES,
          reasons: SAMPLE_REASONS,
        },
      });

      expect(from).toHaveBeenCalledTimes(4);
      expect(recordedCalls.map((c) => c.table)).toEqual([
        "semesters",
        "courses",
        "absence_reasons",
        "absences",
      ]);

      expect(recordedCalls[0]).toMatchObject({
        table: "semesters",
        eqFilters: [
          ["user_id", "user-1"],
          ["id", "sem-1"],
        ],
        usedMaybeSingle: true,
      });
      expect(recordedCalls[1]).toMatchObject({
        table: "courses",
        eqFilters: [
          ["user_id", "user-1"],
          ["semester_id", "sem-1"],
        ],
      });
      expect(recordedCalls[3]).toMatchObject({
        table: "absences",
        eqFilters: [["user_id", "user-1"]],
        inFilters: [["course_id", ["course-1", "course-2"]]],
      });
      expect(writeAttempts).toEqual([]);
    });

    it("skips querying absences when an existing semester has zero courses", async () => {
      const { supabase, from, recordedCalls } = createMockSupabase({
        semesters: { data: SAMPLE_SEMESTERS[0], error: null },
        courses: { data: [], error: null },
        absence_reasons: { data: SAMPLE_REASONS, error: null },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "sem-1",
      });

      expect(result).toEqual({
        ok: true,
        data: {
          semesters: [SAMPLE_SEMESTERS[0]],
          courses: [],
          absences: [],
          reasons: SAMPLE_REASONS,
        },
      });

      expect(from).toHaveBeenCalledTimes(3);
      expect(recordedCalls.map((c) => c.table)).toEqual([
        "semesters",
        "courses",
        "absence_reasons",
      ]);
    });

    it("returns not_found when semester does not exist or is hidden by RLS and skips absences", async () => {
      const { supabase, from } = createMockSupabase({
        semesters: { data: null, error: null },
        courses: { data: [], error: null },
        absence_reasons: { data: SAMPLE_REASONS, error: null },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "other-users-sem",
      });

      expect(result).toEqual({
        ok: false,
        error: {
          kind: "not_found",
          source: "semesters",
          message:
            "The requested semester was not found or is not accessible.",
          code: "SEMESTER_NOT_FOUND",
        },
      });
      expect(from).toHaveBeenCalledTimes(3);
    });

    it("distinguishes .maybeSingle() query errors from not_found results", async () => {
      const { supabase, from } = createMockSupabase({
        semesters: {
          data: null,
          error: { message: "permission denied", code: "42501" },
        },
        courses: { data: [], error: null },
        absence_reasons: { data: [], error: null },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "sem-1",
      });

      expect(result).toEqual({
        ok: false,
        error: {
          kind: "query_error",
          source: "semesters",
          message: "permission denied",
          code: "42501",
        },
      });
      expect(from).toHaveBeenCalledTimes(3);
    });

    it("returns structured query_error when Stage 2 absences query fails", async () => {
      const { supabase } = createMockSupabase({
        semesters: { data: SAMPLE_SEMESTERS[0], error: null },
        courses: { data: SAMPLE_COURSES, error: null },
        absence_reasons: { data: SAMPLE_REASONS, error: null },
        absences: {
          data: null,
          error: { message: "Absences timeout", code: "57014" },
        },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "sem-1",
      });

      expect(result).toEqual({
        ok: false,
        error: {
          kind: "query_error",
          source: "absences",
          message: "Absences timeout",
          code: "57014",
        },
      });
    });

    it("selects Stage 1 errors deterministically when multiple Stage 1 reads fail", async () => {
      const { supabase, from } = createMockSupabase({
        semesters: { data: SAMPLE_SEMESTERS[0], error: null, delayMs: 15 },
        courses: {
          data: null,
          error: { message: "Courses query failed", code: "E_CRS" },
          delayMs: 10,
        },
        absence_reasons: {
          data: null,
          error: { message: "Reasons query failed", code: "E_RSN" },
          delayMs: 1,
        },
      });

      const result = await fetchAnalyticsDataset(supabase, "user-1", {
        semesterId: "sem-1",
      });

      expect(result).toEqual({
        ok: false,
        error: {
          kind: "query_error",
          source: "courses",
          message: "Courses query failed",
          code: "E_CRS",
        },
      });
      expect(from).toHaveBeenCalledTimes(3);
    });
  });
});
