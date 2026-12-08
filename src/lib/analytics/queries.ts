import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  AnalyticsAbsenceInput,
  AnalyticsCourseInput,
  AnalyticsDatasetResult,
  AnalyticsQueryError,
  AnalyticsReasonInput,
  AnalyticsSemesterInput,
} from "./types";

export type FetchAnalyticsDatasetOptions = {
  semesterId?: string;
};

export type AnalyticsSupabaseClient = Pick<SupabaseClient, "from">;

const SEMESTER_COLUMNS = "id, name, start_date, end_date, is_active";
const COURSE_COLUMNS = "id, semester_id, name, code, max_absences";
const ABSENCE_COLUMNS = "id, course_id, reason_id, date, note";
const REASON_COLUMNS = "id, name";

type QueryOutcome<T> = {
  data: T | null;
  error: unknown;
};

function isValidIdentifier(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.trim().length > 0 &&
    value === value.trim()
  );
}

function toQueryError(
  source: AnalyticsQueryError["source"],
  err: unknown
): AnalyticsQueryError {
  if (err && typeof err === "object") {
    const record = err as Record<string, unknown>;
    const message =
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message
        : `Failed to load ${source}.`;
    const code = typeof record.code === "string" ? record.code : null;

    return {
      kind: "query_error",
      source,
      message,
      code,
    };
  }

  return {
    kind: "query_error",
    source,
    message:
      typeof err === "string" && err.trim().length > 0
        ? err
        : `Failed to load ${source}.`,
    code: null,
  };
}

async function executeRead<T>(
  operation: () => PromiseLike<QueryOutcome<T>>
): Promise<QueryOutcome<T>> {
  try {
    return await operation();
  } catch (caughtError) {
    return {
      data: null,
      error: caughtError,
    };
  }
}

/**
 * Fetches read-only analytics data from existing RLS-protected Supabase tables.
 *
 * - Unfiltered: executes 4 parallel user-scoped reads (`semesters`, `courses`,
 *   `absences`, `absence_reasons`).
 * - Semester-filtered: Stage 1 reads target semester (via `.maybeSingle()`), its
 *   courses, and user reasons in parallel; Stage 2 skips querying `absences` if
 *   0 courses exist, or reads `absences` scoped by `user_id` and returned `courseIds`.
 */
export async function fetchAnalyticsDataset(
  supabase: AnalyticsSupabaseClient,
  userId: string,
  options?: FetchAnalyticsDatasetOptions
): Promise<AnalyticsDatasetResult> {
  if (!isValidIdentifier(userId)) {
    return {
      ok: false,
      error: {
        kind: "validation_error",
        source: "auth",
        message:
          "Authenticated user ID must be a non-empty string without surrounding whitespace.",
        code: "INVALID_USER_ID",
      },
    };
  }

  const hasSemesterFilter =
    options !== undefined && options.semesterId !== undefined;

  if (hasSemesterFilter && !isValidIdentifier(options.semesterId)) {
    return {
      ok: false,
      error: {
        kind: "validation_error",
        source: "semesters",
        message:
          "Semester ID must be a non-empty string without surrounding whitespace.",
        code: "INVALID_SEMESTER_ID",
      },
    };
  }

  if (!hasSemesterFilter) {
    const [semestersRes, coursesRes, absencesRes, reasonsRes] =
      await Promise.all([
        executeRead<AnalyticsSemesterInput[]>(() =>
          supabase
            .from("semesters")
            .select(SEMESTER_COLUMNS)
            .eq("user_id", userId)
            .order("start_date", { ascending: false, nullsFirst: false })
        ),
        executeRead<AnalyticsCourseInput[]>(() =>
          supabase
            .from("courses")
            .select(COURSE_COLUMNS)
            .eq("user_id", userId)
            .order("name")
        ),
        executeRead<AnalyticsAbsenceInput[]>(() =>
          supabase
            .from("absences")
            .select(ABSENCE_COLUMNS)
            .eq("user_id", userId)
            .order("date", { ascending: false })
        ),
        executeRead<AnalyticsReasonInput[]>(() =>
          supabase
            .from("absence_reasons")
            .select(REASON_COLUMNS)
            .eq("user_id", userId)
            .order("name")
        ),
      ]);

    // Deterministic error selection independent of promise completion order
    if (semestersRes.error) {
      return { ok: false, error: toQueryError("semesters", semestersRes.error) };
    }
    if (coursesRes.error) {
      return { ok: false, error: toQueryError("courses", coursesRes.error) };
    }
    if (absencesRes.error) {
      return { ok: false, error: toQueryError("absences", absencesRes.error) };
    }
    if (reasonsRes.error) {
      return {
        ok: false,
        error: toQueryError("absence_reasons", reasonsRes.error),
      };
    }

    return {
      ok: true,
      data: {
        semesters: semestersRes.data ?? [],
        courses: coursesRes.data ?? [],
        absences: absencesRes.data ?? [],
        reasons: reasonsRes.data ?? [],
      },
    };
  }

  const semesterId = options.semesterId!;

  // Stage 1: Parallel reads for target semester, semester courses, and user reasons
  const [semesterRes, coursesRes, reasonsRes] = await Promise.all([
    executeRead<AnalyticsSemesterInput>(() =>
      supabase
        .from("semesters")
        .select(SEMESTER_COLUMNS)
        .eq("user_id", userId)
        .eq("id", semesterId)
        .maybeSingle<AnalyticsSemesterInput>()
    ),
    executeRead<AnalyticsCourseInput[]>(() =>
      supabase
        .from("courses")
        .select(COURSE_COLUMNS)
        .eq("user_id", userId)
        .eq("semester_id", semesterId)
        .order("name")
    ),
    executeRead<AnalyticsReasonInput[]>(() =>
      supabase
        .from("absence_reasons")
        .select(REASON_COLUMNS)
        .eq("user_id", userId)
        .order("name")
    ),
  ]);

  if (semesterRes.error) {
    return { ok: false, error: toQueryError("semesters", semesterRes.error) };
  }
  if (coursesRes.error) {
    return { ok: false, error: toQueryError("courses", coursesRes.error) };
  }
  if (reasonsRes.error) {
    return {
      ok: false,
      error: toQueryError("absence_reasons", reasonsRes.error),
    };
  }

  if (!semesterRes.data) {
    return {
      ok: false,
      error: {
        kind: "not_found",
        source: "semesters",
        message: "The requested semester was not found or is not accessible.",
        code: "SEMESTER_NOT_FOUND",
      },
    };
  }

  const courses = coursesRes.data ?? [];
  const reasons = reasonsRes.data ?? [];
  const courseIds = Array.from(new Set(courses.map((course) => course.id)));

  // Stage 2: Skip absences query if the semester has zero courses
  if (courseIds.length === 0) {
    return {
      ok: true,
      data: {
        semesters: [semesterRes.data],
        courses: [],
        absences: [],
        reasons,
      },
    };
  }

  const absencesRes = await executeRead<AnalyticsAbsenceInput[]>(() =>
    supabase
      .from("absences")
      .select(ABSENCE_COLUMNS)
      .eq("user_id", userId)
      .in("course_id", courseIds)
      .order("date", { ascending: false })
  );

  if (absencesRes.error) {
    return { ok: false, error: toQueryError("absences", absencesRes.error) };
  }

  return {
    ok: true,
    data: {
      semesters: [semesterRes.data],
      courses,
      absences: absencesRes.data ?? [],
      reasons,
    },
  };
}
