"use client";

import AlertBanner, {
  type AlertBannerVariant,
} from "@/app/components/ui/AlertBanner";
import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import {
  ArrowLeftIcon,
  BookOpenIcon,
  CalendarIcon,
  DownloadIcon,
  PencilIcon,
  PlusIcon,
  XIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import { SemesterSkeleton, Skeleton } from "@/app/components/ui/Skeletons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import { jsPDF } from "jspdf";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { TimetableCourse, TimetableEntry } from "./timetable-types";
import { findExistingTimetableConflicts } from "./timetable-conflicts";
import TimetableForm, {
  type TimetableDaySchedule,
} from "./TimetableForm";
import TimetableGrid from "./TimetableGrid";

type Semester = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  is_active: boolean;
};

type Course = {
  id: string;
  name: string;
  code: string;
  instructor: string | null;
  max_absences: number;
};

type Absence = {
  id: string;
  course_id: string;
};

function createTimetableEntryId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }

  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }

  throw new Error("Secure random UUID generation is unavailable.");
}

function extractTimetableErrorInfo(err: unknown): {
  name: string;
  code: string;
  status?: number;
  message: string;
} {
  if (!err || typeof err !== "object") {
    return {
      name: "",
      code: "",
      message: typeof err === "string" ? err : "",
    };
  }

  const record = err as Record<string, unknown>;
  return {
    name: typeof record.name === "string" ? record.name : "",
    code: typeof record.code === "string" ? record.code : "",
    status: typeof record.status === "number" ? record.status : undefined,
    message: typeof record.message === "string" ? record.message : "",
  };
}

function isAmbiguousTimetableNetworkError(err: unknown): boolean {
  const info = extractTimetableErrorInfo(err);
  const name = info.name.toLowerCase();
  const code = info.code.toLowerCase();
  const msg = info.message.toLowerCase();

  return (
    name.includes("retryablefetch") ||
    (name === "typeerror" && msg.includes("fetch")) ||
    code === "request_timeout" ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    msg.includes("fetch failed") ||
    info.status === 0 ||
    (typeof info.status === "number" && info.status >= 500 && info.status < 600)
  );
}

function validateTimetableSchedules(
  schedules: TimetableDaySchedule[]
): string | null {
  if (schedules.length === 0) {
    return "Please select at least one day.";
  }

  const seenDays = new Set<number>();

  for (const schedule of schedules) {
    if (!Number.isInteger(schedule.day) || schedule.day < 1 || schedule.day > 6) {
      return "Please select valid class days from Monday to Saturday.";
    }

    if (seenDays.has(schedule.day)) {
      return "Duplicate day entries found in the schedule form.";
    }
    seenDays.add(schedule.day);

    if (!schedule.startTime || !schedule.endTime) {
      return "Please provide valid start and end times for all selected days.";
    }

    if (schedule.endTime <= schedule.startTime) {
      return "End time must be later than start time for every selected day.";
    }
  }

  return null;
}

type PendingTimetableRowPayload = {
  id: string;
  user_id: string;
  semester_id: string;
  course_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue: string | null;
  notes: string | null;
};

type PendingTimetableSnapshot = {
  semester_id: string;
  course_id: string;
  day_of_week: number;
  start_time: string;
  end_time: string;
  venue: string | null;
  notes: string | null;
};

type PendingTimetableOperation = {
  operationId: string;
  userId: string;
  semesterId: string;
  mode: "create" | "edit";
  editingEntryId: string | null;
  originalSnapshot: PendingTimetableSnapshot | null;
  primaryRow: PendingTimetableRowPayload | null;
  extraRows: PendingTimetableRowPayload[];
  createdAt: number;
};

function getPendingOpStorageKey(userId: string): string {
  return `academic-pending-timetable-op:${userId}`;
}

function persistPendingTimetableOp(op: PendingTimetableOperation): boolean {
  let serialized = "";
  try {
    serialized = JSON.stringify(op);
  } catch {
    return false;
  }

  let persisted = false;

  try {
    window.localStorage.setItem(getPendingOpStorageKey(op.userId), serialized);
    persisted = true;
  } catch {
    // Storage unavailable or quota exceeded; fall back cleanly.
  }

  try {
    window.sessionStorage.setItem(getPendingOpStorageKey(op.userId), serialized);
    persisted = true;
  } catch {
    // Session storage unavailable or quota exceeded.
  }

  return persisted;
}

function isValidPendingRowPayload(
  value: unknown
): value is PendingTimetableRowPayload {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const r = value as Record<string, unknown>;
  return (
    typeof r.id === "string" &&
    r.id.length > 0 &&
    typeof r.user_id === "string" &&
    typeof r.semester_id === "string" &&
    typeof r.course_id === "string" &&
    typeof r.day_of_week === "number" &&
    typeof r.start_time === "string" &&
    typeof r.end_time === "string"
  );
}

function parsePendingTimetableOp(
  raw: string | null,
  userId: string,
  semesterId: string
): PendingTimetableOperation | null {
  if (!raw) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const op = parsed as Record<string, unknown>;
    if (
      typeof op.operationId !== "string" ||
      op.userId !== userId ||
      op.semesterId !== semesterId ||
      (op.mode !== "create" && op.mode !== "edit") ||
      !Array.isArray(op.extraRows) ||
      !op.extraRows.every(isValidPendingRowPayload)
    ) {
      return null;
    }

    if (op.mode === "edit") {
      if (
        typeof op.editingEntryId !== "string" ||
        !isValidPendingRowPayload(op.primaryRow)
      ) {
        return null;
      }
    }

    return parsed as PendingTimetableOperation;
  } catch {
    return null;
  }
}

function readPendingTimetableOp(
  userId: string,
  semesterId: string
): PendingTimetableOperation | null {
  const key = getPendingOpStorageKey(userId);

  try {
    const localRaw = window.localStorage.getItem(key);
    const parsedLocal = parsePendingTimetableOp(localRaw, userId, semesterId);
    if (parsedLocal) {
      return parsedLocal;
    }
  } catch {
    // Ignore storage read restrictions.
  }

  try {
    const sessionRaw = window.sessionStorage.getItem(key);
    const parsedSession = parsePendingTimetableOp(
      sessionRaw,
      userId,
      semesterId
    );
    if (parsedSession) {
      return parsedSession;
    }
  } catch {
    // Ignore session storage read restrictions.
  }

  return null;
}

function clearPendingTimetableOp(userId: string): void {
  const key = getPendingOpStorageKey(userId);

  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage restrictions.
  }

  try {
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore session storage restrictions.
  }
}

function normalizeTimeHHMM(value: string): string {
  return value.slice(0, 5);
}

function doesDbRowMatchPayload(
  dbRow: {
    course_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    venue: string | null;
    notes: string | null;
  },
  expected: {
    course_id: string;
    day_of_week: number;
    start_time: string;
    end_time: string;
    venue: string | null;
    notes: string | null;
  }
): boolean {
  return (
    dbRow.course_id === expected.course_id &&
    dbRow.day_of_week === expected.day_of_week &&
    normalizeTimeHHMM(dbRow.start_time) ===
      normalizeTimeHHMM(expected.start_time) &&
    normalizeTimeHHMM(dbRow.end_time) ===
      normalizeTimeHHMM(expected.end_time) &&
    (dbRow.venue ?? null) === (expected.venue ?? null) &&
    (dbRow.notes ?? null) === (expected.notes ?? null)
  );
}

function formatPdfTime(time: string) {
  const [hourText, minuteText] = time.slice(0, 5).split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return time;
  }

  const period = hour >= 12 ? "PM" : "AM";
  const displayHour = hour % 12 || 12;

  return `${displayHour}:${String(minute).padStart(2, "0")} ${period}`;
}

function timeToMinutes(time: string) {
  const [hour, minute] = time.slice(0, 5).split(":").map(Number);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return 0;
  }

  return hour * 60 + minute;
}

function getAcademicYear(semester: Semester) {
  if (!semester.start_date) {
    return "";
  }

  const startYear = Number(semester.start_date.slice(0, 4));

  if (!Number.isFinite(startYear)) {
    return "";
  }

  const startMonth = Number(semester.start_date.slice(5, 7));

  // Indian-style academic year: July–December belongs to
  // the academic year starting in that calendar year, while
  // January–June belongs to the academic year that started
  // in the previous calendar year.
  const academicStartYear =
    startMonth >= 7 ? startYear : startYear - 1;
  const academicEndYear = academicStartYear + 1;

  return `${academicStartYear}-${String(academicEndYear).slice(-2)}`;
}

function sanitizeFileName(value: string) {
  return value
    .replace(/[<>:"/\\|?*]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}


export default function SemesterPage() {
  const supabase = useMemo(() => createClient(), []);

  const [semester, setSemester] = useState<Semester | null>(null);
  const [semesters, setSemesters] = useState<Semester[]>([]);
  const [selectedSemester, setSelectedSemester] = useState<Semester | null>(
    null
  );
  const [activeCourses, setActiveCourses] = useState<Course[]>([]);
  const [selectedCourses, setSelectedCourses] = useState<Course[]>([]);
  const [selectedAbsences, setSelectedAbsences] = useState<Absence[]>([]);

  const [timetableEntries, setTimetableEntries] = useState<TimetableEntry[]>(
    []
  );
  const [timetableCourses, setTimetableCourses] = useState<TimetableCourse[]>(
    []
  );
  const [timetableLoading, setTimetableLoading] = useState(false);

  const [showTimetableForm, setShowTimetableForm] = useState(false);
  const [editingTimetableEntry, setEditingTimetableEntry] =
    useState<TimetableEntry | null>(null);

  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [message, setMessage] = useState("");
  const [messageVariant, setMessageVariant] =
    useState<AlertBannerVariant>("info");
  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState(false);

  const [activatingId, setActivatingId] = useState<string | null>(null);
  const [endDialogOpen, setEndDialogOpen] = useState(false);
  const [semesterToActivate, setSemesterToActivate] = useState<Semester | null>(
    null
  );
  const [timetableEntryToDelete, setTimetableEntryToDelete] =
    useState<TimetableEntry | null>(null);
  const [deletingTimetableId, setDeletingTimetableId] = useState<string | null>(
    null
  );
  const [pendingOperation, setPendingOperation] =
    useState<PendingTimetableOperation | null>(null);
  const [pendingStorageAvailable, setPendingStorageAvailable] = useState(true);
  const [reconcilingPending, setReconcilingPending] = useState(false);

  function showMessage(text: string, variant: AlertBannerVariant) {
    setMessageVariant(variant);
    setMessage(text);
  }

  // =========================================================
  // LOAD TIMETABLE & ACTIVE COURSES
  // =========================================================

  const loadActiveCourses = useCallback(
    async (semesterId: string, userId: string) => {
      const { data: activeCourseData, error: activeCourseError } =
        await supabase
          .from("courses")
          .select("id, name, code, instructor, max_absences")
          .eq("user_id", userId)
          .eq("semester_id", semesterId)
          .order("name");

      if (activeCourseError) {
        showMessage(
          `Failed to load current semester courses: ${activeCourseError.message}`,
          "error"
        );
        setActiveCourses([]);
        return false;
      }

      setActiveCourses(activeCourseData ?? []);
      return true;
    },
    [supabase]
  );

  const loadTimetable = useCallback(
    async (semesterId: string) => {
      setTimetableLoading(true);

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          return;
        }

        const { data, error } = await supabase
          .from("timetable_entries")
          .select(
            `
          id,
          user_id,
          semester_id,
          course_id,
          day_of_week,
          start_time,
          end_time,
          venue,
          notes,
          created_at,
          courses (
            id,
            name,
            code,
            instructor
          )
        `
          )
          .eq("user_id", user.id)
          .eq("semester_id", semesterId)
          .order("day_of_week")
          .order("start_time");

        if (error) {
          showMessage(`Failed to load timetable: ${error.message}`, "error");
          return;
        }

        const entries: TimetableEntry[] = [];
        const courses: TimetableCourse[] = [];

        for (const item of data ?? []) {
          const course = item.courses as
            | TimetableCourse
            | TimetableCourse[]
            | null;

          const normalizedCourse = Array.isArray(course) ? course[0] : course;

          entries.push({
            id: item.id,
            user_id: item.user_id,
            semester_id: item.semester_id,
            course_id: item.course_id,
            day_of_week: item.day_of_week,
            start_time: item.start_time,
            end_time: item.end_time,
            venue: item.venue,
            notes: item.notes,
            created_at: item.created_at,
          });

          if (
            normalizedCourse &&
            !courses.some((existing) => existing.id === normalizedCourse.id)
          ) {
            courses.push(normalizedCourse);
          }
        }

        setTimetableEntries(entries);
        setTimetableCourses(courses);
      } finally {
        setTimetableLoading(false);
      }
    },
    [supabase]
  );

  const reconcileCommittedTimetableIds = useCallback(
    async (
      semesterId: string,
      userId: string,
      ids: string[]
    ): Promise<{ ok: true; existingIds: Set<string> } | { ok: false }> => {
      if (ids.length === 0) {
        return { ok: true, existingIds: new Set() };
      }

      try {
        const { data, error } = await supabase
          .from("timetable_entries")
          .select("id")
          .eq("user_id", userId)
          .eq("semester_id", semesterId)
          .in("id", ids);

        if (error) {
          return { ok: false };
        }

        return {
          ok: true,
          existingIds: new Set((data ?? []).map((row) => row.id)),
        };
      } catch {
        return { ok: false };
      }
    },
    [supabase]
  );

  const reconcilePendingOperation = useCallback(
    async (
      op: PendingTimetableOperation,
      trigger: "auto" | "manual"
    ): Promise<
      "resolved_committed" | "resolved_absent" | "partial" | "offline"
    > => {
      setReconcilingPending(true);

      try {
        const extraIds = op.extraRows.map((row) => row.id);
        const extraCheck = await reconcileCommittedTimetableIds(
          op.semesterId,
          op.userId,
          extraIds
        );

        if (!extraCheck.ok) {
          if (trigger === "manual") {
            showMessage(
              "Still unable to reach the server to verify your pending timetable save. Please check your connection and try again.",
              "error"
            );
          }
          return "offline";
        }

        if (op.mode === "create") {
          if (extraIds.every((id) => extraCheck.existingIds.has(id))) {
            clearPendingTimetableOp(op.userId);
            setPendingOperation(null);
            setShowTimetableForm(false);
            setEditingTimetableEntry(null);
            await loadTimetable(op.semesterId);
            showMessage(
              "Your previously interrupted timetable save was verified on the server and synced.",
              "success"
            );
            return "resolved_committed";
          }

          if (extraCheck.existingIds.size === 0) {
            clearPendingTimetableOp(op.userId);
            setPendingOperation(null);
            if (trigger === "manual") {
              showMessage(
                "Verified with server: the previous timetable save was not committed. No duplicate classes exist.",
                "info"
              );
            }
            return "resolved_absent";
          }

          await loadTimetable(op.semesterId);
          showMessage(
            "Some classes from your interrupted save are already on the server. Click Retry pending save to sync all days cleanly.",
            "error"
          );
          return "partial";
        }

        // Edit mode reconciliation
        if (!op.editingEntryId) {
          clearPendingTimetableOp(op.userId);
          setPendingOperation(null);
          return "resolved_absent";
        }

        const { data: primaryDbRow, error: primaryReadError } = await supabase
          .from("timetable_entries")
          .select(
            "id, semester_id, course_id, day_of_week, start_time, end_time, venue, notes"
          )
          .eq("id", op.editingEntryId)
          .eq("user_id", op.userId)
          .eq("semester_id", op.semesterId)
          .maybeSingle();

        if (primaryReadError) {
          if (trigger === "manual") {
            showMessage(
              "Still unable to verify your edited timetable class on the server. Please try again.",
              "error"
            );
          }
          return "offline";
        }

        if (!primaryDbRow) {
          if (extraCheck.existingIds.size === 0) {
            clearPendingTimetableOp(op.userId);
            setPendingOperation(null);
            setShowTimetableForm(false);
            setEditingTimetableEntry(null);
            await loadTimetable(op.semesterId);
            showMessage(
              "The edited timetable class no longer exists on the server.",
              "error"
            );
            return "resolved_absent";
          }

          await loadTimetable(op.semesterId);
          showMessage(
            "The original timetable class was deleted while extra days exist. Please review your timetable.",
            "error"
          );
          return "partial";
        }

        const primaryMatchesTarget = op.primaryRow
          ? doesDbRowMatchPayload(primaryDbRow, op.primaryRow)
          : false;
        const primaryMatchesOriginal = op.originalSnapshot
          ? doesDbRowMatchPayload(primaryDbRow, op.originalSnapshot)
          : false;
        const allExtrasExist =
          extraIds.length === 0 ||
          extraIds.every((id) => extraCheck.existingIds.has(id));

        if (primaryMatchesTarget && allExtrasExist) {
          clearPendingTimetableOp(op.userId);
          setPendingOperation(null);
          setShowTimetableForm(false);
          setEditingTimetableEntry(null);
          await loadTimetable(op.semesterId);
          showMessage(
            "Your previously interrupted timetable update was verified on the server and synced.",
            "success"
          );
          return "resolved_committed";
        }

        if (primaryMatchesOriginal && extraCheck.existingIds.size === 0) {
          clearPendingTimetableOp(op.userId);
          setPendingOperation(null);
          if (trigger === "manual") {
            showMessage(
              "Verified with server: your previous edit did not take effect. You can safely retry saving.",
              "info"
            );
          }
          return "resolved_absent";
        }

        await loadTimetable(op.semesterId);
        showMessage(
          "Your timetable edit is partially saved on the server. Click Retry pending save to finish or Restore original class to revert.",
          "error"
        );
        return "partial";
      } catch {
        if (trigger === "manual") {
          showMessage(
            "Unable to verify your pending timetable save due to a connection error. Please try again.",
            "error"
          );
        }
        return "offline";
      } finally {
        setReconcilingPending(false);
      }
    },
    [supabase, loadTimetable, reconcileCommittedTimetableIds]
  );

  // =========================================================
  // LOAD ALL SEMESTERS
  // =========================================================

  const loadSemesters = useCallback(
    async (preserveMessage = false) => {
      if (!preserveMessage) {
        setMessage("");
      }

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      const { data, error } = await supabase
        .from("semesters")
        .select("id, name, start_date, end_date, is_active")
        .eq("user_id", user.id)
        .order("start_date", {
          ascending: false,
          nullsFirst: false,
        });

      if (error) {
        showMessage(error.message, "error");
        return;
      }

      const semesterList = data ?? [];
      setSemesters(semesterList);

      const activeSemester =
        semesterList.find((item) => item.is_active) ?? null;

      setSemester(activeSemester);

      if (activeSemester) {
        const storedPendingOp = readPendingTimetableOp(
          user.id,
          activeSemester.id
        );

        let loadNeeded = true;
        if (storedPendingOp) {
          setPendingOperation(storedPendingOp);
          const reconOutcome = await reconcilePendingOperation(
            storedPendingOp,
            "auto"
          );
          if (
            reconOutcome === "resolved_committed" ||
            reconOutcome === "partial"
          ) {
            loadNeeded = false;
          }
        } else {
          setPendingOperation(null);
        }

        if (loadNeeded) {
          await loadTimetable(activeSemester.id);
        }
        await loadActiveCourses(activeSemester.id, user.id);
      } else {
        setPendingOperation(null);
        setTimetableEntries([]);
        setTimetableCourses([]);
        setActiveCourses([]);
      }
    } finally {
      setInitialLoading(false);
    }
  }, [supabase, loadTimetable, loadActiveCourses, reconcilePendingOperation]);

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadSemesters();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadSemesters]);

  useEffect(() => {
    if (!pendingOperation) {
      return;
    }

    function handleOnline() {
      if (pendingOperation) {
        void reconcilePendingOperation(pendingOperation, "auto");
      }
    }

    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("online", handleOnline);
    };
  }, [pendingOperation, reconcilePendingOperation]);

  // =========================================================
  // TIMETABLE CRUD
  // =========================================================

  async function executePendingCreateOp(op: PendingTimetableOperation) {
    const batchIds = op.extraRows.map((row) => row.id);

    try {
      const { data, error } = await supabase
        .from("timetable_entries")
        .upsert(op.extraRows, { onConflict: "id" })
        .select("id");

      if (error) {
        if (isAmbiguousTimetableNetworkError(error)) {
          const outcome = await reconcilePendingOperation(op, "manual");
          if (outcome === "offline") {
            showMessage(
              pendingStorageAvailable
                ? "Unable to confirm whether your timetable classes were saved due to a connection error. Your pending operation is locked and saved locally so retrying cannot create duplicates."
                : "Unable to confirm whether your timetable classes were saved due to a connection error, and browser storage is unavailable. Keep this tab open and retry when connected to reconcile safely without duplicates.",
              "error"
            );
          }
          return outcome === "resolved_committed";
        }

        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
        showMessage(`Failed to add timetable entries: ${error.message}`, "error");
        return false;
      }

      if (!data || data.length !== op.extraRows.length) {
        await loadTimetable(op.semesterId);
        showMessage(
          "Not all timetable classes were confirmed saved. Please retry pending save to sync cleanly.",
          "error"
        );
        return false;
      }

      clearPendingTimetableOp(op.userId);
      setPendingOperation(null);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);
      await loadTimetable(op.semesterId);
      showMessage("Class added to timetable successfully.", "success");
      return true;
    } catch (caughtError) {
      if (isAmbiguousTimetableNetworkError(caughtError)) {
        const outcome = await reconcilePendingOperation(op, "manual");
        if (outcome === "offline") {
          showMessage(
            pendingStorageAvailable
              ? "Unable to confirm whether your timetable classes were saved due to a connection error. Your pending operation is locked and saved locally so retrying cannot create duplicates."
              : "Unable to confirm whether your timetable classes were saved due to a connection error, and browser storage is unavailable. Keep this tab open and retry when connected to reconcile safely without duplicates.",
            "error"
          );
        }
        return outcome === "resolved_committed";
      }

      const info = extractTimetableErrorInfo(caughtError);
      const recon = await reconcileCommittedTimetableIds(
        op.semesterId,
        op.userId,
        batchIds
      );
      if (recon.ok && recon.existingIds.size === 0) {
        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
      }
      showMessage(
        `Failed to add timetable entries: ${info.message || "Unexpected error."}`,
        "error"
      );
      return false;
    }
  }

  async function executePendingEditOp(op: PendingTimetableOperation) {
    if (!op.editingEntryId || !op.primaryRow) {
      clearPendingTimetableOp(op.userId);
      setPendingOperation(null);
      return false;
    }

    // Step 1: Update existing row ID cleanly and verify row exists.
    try {
      const { data: updatedRow, error: updateError } = await supabase
        .from("timetable_entries")
        .update({
          semester_id: op.primaryRow.semester_id,
          course_id: op.primaryRow.course_id,
          day_of_week: op.primaryRow.day_of_week,
          start_time: op.primaryRow.start_time,
          end_time: op.primaryRow.end_time,
          venue: op.primaryRow.venue,
          notes: op.primaryRow.notes,
        })
        .eq("id", op.editingEntryId)
        .eq("user_id", op.userId)
        .eq("semester_id", op.semesterId)
        .select("id")
        .maybeSingle();

      if (updateError) {
        if (isAmbiguousTimetableNetworkError(updateError)) {
          const outcome = await reconcilePendingOperation(op, "manual");
          return outcome === "resolved_committed";
        }

        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
        showMessage(
          `Failed to update timetable entry: ${updateError.message}`,
          "error"
        );
        return false;
      }

      if (!updatedRow) {
        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
        setShowTimetableForm(false);
        setEditingTimetableEntry(null);
        await loadTimetable(op.semesterId);
        showMessage(
          "This timetable class no longer exists and could not be updated.",
          "error"
        );
        return false;
      }
    } catch (caughtError) {
      if (isAmbiguousTimetableNetworkError(caughtError)) {
        const outcome = await reconcilePendingOperation(op, "manual");
        return outcome === "resolved_committed";
      }

      const info = extractTimetableErrorInfo(caughtError);
      showMessage(
        `Failed to update timetable entry: ${info.message || "Unexpected error."}`,
        "error"
      );
      return false;
    }

    if (op.extraRows.length === 0) {
      clearPendingTimetableOp(op.userId);
      setPendingOperation(null);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);
      await loadTimetable(op.semesterId);
      showMessage("Timetable class updated successfully.", "success");
      return true;
    }

    // Step 2: Atomically upsert extra days using persisted client UUIDs.
    const extraIds = op.extraRows.map((row) => row.id);
    let step2FailureMessage = "";
    let step2Ambiguous = false;

    try {
      const { data: extraData, error: extraError } = await supabase
        .from("timetable_entries")
        .upsert(op.extraRows, { onConflict: "id" })
        .select("id");

      if (!extraError && extraData && extraData.length === op.extraRows.length) {
        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
        setShowTimetableForm(false);
        setEditingTimetableEntry(null);
        await loadTimetable(op.semesterId);
        showMessage("Timetable class updated successfully.", "success");
        return true;
      }

      if (extraError) {
        step2Ambiguous = isAmbiguousTimetableNetworkError(extraError);
        step2FailureMessage = extraError.message;
      } else {
        step2FailureMessage =
          "Not all additional class days were confirmed saved.";
      }
    } catch (caughtError) {
      step2Ambiguous = isAmbiguousTimetableNetworkError(caughtError);
      const info = extractTimetableErrorInfo(caughtError);
      step2FailureMessage = info.message || "Connection error.";
    }

    if (step2Ambiguous) {
      const recon = await reconcileCommittedTimetableIds(
        op.semesterId,
        op.userId,
        extraIds
      );

      if (!recon.ok) {
        showMessage(
          pendingStorageAvailable
            ? "Your primary class slot may have been updated, and the connection dropped before confirming the additional day(s). Your pending operation stays locked and saved so retrying reconciles cleanly without duplicates."
            : "Your primary class slot may have been updated, and the connection dropped before confirming the additional day(s), while browser storage is unavailable. Keep this tab open and retry when connected.",
          "error"
        );
        return false;
      }

      if (extraIds.every((id) => recon.existingIds.has(id))) {
        clearPendingTimetableOp(op.userId);
        setPendingOperation(null);
        setShowTimetableForm(false);
        setEditingTimetableEntry(null);
        await loadTimetable(op.semesterId);
        showMessage("Timetable class updated successfully.", "success");
        return true;
      }

      if (recon.existingIds.size > 0) {
        await loadTimetable(op.semesterId);
        showMessage(
          "Your primary class was updated and some additional day(s) are saved. Retry pending save to finish syncing cleanly.",
          "error"
        );
        return false;
      }
    }

    // Step 3: Compensating rollback — only executed when Step 2 is verified to have committed 0 extra rows.
    if (!op.originalSnapshot) {
      await loadTimetable(op.semesterId);
      return false;
    }

    try {
      const { data: rollbackData, error: rollbackError } = await supabase
        .from("timetable_entries")
        .update(op.originalSnapshot)
        .eq("id", op.editingEntryId)
        .eq("user_id", op.userId)
        .eq("semester_id", op.semesterId)
        .select("id")
        .maybeSingle();

      await loadTimetable(op.semesterId);

      if (rollbackError || !rollbackData) {
        showMessage(
          `Your original class slot was updated, but adding the extra day(s) failed (${step2FailureMessage}) and automatic rollback could not restore the prior slot. Use Retry pending save or Restore original class.`,
          "error"
        );
        return false;
      }

      clearPendingTimetableOp(op.userId);
      setPendingOperation(null);
      showMessage(
        `Could not add the extra day(s): ${step2FailureMessage}. Your original class schedule was restored unchanged.`,
        "error"
      );
      return false;
    } catch {
      showMessage(
        `Your original class slot was updated, but adding the extra day(s) failed (${step2FailureMessage}) and automatic rollback did not complete due to a connection error. Your pending operation remains saved for retry or restoration.`,
        "error"
      );
      return false;
    }
  }

  async function retryPendingOperation(op: PendingTimetableOperation) {
    if (reconcilingPending) {
      return false;
    }

    setReconcilingPending(true);
    setMessage("");

    try {
      if (op.mode === "create") {
        return await executePendingCreateOp(op);
      }

      return await executePendingEditOp(op);
    } finally {
      setReconcilingPending(false);
    }
  }

  async function restoreOriginalFromPendingEdit(op: PendingTimetableOperation) {
    if (
      reconcilingPending ||
      op.mode !== "edit" ||
      !op.editingEntryId ||
      !op.originalSnapshot
    ) {
      return;
    }

    setReconcilingPending(true);
    setMessage("");

    try {
      const extraIds = op.extraRows.map((row) => row.id);
      const recon = await reconcileCommittedTimetableIds(
        op.semesterId,
        op.userId,
        extraIds
      );

      if (!recon.ok) {
        showMessage(
          "Still unable to verify extra day slots on the server before restoring. Check your connection and try again.",
          "error"
        );
        return;
      }

      if (recon.existingIds.size > 0) {
        await loadTimetable(op.semesterId);
        showMessage(
          "Additional class day(s) already committed on the server. Click Retry pending save to finish syncing without duplicates.",
          "error"
        );
        return;
      }

      const { data: rollbackData, error: rollbackError } = await supabase
        .from("timetable_entries")
        .update(op.originalSnapshot)
        .eq("id", op.editingEntryId)
        .eq("user_id", op.userId)
        .eq("semester_id", op.semesterId)
        .select("id")
        .maybeSingle();

      if (rollbackError || !rollbackData) {
        showMessage(
          rollbackError
            ? `Failed to restore original class: ${rollbackError.message}`
            : "Original class row no longer exists.",
          "error"
        );
        return;
      }

      clearPendingTimetableOp(op.userId);
      setPendingOperation(null);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);
      await loadTimetable(op.semesterId);
      showMessage("Original class schedule restored unchanged.", "success");
    } catch {
      showMessage(
        "Unable to restore the original class schedule due to a connection error. Please try again.",
        "error"
      );
    } finally {
      setReconcilingPending(false);
    }
  }

  async function handleAddTimetable(
    courseId: string,
    schedules: TimetableDaySchedule[],
    notes: string
  ) {
    if (!semester) {
      showMessage("No active semester found.", "error");
      return false;
    }

    if (pendingOperation) {
      return await retryPendingOperation(pendingOperation);
    }

    const scheduleError = validateTimetableSchedules(schedules);
    if (scheduleError) {
      showMessage(scheduleError, "error");
      return false;
    }

    setMessage("");

    let userId: string | null = null;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        showMessage("You are not logged in.", "error");
        return false;
      }

      userId = user.id;
    } catch {
      showMessage(
        "Unable to verify your session due to a connection error. Please try again.",
        "error"
      );
      return false;
    }

    const trimmedNotes = notes.trim() || null;
    const rowsToInsert: PendingTimetableRowPayload[] = schedules.map(
      (schedule) => ({
        id: schedule.clientId || createTimetableEntryId(),
        user_id: userId,
        semester_id: semester.id,
        course_id: courseId,
        day_of_week: schedule.day,
        start_time: schedule.startTime,
        end_time: schedule.endTime,
        venue: schedule.venue.trim() || null,
        notes: trimmedNotes,
      })
    );

    const newOp: PendingTimetableOperation = {
      operationId: createTimetableEntryId(),
      userId,
      semesterId: semester.id,
      mode: "create",
      editingEntryId: null,
      originalSnapshot: null,
      primaryRow: null,
      extraRows: rowsToInsert,
      createdAt: Date.now(),
    };

    const persisted = persistPendingTimetableOp(newOp);
    setPendingStorageAvailable(persisted);
    setPendingOperation(newOp);

    return await executePendingCreateOp(newOp);
  }

  function getDayName(day: number) {
    const names: Record<number, string> = {
      1: "Monday",
      2: "Tuesday",
      3: "Wednesday",
      4: "Thursday",
      5: "Friday",
      6: "Saturday",
    };

    return names[day] ?? "selected day";
  }

  function handleEditTimetable(entry: TimetableEntry) {
    if (pendingOperation) {
      showMessage(
        "Please reconcile or retry your unresolved timetable save before editing another class.",
        "error"
      );
      return;
    }

    setEditingTimetableEntry(entry);
    setShowTimetableForm(true);
    setMessage("");
  }

  function handleCancelTimetableForm() {
    if (pendingOperation) {
      showMessage(
        "Cannot dismiss the form while a timetable save is unresolved. Please check server status or retry saving.",
        "error"
      );
      return;
    }

    setShowTimetableForm(false);
    setEditingTimetableEntry(null);
  }

  async function handleTimetableSubmit(
    courseId: string,
    schedules: TimetableDaySchedule[],
    notes: string
  ) {
    if (!semester) {
      showMessage("No active semester found.", "error");
      return false;
    }

    if (pendingOperation) {
      return await retryPendingOperation(pendingOperation);
    }

    const scheduleError = validateTimetableSchedules(schedules);
    if (scheduleError) {
      showMessage(scheduleError, "error");
      return false;
    }

    setMessage("");

    if (!editingTimetableEntry) {
      return await handleAddTimetable(courseId, schedules, notes);
    }

    const targetEntry = editingTimetableEntry;
    const primarySchedule =
      schedules.find((item) => item.clientId === targetEntry.id) ?? schedules[0];
    const extraSchedules = schedules.filter((item) => item !== primarySchedule);

    let userId: string | null = null;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        showMessage("You are not logged in.", "error");
        return false;
      }

      userId = user.id;
    } catch {
      showMessage(
        "Unable to verify your session due to a connection error. Please try again.",
        "error"
      );
      return false;
    }

    const trimmedNotes = notes.trim() || null;
    const originalSnapshot: PendingTimetableSnapshot = {
      semester_id: targetEntry.semester_id,
      course_id: targetEntry.course_id,
      day_of_week: targetEntry.day_of_week,
      start_time: targetEntry.start_time,
      end_time: targetEntry.end_time,
      venue: targetEntry.venue,
      notes: targetEntry.notes,
    };
    const primaryRow: PendingTimetableRowPayload = {
      id: targetEntry.id,
      user_id: userId,
      semester_id: semester.id,
      course_id: courseId,
      day_of_week: primarySchedule.day,
      start_time: primarySchedule.startTime,
      end_time: primarySchedule.endTime,
      venue: primarySchedule.venue.trim() || null,
      notes: trimmedNotes,
    };
    const extraRows: PendingTimetableRowPayload[] = extraSchedules.map(
      (schedule) => ({
        id: schedule.clientId || createTimetableEntryId(),
        user_id: userId,
        semester_id: semester.id,
        course_id: courseId,
        day_of_week: schedule.day,
        start_time: schedule.startTime,
        end_time: schedule.endTime,
        venue: schedule.venue.trim() || null,
        notes: trimmedNotes,
      })
    );

    const newOp: PendingTimetableOperation = {
      operationId: createTimetableEntryId(),
      userId,
      semesterId: semester.id,
      mode: "edit",
      editingEntryId: targetEntry.id,
      originalSnapshot,
      primaryRow,
      extraRows,
      createdAt: Date.now(),
    };

    const persisted = persistPendingTimetableOp(newOp);
    setPendingStorageAvailable(persisted);
    setPendingOperation(newOp);

    return await executePendingEditOp(newOp);
  }

  function requestDeleteTimetable(entry: TimetableEntry) {
    if (!semester) {
      showMessage("No active semester found.", "error");
      return;
    }

    if (pendingOperation) {
      showMessage(
        "Please reconcile or retry your unresolved timetable save before deleting classes.",
        "error"
      );
      return;
    }

    setTimetableEntryToDelete(entry);
  }

  async function confirmDeleteTimetable() {
    if (!timetableEntryToDelete || deletingTimetableId !== null) {
      return;
    }

    if (!semester) {
      showMessage("No active semester found.", "error");
      setTimetableEntryToDelete(null);
      return;
    }

    const entry = timetableEntryToDelete;
    setDeletingTimetableId(entry.id);
    setMessage("");

    try {
      const success = await deleteTimetableEntry(entry.id, semester.id);

      if (success) {
        if (editingTimetableEntry?.id === entry.id) {
          setShowTimetableForm(false);
          setEditingTimetableEntry(null);
        }

        showMessage("Timetable class deleted successfully.", "success");
      }
    } finally {
      setDeletingTimetableId(null);
      setTimetableEntryToDelete(null);
    }
  }

  async function deleteTimetableEntry(entryId: string, semesterId: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      showMessage("You are not logged in.", "error");
      return false;
    }

    const { error } = await supabase
      .from("timetable_entries")
      .delete()
      .eq("id", entryId)
      .eq("user_id", user.id);

    if (error) {
      showMessage(
        `Failed to delete timetable entry: ${error.message}`,
        "error"
      );
      return false;
    }

    await loadTimetable(semesterId);
    return true;
  }

  // =========================================================
  // VALIDATE DATES
  // =========================================================

  function validateDates() {
    if (startDate && endDate && endDate < startDate) {
      showMessage("End date cannot be before the start date.", "error");
      return false;
    }

    return true;
  }

  // =========================================================
  // START EDIT
  // =========================================================

  function handleStartEdit() {
    if (!semester) return;

    setName(semester.name);
    setStartDate(semester.start_date || "");
    setEndDate(semester.end_date || "");

    setMessage("");
    setEditing(true);
    setCreating(false);
    setViewing(false);
  }

  // =========================================================
  // CANCEL EDIT
  // =========================================================

  function handleCancelEdit() {
    setEditing(false);
    setName("");
    setStartDate("");
    setEndDate("");
    setMessage("");
  }

  // =========================================================
  // UPDATE SEMESTER
  // =========================================================

  async function handleUpdateSemester(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!semester || loading || activatingId !== null) return;

    if (!name.trim()) {
      showMessage("Semester name cannot be empty.", "error");
      return;
    }

    if (!validateDates()) {
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      const { data, error } = await supabase
        .from("semesters")
        .update({
          name: name.trim(),
          start_date: startDate || null,
          end_date: endDate || null,
        })
        .eq("id", semester.id)
        .eq("user_id", user.id)
        .select("id, name, start_date, end_date, is_active")
        .single();

      if (error) {
        showMessage(`Failed to update semester: ${error.message}`, "error");
        return;
      }

      setSemester(data);
      setSemesters((current) =>
        current.map((item) => (item.id === data.id ? data : item))
      );

      setName("");
      setStartDate("");
      setEndDate("");
      setEditing(false);

      showMessage("Semester updated successfully!", "success");
    } finally {
      setLoading(false);
    }
  }

  // =========================================================
  // END ACTIVE SEMESTER
  // =========================================================

  function requestEndSemester() {
    if (!semester) return;
    if (pendingOperation) {
      showMessage(
        "Please reconcile or resolve your pending timetable save before ending the active semester.",
        "error"
      );
      return;
    }
    setEndDialogOpen(true);
  }

  async function confirmEndSemester() {
    if (loading || activatingId !== null) {
      return;
    }

    if (pendingOperation) {
      setEndDialogOpen(false);
      showMessage(
        "Please reconcile or resolve your pending timetable save before ending the active semester.",
        "error"
      );
      return;
    }

    if (!semester) {
      setEndDialogOpen(false);
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      const { error } = await supabase
        .from("semesters")
        .update({
          is_active: false,
        })
        .eq("id", semester.id)
        .eq("user_id", user.id);

      if (error) {
        showMessage(`Failed to end semester: ${error.message}`, "error");
        return;
      }

      const endedSemester = {
        ...semester,
        is_active: false,
      };

      setSemester(null);
      setTimetableEntries([]);
      setTimetableCourses([]);
      setActiveCourses([]);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);

      setSemesters((current) =>
        current.map((item) => (item.id === semester.id ? endedSemester : item))
      );

      setEditing(false);
      setCreating(false);

      setName("");
      setStartDate("");
      setEndDate("");

      showMessage(
        `${semester.name} has been ended. Your historical data is preserved.`,
        "success"
      );
    } finally {
      setLoading(false);
      setEndDialogOpen(false);
    }
  }

  // =========================================================
  // START CREATE
  // =========================================================

  function handleStartCreating() {
    setName("");
    setStartDate("");
    setEndDate("");

    setMessage("");
    setCreating(true);
    setEditing(false);
    setViewing(false);
  }

  // =========================================================
  // CANCEL CREATE
  // =========================================================

  function handleCancelCreating() {
    setCreating(false);
    setName("");
    setStartDate("");
    setEndDate("");
    setMessage("");
  }

  // =========================================================
  // CREATE NEW SEMESTER
  // =========================================================

  async function handleCreateSemester(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading || activatingId !== null) {
      return;
    }

    if (!name.trim()) {
      showMessage("Semester name cannot be empty.", "error");
      return;
    }

    if (!validateDates()) {
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      // Safety check: do not create another active semester.
      const { data: activeSemester, error: activeError } = await supabase
        .from("semesters")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (activeError) {
        showMessage(
          `Unable to check active semester: ${activeError.message}`,
          "error"
        );
        return;
      }

      if (activeSemester) {
        showMessage(
          "You already have an active semester. End it before creating a new one.",
          "error"
        );
        await loadSemesters();
        setCreating(false);
        return;
      }

      const { data, error } = await supabase
        .from("semesters")
        .insert({
          user_id: user.id,
          name: name.trim(),
          start_date: startDate || null,
          end_date: endDate || null,
          is_active: true,
        })
        .select("id, name, start_date, end_date, is_active")
        .single();

      if (error) {
        showMessage(`Failed to create semester: ${error.message}`, "error");
        return;
      }

      setSemester(data);
      setTimetableEntries([]);
      setTimetableCourses([]);
      setActiveCourses([]);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);

      setSemesters((current) => [data, ...current]);

      setName("");
      setStartDate("");
      setEndDate("");

      setCreating(false);
      setEditing(false);
      setViewing(false);

      showMessage("New semester created successfully!", "success");
    } finally {
      setLoading(false);
    }
  }

  // =========================================================
  // VIEW OLD SEMESTER
  // =========================================================

  async function handleViewSemester(semesterToView: Semester) {
    setLoading(true);
    setMessage("");

    setSelectedSemester(semesterToView);
    setSelectedCourses([]);
    setSelectedAbsences([]);

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setSelectedSemester(null);
        showMessage("You are not logged in.", "error");
        return;
      }

      // Load courses belonging to this semester.
      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("id, name, code, instructor, max_absences")
        .eq("user_id", user.id)
        .eq("semester_id", semesterToView.id)
        .order("name");

      if (courseError) {
        setSelectedSemester(null);
        showMessage(courseError.message, "error");
        return;
      }

      const courses = courseData ?? [];
      setSelectedCourses(courses);

      // Load absences for courses in this semester.
      if (courses.length > 0) {
        const courseIds = courses.map((course) => course.id);

        const { data: absenceData, error: absenceError } = await supabase
          .from("absences")
          .select("id, course_id")
          .eq("user_id", user.id)
          .in("course_id", courseIds);

        if (absenceError) {
          setSelectedSemester(null);
          showMessage(absenceError.message, "error");
          return;
        }

        setSelectedAbsences(absenceData ?? []);
      }

      setViewing(true);
      setEditing(false);
      setCreating(false);
    } finally {
      setLoading(false);
    }
  }

  // =========================================================
  // CLOSE SEMESTER VIEW
  // =========================================================

  function handleCloseView() {
    setViewing(false);
    setSelectedSemester(null);
    setSelectedCourses([]);
    setSelectedAbsences([]);
    setMessage("");
  }

  // =========================================================
  // ACTIVATE OLD SEMESTER
  // =========================================================

  function requestActivateSemester(target: Semester) {
    if (target.is_active) {
      return;
    }

    if (pendingOperation) {
      showMessage(
        "Please reconcile or resolve your pending timetable save before switching semesters.",
        "error"
      );
      return;
    }

    setSemesterToActivate(target);
  }

  async function confirmActivateSemester() {
    if (activatingId !== null || loading) {
      return;
    }

    if (pendingOperation) {
      setSemesterToActivate(null);
      showMessage(
        "Please reconcile or resolve your pending timetable save before switching semesters.",
        "error"
      );
      return;
    }

    if (!semesterToActivate || semesterToActivate.is_active) {
      setSemesterToActivate(null);
      return;
    }

    const target = semesterToActivate;
    setActivatingId(target.id);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      /*
       * Step 1:
       * Deactivate the currently active semester.
       */
      const { error: deactivateError } = await supabase
        .from("semesters")
        .update({
          is_active: false,
        })
        .eq("user_id", user.id)
        .eq("is_active", true);

      if (deactivateError) {
        showMessage(
          `Failed to switch semester: ${deactivateError.message}`,
          "error"
        );
        return;
      }

      /*
       * Step 2:
       * Activate the selected semester.
       */
      const { data: activatedSemester, error: activateError } = await supabase
        .from("semesters")
        .update({
          is_active: true,
        })
        .eq("id", target.id)
        .eq("user_id", user.id)
        .select("id, name, start_date, end_date, is_active")
        .single();

      if (activateError) {
        showMessage(
          `The old semester was deactivated, but the selected semester could not be activated: ${activateError.message}`,
          "error"
        );
        await loadSemesters(true);
        return;
      }

      /*
       * Update local state.
       */
      setSemesters((current) =>
        current.map((item) => {
          if (item.id === activatedSemester.id) {
            return activatedSemester;
          }

          return {
            ...item,
            is_active: false,
          };
        })
      );

      setSemester(activatedSemester);
      setShowTimetableForm(false);
      setEditingTimetableEntry(null);
      setTimetableEntries([]);
      setTimetableCourses([]);
      setActiveCourses([]);

      setViewing(false);
      setSelectedSemester(null);
      setSelectedCourses([]);
      setSelectedAbsences([]);

      await loadTimetable(activatedSemester.id);
      const coursesLoaded = await loadActiveCourses(
        activatedSemester.id,
        user.id
      );

      if (coursesLoaded) {
        showMessage(
          `${activatedSemester.name} is now the active semester.`,
          "success"
        );
      }
    } finally {
      setActivatingId(null);
      setSemesterToActivate(null);
    }
  }

  // =========================================================
  // GET ABSENCE COUNT FOR COURSE
  // =========================================================

  function getCourseAbsenceCount(courseId: string) {
    return selectedAbsences.filter((absence) => absence.course_id === courseId)
      .length;
  }

  // =========================================================
  // HISTORICAL SEMESTER SUMMARY
  // =========================================================

  function getSelectedTotalAbsences() {
    return selectedAbsences.length;
  }

  function getSelectedTotalAllowedAbsences() {
    return selectedCourses.reduce(
      (total, course) => total + course.max_absences,
      0
    );
  }

  // =========================================================
  // FORM
  // =========================================================

  function renderSemesterForm() {
    const isEditing = editing;

    return (
      <Card padding="lg" className="mx-auto max-w-xl">
        <CardHeader className="mb-6">
          <div>
            <CardTitle>
              {isEditing ? "Edit Semester" : "Create Semester"}
            </CardTitle>

            <p className="mt-1 text-sm text-muted">
              {isEditing
                ? "Update your current semester details."
                : "Create a new active semester."}
            </p>
          </div>

          <StatusBadge
            variant={isEditing ? "ongoing" : "active"}
            label={isEditing ? "Editing" : "New active semester"}
            size="sm"
          />
        </CardHeader>

        <form
          onSubmit={isEditing ? handleUpdateSemester : handleCreateSemester}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="name"
              className="mb-1.5 block text-sm font-medium text-foreground"
            >
              Semester name
            </label>

            <input
              id="name"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              placeholder="e.g. Semester 5"
              className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="startDate"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Start date
              </label>

              <input
                id="startDate"
                type="date"
                value={startDate}
                onChange={(event) => setStartDate(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
              />
            </div>

            <div>
              <label
                htmlFor="endDate"
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                End date
              </label>

              <input
                id="endDate"
                type="date"
                value={endDate}
                onChange={(event) => setEndDate(event.target.value)}
                className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2.5 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading
                ? isEditing
                  ? "Saving..."
                  : "Creating..."
                : isEditing
                  ? "Save changes"
                  : "Create semester"}
            </button>

            <button
              type="button"
              onClick={isEditing ? handleCancelEdit : handleCancelCreating}
              disabled={loading}
              className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </form>

        {message && (
          <AlertBanner
            variant={messageVariant}
            className="mt-5"
            onDismiss={() => setMessage("")}
          >
            {message}
          </AlertBanner>
        )}
      </Card>
    );
  }

  async function exportTimetableToPdf() {
    if (!semester) {
      setMessage("No active semester found.");
      return;
    }

    if (timetableEntries.length === 0) {
      setMessage("There are no timetable classes to export.");
      return;
    }

    const pdf = new jsPDF({
      orientation: "landscape",
      unit: "mm",
      format: "a4",
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const marginX = 12;
    const headerTop = 10;
    const gridTop = 34;
    const dayHeaderHeight = 9;
    const footerY = pageHeight - 7;
    const gridBottom = footerY - 6;
    const bodyTop = gridTop + dayHeaderHeight;
    const availableBodyHeight = gridBottom - bodyTop;

    const days = [
      { value: 1, label: "Monday" },
      { value: 2, label: "Tuesday" },
      { value: 3, label: "Wednesday" },
      { value: 4, label: "Thursday" },
      { value: 5, label: "Friday" },
      { value: 6, label: "Saturday" },
    ];

    const timeColumnWidth = 23;
    const contentWidth = pageWidth - marginX * 2;
    const gridBodyWidth = contentWidth - timeColumnWidth;

    const allEntries = [...timetableEntries].sort(
      (a, b) =>
        timeToMinutes(a.start_time) - timeToMinutes(b.start_time) ||
        timeToMinutes(a.end_time) - timeToMinutes(b.end_time)
    );

    const DEFAULT_START_MINUTES = 8 * 60;
    const DEFAULT_END_MINUTES = 18 * 60;

    const earliestEntry = Math.min(
      ...allEntries.map((entry) => timeToMinutes(entry.start_time))
    );

    const latestEntry = Math.max(
      ...allEntries.map((entry) => timeToMinutes(entry.end_time))
    );

    const minMinutes = Math.min(
      DEFAULT_START_MINUTES,
      Math.floor(earliestEntry / 60) * 60
    );

    const maxMinutes = Math.max(
      DEFAULT_END_MINUTES,
      Math.ceil(latestEntry / 60) * 60
    );

    const totalHours = Math.max(1, (maxMinutes - minMinutes) / 60);
    const MIN_HOUR_HEIGHT = 12.5;
    const maxHoursPerPage = Math.max(
      6,
      Math.floor(availableBodyHeight / MIN_HOUR_HEIGHT)
    );

    const pageSlices: { startMinutes: number; endMinutes: number }[] = [];
    if (totalHours <= maxHoursPerPage) {
      pageSlices.push({ startMinutes: minMinutes, endMinutes: maxMinutes });
    } else {
      for (
        let cursor = minMinutes;
        cursor < maxMinutes;
        cursor += maxHoursPerPage * 60
      ) {
        pageSlices.push({
          startMinutes: cursor,
          endMinutes: Math.min(cursor + maxHoursPerPage * 60, maxMinutes),
        });
      }
    }

    type PdfPalette = {
      fill: [number, number, number];
      accent: [number, number, number];
      title: [number, number, number];
    };

    const coursePalettes: PdfPalette[] = [
      {
        fill: [239, 246, 255],
        accent: [59, 130, 246],
        title: [30, 58, 138],
      },
      {
        fill: [236, 253, 245],
        accent: [16, 185, 129],
        title: [6, 95, 70],
      },
      {
        fill: [255, 251, 235],
        accent: [217, 119, 6],
        title: [146, 64, 14],
      },
      {
        fill: [245, 243, 255],
        accent: [124, 58, 237],
        title: [91, 33, 182],
      },
      {
        fill: [236, 254, 255],
        accent: [8, 145, 178],
        title: [21, 94, 117],
      },
      {
        fill: [255, 241, 242],
        accent: [225, 29, 72],
        title: [159, 18, 57],
      },
    ];

    const coursePaletteMap = new Map<string, PdfPalette>();
    timetableCourses.forEach((course, index) => {
      coursePaletteMap.set(
        course.id,
        coursePalettes[index % coursePalettes.length]
      );
    });

    const formatSemesterDate = (value: string | null) => {
      if (!value) {
        return "";
      }

      const parsed = new Date(`${value}T00:00:00`);
      if (Number.isNaN(parsed.getTime())) {
        return value;
      }

      return new Intl.DateTimeFormat(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      }).format(parsed);
    };

    const fitText = (value: string, maxWidth: number) => {
      const normalized = value.trim();
      if (!normalized || maxWidth <= 2) {
        return "";
      }

      if (pdf.getTextWidth(normalized) <= maxWidth) {
        return normalized;
      }

      const ellipsis = "...";
      if (pdf.getTextWidth(ellipsis) > maxWidth) {
        return "";
      }

      let low = 0;
      let high = normalized.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        const candidate = `${normalized.slice(0, mid).trimEnd()}${ellipsis}`;
        if (pdf.getTextWidth(candidate) <= maxWidth) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }

      return low > 0
        ? `${normalized.slice(0, low).trimEnd()}${ellipsis}`
        : ellipsis;
    };

    const academicYear = getAcademicYear(semester);
    const startLabel = formatSemesterDate(semester.start_date);
    const endLabel = formatSemesterDate(semester.end_date);
    const dateRange =
      startLabel && endLabel
        ? `${startLabel} – ${endLabel}`
        : startLabel || endLabel || "";

    const generatedDate = new Intl.DateTimeFormat(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date());

    // Compute per-day horizontal overlap lanes once across all classes
    const entriesByDay = new Map<number, TimetableEntry[]>();
    for (const entry of allEntries) {
      const current = entriesByDay.get(entry.day_of_week) ?? [];
      current.push(entry);
      entriesByDay.set(entry.day_of_week, current);
    }

    const laneInfo = new Map<string, { lane: number; laneCount: number }>();
    const dayMaxLanes = new Map<number, number>();

    for (const day of days) {
      const dayEntries = (entriesByDay.get(day.value) ?? []).sort(
        (a, b) =>
          timeToMinutes(a.start_time) - timeToMinutes(b.start_time) ||
          timeToMinutes(a.end_time) - timeToMinutes(b.end_time)
      );

      const laneEndTimes: number[] = [];
      const assignments: { entry: TimetableEntry; lane: number }[] = [];

      for (const entry of dayEntries) {
        const start = timeToMinutes(entry.start_time);
        const end = timeToMinutes(entry.end_time);

        let lane = laneEndTimes.findIndex((laneEnd) => laneEnd <= start);
        if (lane === -1) {
          lane = laneEndTimes.length;
          laneEndTimes.push(end);
        } else {
          laneEndTimes[lane] = end;
        }

        assignments.push({ entry, lane });
      }

      let maxDayLaneCount = 1;

      for (const assignment of assignments) {
        const entryStart = timeToMinutes(assignment.entry.start_time);
        const entryEnd = timeToMinutes(assignment.entry.end_time);

        const overlapping = assignments.filter((other) => {
          const otherStart = timeToMinutes(other.entry.start_time);
          const otherEnd = timeToMinutes(other.entry.end_time);
          return otherStart < entryEnd && otherEnd > entryStart;
        });

        const laneCount = Math.max(
          1,
          ...overlapping.map((item) => item.lane + 1)
        );
        maxDayLaneCount = Math.max(maxDayLaneCount, laneCount);

        laneInfo.set(assignment.entry.id, {
          lane: assignment.lane,
          laneCount,
        });
      }

      dayMaxLanes.set(day.value, maxDayLaneCount);
    }

    // Allocate wider columns proportionally to days with overlapping classes
    const dayWeights = days.map((day) => {
      const maxLanes = dayMaxLanes.get(day.value) ?? 1;
      return 1 + (maxLanes - 1) * 0.75;
    });
    const totalDayWeight = dayWeights.reduce((sum, w) => sum + w, 0);
    const dayColumnWidths = dayWeights.map(
      (weight) => (gridBodyWidth * weight) / totalDayWeight
    );
    const dayColumnStarts: number[] = [];
    let runningX = marginX + timeColumnWidth;
    for (const colWidth of dayColumnWidths) {
      dayColumnStarts.push(runningX);
      runningX += colWidth;
    }

    const pdfConflicts = findExistingTimetableConflicts(
      allEntries,
      timetableCourses
    );
    const hasOverlappingClasses = Array.from(dayMaxLanes.values()).some(
      (count) => count > 1
    );
    const refHeaderHeight = 8.5;
    const refRowHeight = 8.2;
    const rowsPerRefPage = Math.max(
      1,
      Math.floor((gridBottom - (gridTop + refHeaderHeight)) / refRowHeight)
    );
    const sortedRefEntries = hasOverlappingClasses
      ? [...allEntries].sort(
          (a, b) =>
            a.day_of_week - b.day_of_week ||
            timeToMinutes(a.start_time) - timeToMinutes(b.start_time)
        )
      : [];
    const refPageCount = hasOverlappingClasses
      ? Math.max(1, Math.ceil(sortedRefEntries.length / rowsPerRefPage))
      : 0;
    const totalPages = pageSlices.length + refPageCount;
    const scheduledCourseCount = new Set(
      allEntries.map((entry) => entry.course_id)
    ).size;

    const drawPdfHeader = (subRightText: string) => {
      pdf.setFillColor(37, 99, 235);
      pdf.roundedRect(marginX, headerTop - 1, 2.2, 5.2, 0.8, 0.8, "F");

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(37, 99, 235);
      const brandLabel = "ACADEMIC";
      pdf.text(brandLabel, marginX + 4.2, headerTop + 2.7);

      pdf.setFont("helvetica", "normal");
      pdf.setTextColor(100, 116, 139);
      pdf.text(
        "  ·  WEEKLY TIMETABLE",
        marginX + 4.2 + pdf.getTextWidth(brandLabel) + 0.5,
        headerTop + 2.7
      );

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(16);
      pdf.setTextColor(15, 23, 42);
      pdf.text("Semester Timetable", marginX, headerTop + 10.2);

      const metaParts = [semester.name];
      if (academicYear) {
        metaParts.push(`Academic Year ${academicYear}`);
      }
      if (dateRange) {
        metaParts.push(dateRange);
      }

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8.8);
      pdf.setTextColor(71, 85, 105);
      pdf.text(
        fitText(metaParts.join("  ·  "), contentWidth * 0.65),
        marginX,
        headerTop + 16
      );

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8.5);
      pdf.setTextColor(15, 23, 42);
      pdf.text(`Exported ${generatedDate}`, pageWidth - marginX, headerTop + 10.2, {
        align: "right",
      });

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(subRightText, pageWidth - marginX, headerTop + 16, {
        align: "right",
      });

      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.3);
      pdf.line(marginX, headerTop + 20, pageWidth - marginX, headerTop + 20);

      pdf.setDrawColor(37, 99, 235);
      pdf.setLineWidth(0.8);
      pdf.line(marginX, headerTop + 20, marginX + 26, headerTop + 20);
    };

    const drawPdfFooter = (pageNum: number) => {
      pdf.setDrawColor(226, 232, 240);
      pdf.setLineWidth(0.25);
      pdf.line(marginX, footerY - 3, pageWidth - marginX, footerY - 3);

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.2);
      pdf.setTextColor(100, 116, 139);

      const footerLeft = [
        semester.name,
        dateRange || null,
        "Weekly Timetable",
        `Generated ${generatedDate}`,
      ]
        .filter(Boolean)
        .join("  ·  ");

      pdf.text(fitText(footerLeft, contentWidth - 28), marginX, footerY);

      pdf.text(
        `Page ${pageNum} of ${totalPages}`,
        pageWidth - marginX,
        footerY,
        { align: "right" }
      );
    };

    pageSlices.forEach((slice, pageIndex) => {
      if (pageIndex > 0) {
        pdf.addPage();
      }

      const sliceHours = Math.max(1, (slice.endMinutes - slice.startMinutes) / 60);
      const hourHeight = Math.min(18, availableBodyHeight / sliceHours);
      const sliceGridBottom = bodyTop + sliceHours * hourHeight;
      const sliceMinutes = Math.max(60, slice.endMinutes - slice.startMinutes);
      const timeToY = (minutes: number) =>
        bodyTop +
        ((minutes - slice.startMinutes) / sliceMinutes) *
          (sliceHours * hourHeight);

      const rightSubtext =
        pageSlices.length > 1
          ? `${allEntries.length} ${
              allEntries.length === 1 ? "class" : "classes"
            } · ${scheduledCourseCount} ${
              scheduledCourseCount === 1 ? "course" : "courses"
            } · ${formatPdfTime(
              `${String(Math.floor(slice.startMinutes / 60)).padStart(2, "0")}:00`
            )} – ${formatPdfTime(
              `${String(Math.floor(slice.endMinutes / 60)).padStart(2, "0")}:00`
            )}`
          : `${allEntries.length} ${
              allEntries.length === 1 ? "class" : "classes"
            } · ${scheduledCourseCount} ${
              scheduledCourseCount === 1 ? "course" : "courses"
            }${
              pdfConflicts.pairs.length > 0
                ? ` · ${pdfConflicts.pairs.length} ${
                    pdfConflicts.pairs.length === 1 ? "conflict" : "conflicts"
                  }`
                : ""
            }`;

      drawPdfHeader(rightSubtext);

      // =========================================================
      // HOURLY BANDS & TIME COLUMN BACKDROP
      // =========================================================

      let rowIndex = 0;
      for (
        let minutes = slice.startMinutes;
        minutes < slice.endMinutes;
        minutes += 60
      ) {
        const y = timeToY(minutes);
        const nextY = timeToY(Math.min(minutes + 60, slice.endMinutes));
        const rowHeight = nextY - y;

        if (rowIndex % 2 === 1) {
          pdf.setFillColor(248, 250, 252);
          pdf.rect(
            marginX + timeColumnWidth,
            y,
            gridBodyWidth,
            rowHeight,
            "F"
          );
        }

        pdf.setFillColor(248, 250, 252);
        pdf.rect(marginX, y, timeColumnWidth, rowHeight, "F");
        rowIndex += 1;
      }

      // =========================================================
      // TABLE HEADER ROW
      // =========================================================

      pdf.setFillColor(241, 245, 249);
      pdf.rect(marginX, gridTop, contentWidth, dayHeaderHeight, "F");

      pdf.setDrawColor(37, 99, 235);
      pdf.setLineWidth(0.55);
      pdf.line(marginX, gridTop, pageWidth - marginX, gridTop);

      pdf.setDrawColor(203, 213, 225);
      pdf.setLineWidth(0.3);
      pdf.line(marginX, bodyTop, pageWidth - marginX, bodyTop);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(8);
      pdf.setTextColor(71, 85, 105);
      pdf.text("TIME", marginX + timeColumnWidth / 2, gridTop + 5.8, {
        align: "center",
      });

      days.forEach((day, index) => {
        const x = dayColumnStarts[index];
        const colW = dayColumnWidths[index];

        pdf.setTextColor(15, 23, 42);
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(8.2);
        pdf.text(
          day.label.toUpperCase(),
          x + colW / 2,
          gridTop + 5.8,
          { align: "center" }
        );

        pdf.setDrawColor(226, 232, 240);
        pdf.setLineWidth(0.25);
        pdf.line(x, gridTop, x, bodyTop);
      });

      // =========================================================
      // HORIZONTAL & VERTICAL GRID LINES + TIME LABELS
      // =========================================================

      for (
        let minutes = slice.startMinutes;
        minutes <= slice.endMinutes;
        minutes += 60
      ) {
        const y = timeToY(minutes);

        pdf.setDrawColor(
          minutes === slice.startMinutes || minutes === slice.endMinutes
            ? 203
            : 226,
          minutes === slice.startMinutes || minutes === slice.endMinutes
            ? 213
            : 232,
          minutes === slice.startMinutes || minutes === slice.endMinutes
            ? 225
            : 240
        );
        pdf.setLineWidth(
          minutes === slice.startMinutes || minutes === slice.endMinutes
            ? 0.3
            : 0.2
        );

        pdf.line(marginX, y, pageWidth - marginX, y);

        if (minutes < slice.endMinutes) {
          pdf.setTextColor(71, 85, 105);
          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(7.2);

          pdf.text(
            formatPdfTime(
              `${String(Math.floor(minutes / 60)).padStart(2, "0")}:00`
            ),
            marginX + timeColumnWidth / 2,
            y + 4.1,
            { align: "center" }
          );
        }
      }

      for (let index = 0; index <= days.length; index += 1) {
        const x =
          index < days.length ? dayColumnStarts[index] : pageWidth - marginX;

        pdf.setDrawColor(
          index === 0 ? 203 : 226,
          index === 0 ? 213 : 232,
          index === 0 ? 225 : 240
        );
        pdf.setLineWidth(index === 0 ? 0.3 : 0.2);
        pdf.line(x, bodyTop, x, sliceGridBottom);
      }

      // =========================================================
      // COURSE BLOCKS FOR THIS PAGE SLICE
      // =========================================================

      type SliceCardItem = {
        entry: TimetableEntry;
        course: TimetableCourse;
        clippedStart: number;
        clippedEnd: number;
        isContinuedFromPrev: boolean;
        continuesToNext: boolean;
        x: number;
        width: number;
        laneCount: number;
      };

      const sliceCards: SliceCardItem[] = [];

      for (const entry of allEntries) {
        const dayIndex = days.findIndex(
          (day) => day.value === entry.day_of_week
        );
        if (dayIndex < 0) {
          continue;
        }

        const course = timetableCourses.find(
          (item) => item.id === entry.course_id
        );
        if (!course) {
          continue;
        }

        const startMinutes = timeToMinutes(entry.start_time);
        const endMinutes = timeToMinutes(entry.end_time);
        if (
          endMinutes <= startMinutes ||
          endMinutes <= slice.startMinutes ||
          startMinutes >= slice.endMinutes
        ) {
          continue;
        }

        const clippedStart = Math.max(startMinutes, slice.startMinutes);
        const clippedEnd = Math.min(endMinutes, slice.endMinutes);
        const overlap = laneInfo.get(entry.id) ?? {
          lane: 0,
          laneCount: 1,
        };

        const laneGap = overlap.laneCount > 2 ? 0.9 : 1.2;
        const dayX = dayColumnStarts[dayIndex];
        const dayColW = dayColumnWidths[dayIndex];
        const usableWidth = dayColW - laneGap * (overlap.laneCount + 1);
        const laneWidth = usableWidth / overlap.laneCount;

        sliceCards.push({
          entry,
          course,
          clippedStart,
          clippedEnd,
          isContinuedFromPrev: startMinutes < slice.startMinutes,
          continuesToNext: endMinutes > slice.endMinutes,
          x: dayX + laneGap + overlap.lane * (laneWidth + laneGap),
          width: laneWidth,
          laneCount: overlap.laneCount,
        });
      }

      for (const item of sliceCards) {
        const {
          entry,
          course,
          clippedStart,
          clippedEnd,
          isContinuedFromPrev,
          continuesToNext,
          x,
          width,
          laneCount,
        } = item;

        const overlappingLaterStarts = sliceCards
          .filter(
            (other) =>
              other.entry.id !== entry.id &&
              other.entry.day_of_week === entry.day_of_week &&
              other.clippedStart >= clippedEnd &&
              other.x < x + width - 0.1 &&
              other.x + other.width > x + 0.1
          )
          .map((other) => other.clippedStart);

        const nextStartMinutes =
          overlappingLaterStarts.length > 0
            ? Math.min(...overlappingLaterStarts)
            : slice.endMinutes;

        const rawTop = timeToY(clippedStart);
        const rawBottom = timeToY(clippedEnd);
        const rawSlotHeight = rawBottom - rawTop;
        const gapY = Math.min(0.8, Math.max(0.35, rawSlotHeight * 0.12));

        const y = rawTop + gapY;
        const naturalHeight = Math.max(2.0, rawSlotHeight - gapY * 2);
        const maxSpaceBeforeNext = Math.max(
          2.0,
          timeToY(nextStartMinutes) - y - gapY
        );
        const maxBeforeBottom = Math.max(2.0, sliceGridBottom - y - 0.4);
        const height = Math.min(
          Math.max(naturalHeight, 8.5),
          maxSpaceBeforeNext,
          maxBeforeBottom
        );

        const isConflicting = pdfConflicts.conflictingEntryIds.has(entry.id);
        const palette = coursePaletteMap.get(entry.course_id) ?? {
          fill: [241, 245, 249] as [number, number, number],
          accent: [100, 116, 139] as [number, number, number],
          title: [15, 23, 42] as [number, number, number],
        };

        pdf.setFillColor(palette.fill[0], palette.fill[1], palette.fill[2]);
        if (isConflicting) {
          pdf.setDrawColor(217, 119, 6);
          pdf.setLineWidth(0.35);
        } else {
          pdf.setDrawColor(
            palette.accent[0],
            palette.accent[1],
            palette.accent[2]
          );
          pdf.setLineWidth(0.22);
        }

        const radius = Math.min(1.4, height * 0.35);
        pdf.roundedRect(x, y, width, height, radius, radius, "FD");

        // Crisp left accent stripe inside card (amber when conflicting)
        if (isConflicting) {
          pdf.setFillColor(217, 119, 6);
        } else {
          pdf.setFillColor(
            palette.accent[0],
            palette.accent[1],
            palette.accent[2]
          );
        }
        pdf.roundedRect(
          x + 0.25,
          y + Math.min(0.4, height * 0.12),
          1.1,
          Math.max(height - Math.min(0.8, height * 0.24), 1.2),
          0.4,
          0.4,
          "F"
        );

        const padLeft = laneCount > 1 ? 2.0 : 2.6;
        const padRight = laneCount > 1 ? 1.4 : 2.0;
        const textX = x + padLeft;
        const rightX = x + width - padRight;
        const innerWidth = Math.max(rightX - textX, 5);

        const startFormatted = formatPdfTime(entry.start_time);
        const endFormatted = formatPdfTime(entry.end_time);
        const timeLabel = `${startFormatted} – ${endFormatted}`;
        const compactTimeLabel = `${startFormatted.replace(" ", "")}-${endFormatted.replace(" ", "")}`;
        const codeSuffix = isContinuedFromPrev
          ? " (cont.)"
          : continuesToNext
            ? " (cont. ->)"
            : "";

        if (height < 6.5) {
          // Ultra-short block (e.g. 15-30 min adjacent to another class)
          const compactFontSize = Math.max(4.0, Math.min(5.6, height * 1.35));
          const baseY = y + height / 2 + compactFontSize * 0.12;

          pdf.setFont("helvetica", "bold");
          pdf.setFontSize(compactFontSize);
          pdf.setTextColor(palette.title[0], palette.title[1], palette.title[2]);

          const shortTime =
            pdf.getTextWidth(timeLabel) <= innerWidth * 0.55
              ? timeLabel
              : compactTimeLabel;
          const timeWidth = pdf.getTextWidth(shortTime);

          if (innerWidth - timeWidth >= 8) {
            const codeText = fitText(
              `${course.code}${codeSuffix}`,
              innerWidth - timeWidth - 2
            );
            pdf.text(codeText, textX, baseY);
            pdf.setFont("helvetica", "normal");
            pdf.setTextColor(51, 65, 85);
            pdf.text(shortTime, rightX, baseY, { align: "right" });
          } else {
            pdf.text(
              fitText(`${course.code} · ${shortTime}`, innerWidth),
              textX,
              baseY
            );
          }
          continue;
        }

        // Compact narrow lane mode: prioritize course code and clear start/end times
        const isNarrowLane = laneCount > 1 || width < 26;
        const isCompactHeight = height < 12.5;
        const codeFontSize = isNarrowLane ? 6.8 : isCompactHeight ? 7.0 : 7.8;
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(codeFontSize);
        pdf.setTextColor(palette.title[0], palette.title[1], palette.title[2]);
        pdf.text(
          fitText(`${course.code}${codeSuffix}`, innerWidth),
          textX,
          y + (isCompactHeight ? 3.2 : 3.7)
        );

        if (isNarrowLane) {
          // Keep narrow overlapping cards clean: code + time (2 stacked lines if needed)
          const timeSize = width < 18 ? 4.8 : 5.4;
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(timeSize);
          pdf.setTextColor(51, 65, 85);

          const singleLineTime =
            pdf.getTextWidth(timeLabel) <= innerWidth
              ? timeLabel
              : compactTimeLabel;

          if (
            pdf.getTextWidth(singleLineTime) > innerWidth &&
            height >= 12.5
          ) {
            pdf.text(
              fitText(startFormatted, innerWidth),
              textX,
              y + height - 4.4
            );
            pdf.text(
              fitText(`– ${endFormatted}`, innerWidth),
              textX,
              y + height - 1.7
            );
          } else {
            pdf.text(
              fitText(singleLineTime, innerWidth),
              textX,
              y + height - 1.8
            );
          }
          continue;
        }

        // Standard-width card: code + course name + venue + time
        if (!isCompactHeight && course.name) {
          pdf.setFont("helvetica", "normal");
          pdf.setFontSize(6.5);
          pdf.setTextColor(30, 41, 59);

          const rawLines = pdf.splitTextToSize(
            course.name.trim(),
            innerWidth
          ) as string[];

          if (height >= 21 && rawLines.length > 1) {
            pdf.text(rawLines[0], textX, y + 7.1);
            const secondLine =
              rawLines.length > 2
                ? fitText(`${rawLines[1]}...`, innerWidth)
                : fitText(rawLines[1], innerWidth);
            pdf.text(secondLine, textX, y + 10.1);
          } else {
            pdf.text(fitText(course.name, innerWidth), textX, y + 7.1);
          }
        }

        let metaFontSize = height >= 13 ? 5.8 : 5.1;
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(metaFontSize);
        pdf.setTextColor(51, 65, 85);

        const displayTimeLabel =
          pdf.getTextWidth(timeLabel) <= innerWidth
            ? timeLabel
            : compactTimeLabel;
        if (pdf.getTextWidth(displayTimeLabel) > innerWidth && metaFontSize > 4.4) {
          metaFontSize = 4.4;
          pdf.setFontSize(metaFontSize);
        }

        const fittedTime = fitText(displayTimeLabel, innerWidth);
        const timeWidth = pdf.getTextWidth(fittedTime);
        const footerBaseline = y + height - (isCompactHeight ? 1.4 : 1.8);

        if (height >= 18 && entry.venue) {
          const venueText = fitText(`Venue: ${entry.venue}`, innerWidth);
          pdf.text(venueText, textX, y + height - 4.7);
          pdf.text(fittedTime, textX, footerBaseline);
        } else if (entry.venue && innerWidth - timeWidth >= 10) {
          const availableVenueWidth = innerWidth - timeWidth - 2;
          const venueText = fitText(entry.venue, availableVenueWidth);
          if (venueText) {
            pdf.text(venueText, textX, footerBaseline);
          }
          pdf.text(fittedTime, rightX, footerBaseline, { align: "right" });
        } else {
          pdf.text(fittedTime, rightX, footerBaseline, { align: "right" });
        }
      }

      // =========================================================
      // OUTER GRID BORDER & FOOTER
      // =========================================================

      pdf.setDrawColor(148, 163, 184);
      pdf.setLineWidth(0.35);
      pdf.rect(marginX, gridTop, contentWidth, sliceGridBottom - gridTop);

      drawPdfFooter(pageIndex + 1);
    });

    // =========================================================
    // CLASS REFERENCE PAGES (WHEN OVERLAPPING / COMPACT CARDS EXIST)
    // =========================================================

    if (hasOverlappingClasses) {
      const tableTop = gridTop;
      const colWidths = [26, 40, 26, 78, 52, contentWidth - 222];
      const headers = ["DAY", "TIME", "CODE", "COURSE NAME", "VENUE", "STATUS"];

      for (let refPageIdx = 0; refPageIdx < refPageCount; refPageIdx += 1) {
        pdf.addPage();
        drawPdfHeader("Complete Class Reference & Overlapping Slots");

        pdf.setFillColor(241, 245, 249);
        pdf.rect(marginX, tableTop, contentWidth, refHeaderHeight, "F");
        pdf.setDrawColor(37, 99, 235);
        pdf.setLineWidth(0.55);
        pdf.line(marginX, tableTop, pageWidth - marginX, tableTop);

        let colX = marginX;
        pdf.setFont("helvetica", "bold");
        pdf.setFontSize(7.5);
        pdf.setTextColor(71, 85, 105);
        headers.forEach((heading, idx) => {
          pdf.text(heading, colX + 2.5, tableTop + 5.6);
          colX += colWidths[idx];
        });

        pdf.setDrawColor(203, 213, 225);
        pdf.setLineWidth(0.25);
        pdf.line(
          marginX,
          tableTop + refHeaderHeight,
          pageWidth - marginX,
          tableTop + refHeaderHeight
        );

        let rowY = tableTop + refHeaderHeight;
        const chunk = sortedRefEntries.slice(
          refPageIdx * rowsPerRefPage,
          (refPageIdx + 1) * rowsPerRefPage
        );

        chunk.forEach((entry, idx) => {
          const course = timetableCourses.find(
            (item) => item.id === entry.course_id
          );
          const dayLabel =
            days.find((d) => d.value === entry.day_of_week)?.label ?? "—";
          const isConflicting = pdfConflicts.conflictingEntryIds.has(entry.id);

          if (isConflicting) {
            pdf.setFillColor(255, 251, 235);
            pdf.rect(marginX, rowY, contentWidth, refRowHeight, "F");
          } else if (idx % 2 === 1) {
            pdf.setFillColor(248, 250, 252);
            pdf.rect(marginX, rowY, contentWidth, refRowHeight, "F");
          }

          const values = [
            dayLabel,
            `${formatPdfTime(entry.start_time)} – ${formatPdfTime(entry.end_time)}`,
            course?.code ?? "—",
            course?.name ?? "Unknown Course",
            entry.venue?.trim() || "—",
            isConflicting ? "Conflict" : "Scheduled",
          ];

          let cellX = marginX;
          values.forEach((val, colIdx) => {
            pdf.setFont(
              "helvetica",
              colIdx === 2 || (colIdx === 5 && isConflicting) ? "bold" : "normal"
            );
            pdf.setFontSize(7.4);
            if (colIdx === 5 && isConflicting) {
              pdf.setTextColor(180, 83, 9);
            } else {
              pdf.setTextColor(30, 41, 59);
            }
            pdf.text(
              fitText(val, colWidths[colIdx] - 5),
              cellX + 2.5,
              rowY + 5.4
            );
            cellX += colWidths[colIdx];
          });

          pdf.setDrawColor(226, 232, 240);
          pdf.setLineWidth(0.2);
          pdf.line(
            marginX,
            rowY + refRowHeight,
            pageWidth - marginX,
            rowY + refRowHeight
          );
          rowY += refRowHeight;
        });

        pdf.setDrawColor(148, 163, 184);
        pdf.setLineWidth(0.35);
        pdf.rect(marginX, tableTop, contentWidth, rowY - tableTop);

        drawPdfFooter(pageSlices.length + refPageIdx + 1);
      }
    }

    // =========================================================
    // DOWNLOAD
    // =========================================================

    const semesterName =
      sanitizeFileName(semester.name) || "Current-Semester";

    const yearPart = academicYear ? `-${academicYear}` : "";

    pdf.save(`${semesterName}-Timetable${yearPart}.pdf`);
  }

  // =========================================================
  // PAGE
  // =========================================================

  if (initialLoading) {
    return (
      <main className="flex-1 bg-background">
        <SemesterSkeleton />
      </main>
    );
  }

  const previousSemesters = semesters.filter((item) => !item.is_active);
  const currentActiveSemester =
    semesters.find((item) => item.is_active) ?? null;

  const timetableCourseToDelete = timetableEntryToDelete
    ? timetableCourses.find(
        (item) => item.id === timetableEntryToDelete.course_id
      )
    : null;

  return (
    <main className="flex-1 bg-background text-foreground">
      <PageContainer>
        <PageHeader
          eyebrow="Academic timeline"
          title="Semester"
          description="Create, manage, and switch semesters, and organize your weekly timetable."
          badge={
            semester ? (
              <StatusBadge variant="active" label={semester.name} />
            ) : (
              <StatusBadge variant="inactive" label="No active semester" />
            )
          }
          actions={
            !editing && !creating && !viewing ? (
              semester ? (
                <Link
                  href="/courses"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  <BookOpenIcon className="h-4 w-4 text-muted" />
                  <span>Manage courses</span>
                </Link>
              ) : (
                <button
                  type="button"
                  onClick={handleStartCreating}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
                >
                  <PlusIcon className="h-4 w-4" />
                  <span>Create semester</span>
                </button>
              )
            ) : undefined
          }
        />

        {/* GLOBAL MESSAGE */}
        {message && !editing && !creating && !viewing && (
          <AlertBanner
            variant={messageVariant}
            className="mb-6"
            onDismiss={() => setMessage("")}
          >
            {message}
          </AlertBanner>
        )}

        {/* EDIT / CREATE FORM */}
        {editing || creating ? (
          renderSemesterForm()
        ) : viewing ? (
          /* SEMESTER HISTORY VIEW */
          <div className="space-y-6">
            {message && (
              <AlertBanner
                variant={messageVariant}
                onDismiss={() => setMessage("")}
              >
                {message}
              </AlertBanner>
            )}

            <Card padding="lg">
              <CardHeader className="mb-6">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">
                    Semester details
                  </p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                    {selectedSemester?.name}
                  </h2>
                </div>

                <StatusBadge variant="inactive" label="Inactive" />
              </CardHeader>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">
                    Start date
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {selectedSemester?.start_date || "Not set"}
                  </p>
                </div>

                <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">
                    End date
                  </p>
                  <p className="mt-1 text-sm font-semibold text-foreground">
                    {selectedSemester?.end_date || "Not set"}
                  </p>
                </div>
              </div>

              {/* HISTORICAL SUMMARY */}
              <div className="mt-6">
                <h3 className="text-sm font-semibold uppercase tracking-wider text-muted">
                  Semester summary
                </h3>

                <div className="mt-3 grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                    <p className="text-xs font-medium text-muted">Courses</p>
                    <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                      {selectedCourses.length}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                    <p className="text-xs font-medium text-muted">
                      Total absences
                    </p>
                    <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                      {getSelectedTotalAbsences()}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted/40 p-4">
                    <p className="text-xs font-medium text-muted">
                      Total allowed
                    </p>
                    <p className="mt-1.5 text-2xl font-semibold tracking-tight text-foreground">
                      {getSelectedTotalAllowedAbsences()}
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                <button
                  type="button"
                  onClick={handleCloseView}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  <ArrowLeftIcon className="h-4 w-4" />
                  <span>Back</span>
                </button>

                {selectedSemester && (
                  <button
                    type="button"
                    onClick={() => requestActivateSemester(selectedSemester)}
                    disabled={activatingId === selectedSemester.id}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {activatingId === selectedSemester.id
                      ? "Activating..."
                      : "Activate semester"}
                  </button>
                )}
              </div>
            </Card>

            {/* COURSES IN OLD SEMESTER */}
            <Card padding="lg">
              <div className="mb-5">
                <CardTitle>Courses</CardTitle>
                <p className="mt-1 text-sm text-muted">
                  Courses belonging to this semester
                </p>
              </div>

              {selectedCourses.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 p-6 text-center">
                  <p className="text-sm text-muted">
                    No courses were added to this semester.
                  </p>
                </div>
              ) : (
                <div className="grid gap-3 md:grid-cols-2">
                  {selectedCourses.map((course) => {
                    const absenceCount = getCourseAbsenceCount(course.id);
                    const remaining = Math.max(
                      course.max_absences - absenceCount,
                      0
                    );

                    return (
                      <div
                        key={course.id}
                        className="rounded-xl border border-border bg-surface-muted/40 p-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="text-sm font-semibold text-foreground sm:text-base">
                              {course.name}
                            </h3>
                            <p className="mt-0.5 font-mono text-xs text-muted">
                              {course.code}
                            </p>
                            {course.instructor && (
                              <p className="mt-1 text-xs text-muted">
                                Instructor: {course.instructor}
                              </p>
                            )}
                          </div>

                          <StatusBadge
                            variant="neutral"
                            label={`${absenceCount} ${
                              absenceCount === 1 ? "absence" : "absences"
                            }`}
                            showDot={false}
                            size="sm"
                          />
                        </div>

                        <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface p-2.5 text-center">
                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                              Maximum
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-foreground">
                              {course.max_absences}
                            </p>
                          </div>

                          <div className="border-x border-border">
                            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                              Taken
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-foreground">
                              {absenceCount}
                            </p>
                          </div>

                          <div>
                            <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                              Remaining
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-foreground">
                              {remaining}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>
          </div>
        ) : (
          /* NORMAL SEMESTER PAGE */
          <div className="space-y-6">
            {/* ACTIVE SEMESTER */}
            {semester ? (
              <Card padding="lg">
                <CardHeader className="mb-6">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      Current semester
                    </p>
                    <h2 className="mt-1 text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
                      {semester.name}
                    </h2>
                  </div>

                  <StatusBadge variant="active" label="Active" />
                </CardHeader>

                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      Start date
                    </p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {semester.start_date || "Not set"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      End date
                    </p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {semester.end_date || "Not set"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      Scheduled classes
                    </p>
                    <p className="mt-1 text-sm font-semibold text-foreground">
                      {timetableEntries.length}{" "}
                      {timetableEntries.length === 1 ? "class" : "classes"}
                    </p>
                  </div>
                </div>

                <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
                  <button
                    type="button"
                    onClick={handleStartEdit}
                    disabled={loading}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <PencilIcon className="h-4 w-4" />
                    <span>Edit semester</span>
                  </button>

                  <button
                    type="button"
                    onClick={requestEndSemester}
                    disabled={loading}
                    className="inline-flex min-h-11 flex-1 items-center justify-center rounded-xl border border-red-500/25 bg-surface px-4 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                  >
                    {loading ? "Ending..." : "End semester"}
                  </button>
                </div>

                {/* CURRENT SEMESTER TIMETABLE */}
                <div className="mt-8 border-t border-border pt-8">
                  <CardHeader>
                    <div>
                      <CardTitle>Current Semester Timetable</CardTitle>
                      <p className="mt-1 text-sm text-muted">
                        Manage your weekly class schedule.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        type="button"
                        onClick={exportTimetableToPdf}
                        disabled={
                          timetableLoading || timetableEntries.length === 0
                        }
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <DownloadIcon className="h-4 w-4 text-muted" />
                        <span>Export PDF</span>
                      </button>

                      <button
                        type="button"
                        disabled={Boolean(pendingOperation)}
                        onClick={() => {
                          if (showTimetableForm) {
                            handleCancelTimetableForm();
                          } else {
                            setEditingTimetableEntry(null);
                            setShowTimetableForm(true);
                            setMessage("");
                          }
                        }}
                        className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {showTimetableForm ? (
                          <>
                            <XIcon className="h-4 w-4" />
                            <span>Close</span>
                          </>
                        ) : (
                          <>
                            <PlusIcon className="h-4 w-4" />
                            <span>Add class</span>
                          </>
                        )}
                      </button>
                    </div>
                  </CardHeader>

                  {pendingOperation && (
                    <AlertBanner
                      variant="warning"
                      title="Unresolved timetable save pending"
                      className="mt-5"
                    >
                      <p>
                        A previous{" "}
                        {pendingOperation.mode === "edit"
                          ? "timetable update"
                          : "timetable creation"}{" "}
                        ({pendingOperation.extraRows.length + (pendingOperation.primaryRow ? 1 : 0)}{" "}
                        {pendingOperation.extraRows.length + (pendingOperation.primaryRow ? 1 : 0) === 1
                          ? "slot"
                          : "slots"}
                        ) could not be confirmed on the server. New timetable
                        changes are locked until this save is verified or
                        completed so duplicate classes cannot be created.
                      </p>

                      {!pendingStorageAvailable && (
                        <p className="mt-2 font-medium text-amber-800 dark:text-amber-300">
                          Browser storage is unavailable in this session. Avoid
                          closing or refreshing this tab until reconciliation
                          completes.
                        </p>
                      )}

                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={reconcilingPending}
                          onClick={() =>
                            void reconcilePendingOperation(
                              pendingOperation,
                              "manual"
                            )
                          }
                          className="inline-flex min-h-9 items-center justify-center rounded-xl border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {reconcilingPending
                            ? "Checking..."
                            : "Check server & reconcile"}
                        </button>

                        <button
                          type="button"
                          disabled={reconcilingPending}
                          onClick={() =>
                            void retryPendingOperation(pendingOperation)
                          }
                          className="inline-flex min-h-9 items-center justify-center rounded-xl bg-amber-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                        >
                          {reconcilingPending
                            ? "Saving..."
                            : "Retry pending save"}
                        </button>

                        {pendingOperation.mode === "edit" &&
                          pendingOperation.originalSnapshot && (
                            <button
                              type="button"
                              disabled={reconcilingPending}
                              onClick={() =>
                                void restoreOriginalFromPendingEdit(
                                  pendingOperation
                                )
                              }
                              className="inline-flex min-h-9 items-center justify-center rounded-xl border border-red-500/30 bg-surface px-3.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                            >
                              Restore original class
                            </button>
                          )}
                      </div>
                    </AlertBanner>
                  )}

                  {showTimetableForm && (
                    <TimetableForm
                      key={editingTimetableEntry?.id ?? "new"}
                      courses={activeCourses}
                      existingEntries={timetableEntries}
                      initialEntry={editingTimetableEntry}
                      unresolvedSaveLocked={Boolean(pendingOperation)}
                      onSubmit={handleTimetableSubmit}
                      onCancel={handleCancelTimetableForm}
                    />
                  )}

                  <div className="mt-6">
                    {timetableLoading ? (
                      <div
                        role="status"
                        aria-label="Loading timetable"
                        className="space-y-3 rounded-2xl border border-border bg-surface-muted/40 p-5"
                      >
                        <Skeleton className="h-10 w-full rounded-xl" />
                        <Skeleton className="h-56 w-full rounded-xl" />
                      </div>
                    ) : (
                      <TimetableGrid
                        entries={timetableEntries}
                        courses={timetableCourses}
                        onEdit={handleEditTimetable}
                        onDelete={requestDeleteTimetable}
                      />
                    )}
                  </div>
                </div>
              </Card>
            ) : (
              /* NO ACTIVE SEMESTER */
              <Card padding="lg" className="text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-muted-strong">
                  <CalendarIcon className="h-6 w-6" />
                </div>

                <h2 className="mt-4 text-xl font-semibold text-foreground">
                  No active semester
                </h2>

                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
                  There is currently no active semester. Create a new semester
                  or activate one from your previous semesters below.
                </p>

                <div className="mt-6">
                  <button
                    type="button"
                    onClick={handleStartCreating}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
                  >
                    <PlusIcon className="h-4 w-4" />
                    <span>Create new semester</span>
                  </button>
                </div>
              </Card>
            )}

            {/* PREVIOUS SEMESTERS */}
            <Card padding="lg">
              <CardHeader className="mb-5">
                <div>
                  <CardTitle>Previous Semesters</CardTitle>
                  <p className="mt-1 text-sm text-muted">
                    View your old semesters and reactivate one if necessary.
                  </p>
                </div>

                <StatusBadge
                  variant="neutral"
                  label={`${previousSemesters.length} inactive`}
                  showDot={false}
                  size="sm"
                />
              </CardHeader>

              {previousSemesters.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 p-6 text-center">
                  <p className="text-sm text-muted">
                    No previous semesters yet.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {previousSemesters.map((oldSemester) => (
                    <div
                      key={oldSemester.id}
                      className="flex flex-col gap-4 rounded-xl border border-border bg-surface-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base font-semibold text-foreground">
                            {oldSemester.name}
                          </h3>
                          <StatusBadge
                            variant="inactive"
                            label="Inactive"
                            size="sm"
                          />
                        </div>

                        <p className="mt-1.5 text-xs text-muted">
                          {oldSemester.start_date || "No start date"} –{" "}
                          {oldSemester.end_date || "No end date"}
                        </p>
                      </div>

                      <div className="flex flex-col gap-2 sm:flex-row">
                        <button
                          type="button"
                          onClick={() => handleViewSemester(oldSemester)}
                          disabled={loading || activatingId !== null}
                          className="inline-flex min-h-9 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          View
                        </button>

                        <button
                          type="button"
                          onClick={() => requestActivateSemester(oldSemester)}
                          disabled={loading || activatingId !== null}
                          className="inline-flex min-h-9 items-center justify-center rounded-xl bg-brand px-4 py-2 text-xs font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {activatingId === oldSemester.id
                            ? "Activating..."
                            : "Activate"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}
      </PageContainer>

      {/* END SEMESTER CONFIRMATION */}
      <ConfirmDialog
        open={endDialogOpen}
        title="End active semester"
        description={
          semester
            ? `Are you sure you want to end "${semester.name}"?\n\nYour courses and absence records will NOT be deleted. The semester will only become inactive.`
            : ""
        }
        variant="danger"
        confirmLabel="End semester"
        loading={loading && endDialogOpen}
        onConfirm={confirmEndSemester}
        onCancel={() => {
          if (!loading) {
            setEndDialogOpen(false);
          }
        }}
      />

      {/* ACTIVATE SEMESTER CONFIRMATION */}
      <ConfirmDialog
        open={semesterToActivate !== null}
        title="Activate semester"
        description={
          semesterToActivate
            ? currentActiveSemester
              ? `"${currentActiveSemester.name}" is currently active.\n\nActivating "${semesterToActivate.name}" will make "${currentActiveSemester.name}" inactive.\n\nYour courses and absences will be preserved.`
              : `Activate "${semesterToActivate.name}"?`
            : ""
        }
        confirmLabel="Activate semester"
        loading={
          semesterToActivate !== null && activatingId === semesterToActivate.id
        }
        onConfirm={confirmActivateSemester}
        onCancel={() => {
          if (!activatingId) {
            setSemesterToActivate(null);
          }
        }}
      />

      {/* DELETE TIMETABLE ENTRY CONFIRMATION */}
      <ConfirmDialog
        open={timetableEntryToDelete !== null}
        title="Delete timetable class"
        description={
          timetableEntryToDelete
            ? `Delete "${
                timetableCourseToDelete?.name ?? "this class"
              }" from the ${getDayName(
                timetableEntryToDelete.day_of_week
              )} timetable?\n\nThis cannot be undone.`
            : ""
        }
        variant="danger"
        confirmLabel="Delete class"
        loading={
          timetableEntryToDelete !== null &&
          deletingTimetableId === timetableEntryToDelete.id
        }
        onConfirm={confirmDeleteTimetable}
        onCancel={() => {
          if (!deletingTimetableId) {
            setTimetableEntryToDelete(null);
          }
        }}
      />
    </main>
  );
}