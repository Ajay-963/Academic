"use client";

import AlertBanner, {
  type AlertBannerVariant,
} from "@/app/components/ui/AlertBanner";
import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import ConfirmDialog from "@/app/components/ui/ConfirmDialog";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  PencilIcon,
  PlusIcon,
  TrashIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import { AbsencesSkeleton } from "@/app/components/ui/Skeletons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { getCourseAllowanceBadgeState } from "@/lib/analytics/course-ui-status";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

type Semester = {
  id: string;
  name: string;
};

type Course = {
  id: string;
  name: string;
  code: string;
  max_absences: number;
};

type Reason = {
  id: string;
  name: string;
};

type AbsenceRow = {
  id: string;
  course_id: string;
  reason_id: string | null;
  date: string;
  note: string | null;
};

type DisplayAbsence = {
  id: string;
  courseId: string;
  courseName: string;
  courseCode: string;
  reasonId: string | null;
  reasonName: string | null;
  date: string;
  note: string | null;
};

function classifyAbsenceDbError(
  err: { code?: string; message?: string },
  courseName: string,
  absenceDate: string
): string {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  const msgLower = msg.toLowerCase();

  if (
    msgLower.includes("absences_course_date_unique") ||
    (code === "23505" && !msgLower.includes("absence_reasons"))
  ) {
    return `An absence for ${courseName} on ${absenceDate} is already recorded.`;
  }

  if (msgLower.includes("absence_reasons_name_unique")) {
    return "That reason name already exists in your saved reasons.";
  }

  return msg || "Unable to save absence right now. Please try again.";
}

export default function AbsencesPage() {
  const supabase = useMemo(() => createClient(), []);

  const [semester, setSemester] = useState<Semester | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [reasons, setReasons] = useState<Reason[]>([]);
  const [absences, setAbsences] = useState<DisplayAbsence[]>([]);

  // Record/Edit form
  const [courseId, setCourseId] = useState("");
  const [reasonId, setReasonId] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [saveReason, setSaveReason] = useState(true);
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");

  const [message, setMessage] = useState("");
  const [messageVariant, setMessageVariant] =
    useState<AlertBannerVariant>("info");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Delete state
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [absenceToDelete, setAbsenceToDelete] = useState<DisplayAbsence | null>(
    null
  );

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);

  // Accordion state
  const [showAbsenceOverview, setShowAbsenceOverview] = useState(false);
  const [showAbsencesList, setShowAbsencesList] = useState(false);
  const absenceOverviewId = useId();
  const absencesListId = useId();

  function showMessage(text: string, variant: AlertBannerVariant) {
    setMessageVariant(variant);
    setMessage(text);
  }

  // =========================================================
  // LOAD DATA
  // =========================================================

  const loadData = useCallback(
    async (preserveMessage = false) => {
      setLoading(true);
      if (!preserveMessage) {
        setMessage("");
      }

      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          showMessage("Please log in first.", "error");
          return;
        }

        // 1. LOAD ACTIVE SEMESTER
        const { data: semesterData, error: semesterError } = await supabase
          .from("semesters")
          .select("id, name")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .maybeSingle();

        if (semesterError) {
          showMessage(semesterError.message, "error");
          return;
        }

        // 2. LOAD SAVED REASONS (user-level data)
        const { data: reasonsData, error: reasonsError } = await supabase
          .from("absence_reasons")
          .select("id, name")
          .eq("user_id", user.id)
          .order("name");

        if (reasonsError) {
          showMessage(reasonsError.message, "error");
          return;
        }

        const reasonsList = reasonsData ?? [];
        setReasons(reasonsList);

        // 3. NO ACTIVE SEMESTER
        if (!semesterData) {
          setSemester(null);
          setCourses([]);
          setAbsences([]);

          showMessage(
            "There is no active semester. Create or activate a semester first.",
            "info"
          );
          return;
        }

        // 4. LOAD ONLY COURSES FROM ACTIVE SEMESTER
        const { data: coursesData, error: coursesError } = await supabase
          .from("courses")
          .select("id, name, code, max_absences")
          .eq("user_id", user.id)
          .eq("semester_id", semesterData.id)
          .order("name");

        if (coursesError) {
          showMessage(coursesError.message, "error");
          return;
        }

        const coursesList = coursesData ?? [];

        // 5. LOAD ONLY ABSENCES BELONGING TO ACTIVE SEMESTER COURSES
        let absencesList: AbsenceRow[] = [];

        if (coursesList.length > 0) {
          const courseIds = coursesList.map((course) => course.id);

          const { data: absencesData, error: absencesError } = await supabase
            .from("absences")
            .select("id, course_id, reason_id, date, note")
            .eq("user_id", user.id)
            .in("course_id", courseIds)
            .order("date", {
              ascending: false,
            });

          if (absencesError) {
            showMessage(absencesError.message, "error");
            return;
          }

          absencesList = (absencesData ?? []) as AbsenceRow[];
        }

        // 6. BUILD DISPLAY ABSENCES
        const displayAbsences: DisplayAbsence[] = absencesList.map(
          (absence) => {
            const course = coursesList.find(
              (item) => item.id === absence.course_id
            );

            const reason = reasonsList.find(
              (item) => item.id === absence.reason_id
            );

            return {
              id: absence.id,
              courseId: absence.course_id,
              courseName: course?.name ?? "Unknown course",
              courseCode: course?.code ?? "—",
              reasonId: absence.reason_id,
              reasonName: reason?.name ?? null,
              date: absence.date,
              note: absence.note,
            };
          }
        );

        // 7. SAVE CURRENT SEMESTER DATA
        setSemester({
          id: semesterData.id,
          name: semesterData.name,
        });

        setCourses(coursesList);
        setAbsences(displayAbsences);
      } finally {
        setLoading(false);
      }
    },
    [supabase]
  );

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadData();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadData]);

  // =========================================================
  // COURSE & ABSENCE HELPERS
  // =========================================================

  function getSelectedCourse() {
    return courses.find((course) => course.id === courseId);
  }

  function getAbsenceCountByCourse(
    courseIdToCheck: string,
    excludeAbsenceId?: string | null
  ) {
    return absences.filter(
      (absence) =>
        absence.courseId === courseIdToCheck && absence.id !== excludeAbsenceId
    ).length;
  }

  const selectedCourse = getSelectedCourse();

  const selectedCourseAbsences = selectedCourse
    ? getAbsenceCountByCourse(selectedCourse.id, editingId)
    : 0;

  const selectedCourseRemaining = selectedCourse
    ? Math.max(selectedCourse.max_absences - selectedCourseAbsences, 0)
    : 0;

  const selectedCourseUi = selectedCourse
    ? getCourseAllowanceBadgeState(
        selectedCourse.max_absences,
        selectedCourseAbsences
      )
    : null;

  const limitReached = !!selectedCourseUi && selectedCourseUi.blocksNewAbsence;

  const gettingClose =
    !!selectedCourseUi && selectedCourseUi.isGettingClose;

  // =========================================================
  // ABSENCE SUMMARY
  // =========================================================

  const totalAbsences = absences.length;

  const coursesAtLimit = courses.filter((course) => {
    return getCourseAllowanceBadgeState(
      course.max_absences,
      getAbsenceCountByCourse(course.id)
    ).requiresAttention;
  }).length;

  const coursesGettingClose = courses.filter((course) => {
    const count = getAbsenceCountByCourse(course.id);
    const remaining = Math.max(course.max_absences - count, 0);
    return remaining > 0 && remaining <= 2;
  }).length;

  const totalRemainingAbsences = courses.reduce((total, course) => {
    const count = getAbsenceCountByCourse(course.id);
    return total + Math.max(course.max_absences - count, 0);
  }, 0);

  // =========================================================
  // RESET FORM
  // =========================================================

  function resetForm() {
    setCourseId("");
    setReasonId("");
    setCustomReason("");
    setDate("");
    setNote("");
    setEditingId(null);
    setMessage("");
  }

  async function resolveReasonAndNote(userId: string): Promise<
    | {
        ok: true;
        reasonId: string | null;
        note: string | null;
        createdReason: Reason | null;
      }
    | { ok: false; error: string }
  > {
    let finalReasonId: string | null = reasonId || null;
    const trimmedCustomReason = customReason.trim();
    let finalNote = note.trim() || null;
    let createdReason: Reason | null = null;

    if (trimmedCustomReason) {
      const existingReason = reasons.find(
        (reason) =>
          reason.name.toLowerCase() === trimmedCustomReason.toLowerCase()
      );

      if (existingReason) {
        finalReasonId = existingReason.id;
      } else if (saveReason) {
        const { data: newReason, error: reasonError } = await supabase
          .from("absence_reasons")
          .insert({
            user_id: userId,
            name: trimmedCustomReason,
          })
          .select("id, name")
          .single();

        if (reasonError) {
          return {
            ok: false,
            error: classifyAbsenceDbError(reasonError, "", date),
          };
        }

        finalReasonId = newReason.id;
        createdReason = newReason;
      } else {
        finalReasonId = null;
        finalNote = finalNote
          ? `Reason: ${trimmedCustomReason}\n${finalNote}`
          : `Reason: ${trimmedCustomReason}`;
      }
    }

    return {
      ok: true,
      reasonId: finalReasonId,
      note: finalNote,
      createdReason,
    };
  }

  async function cleanupCreatedReason(
    userId: string,
    createdReason: Reason | null
  ) {
    if (!createdReason) {
      return;
    }

    try {
      await supabase
        .from("absence_reasons")
        .delete()
        .eq("id", createdReason.id)
        .eq("user_id", userId);
    } catch {
      // Best-effort cleanup of newly created reason from the failed write.
    }
  }

  // =========================================================
  // CREATE ABSENCE
  // =========================================================

  async function handleCreateAbsence(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving || deletingId !== null) {
      return;
    }

    if (!semester) {
      showMessage(
        "There is no active semester. Create or activate a semester first.",
        "error"
      );
      return;
    }

    if (!courseId) {
      showMessage("Please select a course.", "error");
      return;
    }

    if (!date) {
      showMessage("Please select a date.", "error");
      return;
    }

    const course = courses.find((item) => item.id === courseId);

    if (!course) {
      showMessage("Please select a valid course.", "error");
      return;
    }

    const currentAbsenceCount = getAbsenceCountByCourse(course.id);

    if (currentAbsenceCount >= course.max_absences) {
      showMessage(
        course.max_absences === 0
          ? `No absences are allowed for ${course.name}.`
          : `Maximum absence limit reached for ${course.name}.`,
        "error"
      );
      return;
    }

    const duplicateAbsence = absences.find(
      (item) => item.courseId === course.id && item.date === date
    );

    if (duplicateAbsence) {
      showMessage(
        `An absence for ${course.name} on ${date} is already recorded.`,
        "error"
      );
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("Please log in first.", "error");
        return;
      }

      const resolved = await resolveReasonAndNote(user.id);
      if (!resolved.ok) {
        showMessage(resolved.error, "error");
        return;
      }

      // INSERT ABSENCE
      const { error } = await supabase.from("absences").insert({
        user_id: user.id,
        course_id: courseId,
        reason_id: resolved.reasonId,
        date,
        note: resolved.note,
      });

      if (error) {
        await cleanupCreatedReason(user.id, resolved.createdReason);
        showMessage(
          classifyAbsenceDbError(error, course.name, date),
          "error"
        );
        return;
      }

      if (resolved.createdReason) {
        const newReason = resolved.createdReason;
        setReasons((current) =>
          [...current, newReason].sort((a, b) =>
            a.name.localeCompare(b.name)
          )
        );
      }

      setCourseId("");
      setReasonId("");
      setCustomReason("");
      setDate("");
      setNote("");

      showMessage("Absence recorded successfully!", "success");

      await loadData(true);
    } finally {
      setSaving(false);
    }
  }

  // =========================================================
  // START / CANCEL EDIT
  // =========================================================

  function handleStartEdit(absence: DisplayAbsence) {
    setEditingId(absence.id);
    setCourseId(absence.courseId);
    setReasonId(absence.reasonId ?? "");
    setCustomReason("");
    setDate(absence.date);
    setNote(absence.note ?? "");
    setMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  function handleCancelEdit() {
    resetForm();
  }

  // =========================================================
  // UPDATE ABSENCE
  // =========================================================

  async function handleUpdateAbsence(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (saving || deletingId !== null) {
      return;
    }

    if (!semester) {
      showMessage(
        "There is no active semester. Activate a semester first.",
        "error"
      );
      return;
    }

    if (!editingId) {
      return;
    }

    if (!courseId) {
      showMessage("Please select a course.", "error");
      return;
    }

    if (!date) {
      showMessage("Please select a date.", "error");
      return;
    }

    const course = courses.find((item) => item.id === courseId);

    if (!course) {
      showMessage("Please select a valid course.", "error");
      return;
    }

    // The current absence is excluded from the target course count.
    const absenceCountForTargetCourse = absences.filter(
      (absence) => absence.courseId === course.id && absence.id !== editingId
    ).length;

    if (absenceCountForTargetCourse >= course.max_absences) {
      showMessage(
        course.max_absences === 0
          ? `No absences are allowed for ${course.name}.`
          : `Maximum absence limit reached for ${course.name}.`,
        "error"
      );
      return;
    }

    const duplicateAbsence = absences.find(
      (absence) =>
        absence.courseId === course.id &&
        absence.date === date &&
        absence.id !== editingId
    );

    if (duplicateAbsence) {
      showMessage(
        `An absence for ${course.name} on ${date} is already recorded.`,
        "error"
      );
      return;
    }

    setSaving(true);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("Please log in first.", "error");
        return;
      }

      const resolved = await resolveReasonAndNote(user.id);
      if (!resolved.ok) {
        showMessage(resolved.error, "error");
        return;
      }

      const { error } = await supabase
        .from("absences")
        .update({
          course_id: courseId,
          reason_id: resolved.reasonId,
          date,
          note: resolved.note,
        })
        .eq("id", editingId)
        .eq("user_id", user.id);

      if (error) {
        console.error("UPDATE ABSENCE ERROR:", error);
        await cleanupCreatedReason(user.id, resolved.createdReason);
        showMessage(
          classifyAbsenceDbError(error, course.name, date),
          "error"
        );
        return;
      }

      if (resolved.createdReason) {
        const newReason = resolved.createdReason;
        setReasons((current) =>
          [...current, newReason].sort((a, b) =>
            a.name.localeCompare(b.name)
          )
        );
      }

      resetForm();
      showMessage("Absence updated successfully!", "success");
      await loadData(true);
    } finally {
      setSaving(false);
    }
  }

  // =========================================================
  // DELETE ABSENCE
  // =========================================================

  function requestDeleteAbsence(absence: DisplayAbsence) {
    if (saving || deletingId !== null) {
      return;
    }

    setAbsenceToDelete(absence);
  }

  async function confirmDeleteAbsence() {
    if (!absenceToDelete || deletingId !== null || saving) {
      return;
    }

    const target = absenceToDelete;
    setDeletingId(target.id);
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("Please log in first.", "error");
        return;
      }

      const { error } = await supabase
        .from("absences")
        .delete()
        .eq("id", target.id)
        .eq("user_id", user.id);

      if (error) {
        console.error("DELETE ABSENCE ERROR:", error);
        showMessage(`Unable to delete absence: ${error.message}`, "error");
        return;
      }

      setAbsences((current) =>
        current.filter((absence) => absence.id !== target.id)
      );

      if (editingId === target.id) {
        resetForm();
      }

      showMessage("Absence deleted successfully.", "success");
    } finally {
      setDeletingId(null);
      setAbsenceToDelete(null);
    }
  }

  // =========================================================
  // LOADING
  // =========================================================

  if (loading) {
    return (
      <main className="flex-1 bg-background">
        <AbsencesSkeleton />
      </main>
    );
  }

  // =========================================================
  // PAGE
  // =========================================================

  return (
    <main className="flex-1 bg-background text-foreground">
      <PageContainer>
        <PageHeader
          eyebrow="Attendance"
          title="Absences"
          description="Record and manage absences for your active semester."
          badge={
            semester ? (
              <StatusBadge variant="active" label={semester.name} />
            ) : (
              <StatusBadge variant="inactive" label="No active semester" />
            )
          }
          actions={
            semester ? (
              <Link
                href="/courses"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
              >
                <BookOpenIcon className="h-4 w-4 text-muted" />
                <span>Manage courses</span>
              </Link>
            ) : (
              <Link
                href="/semester"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
              >
                <CalendarIcon className="h-4 w-4" />
                <span>Manage semesters</span>
              </Link>
            )
          }
        />

        {message && (
          <AlertBanner
            variant={messageVariant}
            className="mb-6"
            onDismiss={() => setMessage("")}
          >
            {message}
          </AlertBanner>
        )}

        {/* ABSENCE SUMMARY */}
        {semester && (
          <section aria-label="Absence summary" className="mb-6">
            <Card padding="none" className="overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAbsenceOverview((current) => !current)}
                aria-expanded={showAbsenceOverview}
                aria-controls={absenceOverviewId}
                className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      Absence Overview
                    </h2>
                    {coursesAtLimit > 0 ? (
                      <StatusBadge
                        variant="danger"
                        label={`${coursesAtLimit} at limit`}
                        size="sm"
                      />
                    ) : coursesGettingClose > 0 ? (
                      <StatusBadge
                        variant="warning"
                        label={`${coursesGettingClose} getting close`}
                        size="sm"
                      />
                    ) : (
                      <StatusBadge
                        variant="neutral"
                        label={`${totalAbsences} recorded`}
                        showDot={false}
                        size="sm"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {totalAbsences}{" "}
                    {totalAbsences === 1 ? "absence" : "absences"} recorded ·{" "}
                    {totalRemainingAbsences} remaining in {semester.name}
                  </p>
                </div>

                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                  <ChevronDownIcon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      showAbsenceOverview ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {showAbsenceOverview && (
                <div
                  id={absenceOverviewId}
                  role="region"
                  aria-label="Absence Overview"
                  className="grid gap-4 border-t border-border p-5 sm:grid-cols-2 sm:p-6 lg:grid-cols-4"
                >
                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Total absences
                      </p>
                      <ClipboardCheckIcon className="h-4 w-4 text-muted" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                      {totalAbsences}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Recorded in {semester.name}
                    </p>
                  </Card>

                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Remaining absences
                      </p>
                      <BookOpenIcon className="h-4 w-4 text-muted" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                      {totalRemainingAbsences}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      Across all courses
                    </p>
                  </Card>

                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Getting close
                      </p>
                      <StatusBadge
                        variant="warning"
                        label="<= 2 left"
                        size="sm"
                      />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-warning">
                      {coursesGettingClose}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {coursesGettingClose === 1 ? "course" : "courses"} needing
                      care
                    </p>
                  </Card>

                  <Card padding="md">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Limit reached
                      </p>
                      <StatusBadge variant="danger" label="0 left" size="sm" />
                    </div>
                    <p className="mt-2 text-2xl font-semibold tracking-tight text-danger">
                      {coursesAtLimit}
                    </p>
                    <p className="mt-1 text-xs text-muted">
                      {coursesAtLimit === 1 ? "course" : "courses"} at maximum
                    </p>
                  </Card>
                </div>
              )}
            </Card>
          </section>
        )}

        {/* NO ACTIVE SEMESTER */}
        {!semester ? (
          <Card padding="lg" className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-muted-strong">
              <CalendarIcon className="h-6 w-6" />
            </div>

            <h2 className="mt-4 text-lg font-semibold text-foreground">
              No active semester
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
              There is currently no active semester. Your previous semester
              absences are preserved, but they are not shown here.
            </p>

            <div className="mt-6">
              <Link
                href="/semester"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
              >
                <span>Manage semesters</span>
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
            </div>
          </Card>
        ) : (
          <div className="grid items-start gap-6 lg:grid-cols-[400px_1fr]">
            {/* RECORD / EDIT ABSENCE FORM */}
            <Card
              padding="none"
              className="lg:sticky lg:top-20 lg:flex lg:max-h-[calc(100dvh-6.5rem)] lg:flex-col"
            >
              <CardHeader className="shrink-0 border-b border-border px-5 py-4 sm:px-6">
                <div>
                  <CardTitle>
                    {editingId ? "Edit Absence" : "Record Absence"}
                  </CardTitle>
                  <p className="mt-1 text-sm text-muted">
                    {editingId
                      ? "Update details for this absence entry."
                      : `Log an absence in ${semester.name}.`}
                  </p>
                </div>

                {editingId && (
                  <StatusBadge variant="ongoing" label="Editing" size="sm" />
                )}
              </CardHeader>

              <form
                onSubmit={
                  editingId ? handleUpdateAbsence : handleCreateAbsence
                }
                className="space-y-4 px-5 py-5 sm:px-6 lg:min-h-0 lg:flex-1 lg:overflow-y-auto"
              >
                {/* COURSE */}
                <div>
                  <label
                    htmlFor="course"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Course
                  </label>

                  <select
                    id="course"
                    value={courseId}
                    onChange={(event) => setCourseId(event.target.value)}
                    required
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
                  >
                    <option value="">Select a course</option>

                    {courses.map((course) => {
                      const adjustedCount = getAbsenceCountByCourse(
                        course.id,
                        editingId
                      );
                      const remaining = Math.max(
                        course.max_absences - adjustedCount,
                        0
                      );

                      return (
                        <option key={course.id} value={course.id}>
                          {course.name} ({course.code}) — {remaining} remaining
                        </option>
                      );
                    })}
                  </select>

                  {courses.length === 0 && (
                    <p className="mt-2 text-xs text-muted">
                      No courses found for {semester.name}.{" "}
                      <Link
                        href="/courses"
                        className="font-medium text-accent hover:underline"
                      >
                        Add a course first
                      </Link>
                      .
                    </p>
                  )}

                  {/* SELECTED COURSE STATUS */}
                  {selectedCourse && selectedCourseUi && (
                    <div className="mt-3 rounded-xl border border-border bg-surface-muted/50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                          Allowance status
                        </span>
                        <StatusBadge
                          variant={selectedCourseUi.badgeVariant}
                          label={selectedCourseUi.label}
                          size="sm"
                        />
                      </div>

                      <div className="mt-3 grid grid-cols-3 gap-2 rounded-lg border border-border bg-surface p-2.5 text-center">
                        <div>
                          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                            Allowed
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-foreground">
                            {selectedCourse.max_absences}
                          </p>
                        </div>

                        <div className="border-x border-border">
                          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                            Taken
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-foreground">
                            {selectedCourseAbsences}
                          </p>
                        </div>

                        <div>
                          <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                            Remaining
                          </p>
                          <p className="mt-0.5 text-sm font-semibold text-foreground">
                            {selectedCourseRemaining}
                          </p>
                        </div>
                      </div>

                      {selectedCourseUi.isNoAllowance &&
                        !selectedCourseUi.isExceeded && (
                          <AlertBanner variant="info" className="mt-3">
                            Zero absences are allowed for this course. New
                            absences cannot be recorded.
                          </AlertBanner>
                        )}

                      {selectedCourseUi.requiresAttention && (
                        <AlertBanner variant="error" className="mt-3">
                          {selectedCourseUi.isExceeded
                            ? "Absence allowance exceeded for this course."
                            : "Maximum absence limit reached for this course."}
                        </AlertBanner>
                      )}

                      {gettingClose && (
                        <AlertBanner variant="warning" className="mt-3">
                          Warning: only {selectedCourseRemaining}{" "}
                          {selectedCourseRemaining === 1
                            ? "absence"
                            : "absences"}{" "}
                          remaining.
                        </AlertBanner>
                      )}
                    </div>
                  )}
                </div>

                {/* DATE */}
                <div>
                  <label
                    htmlFor="date"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Date
                  </label>

                  <input
                    id="date"
                    type="date"
                    value={date}
                    onChange={(event) => setDate(event.target.value)}
                    required
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
                  />
                </div>

                {/* SAVED REASON */}
                <div>
                  <label
                    htmlFor="reason"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Saved reason{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>

                  <select
                    id="reason"
                    value={reasonId}
                    onChange={(event) => {
                      setReasonId(event.target.value);
                      setCustomReason("");
                    }}
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
                  >
                    <option value="">Select a saved reason</option>

                    {reasons.map((reason) => (
                      <option key={reason.id} value={reason.id}>
                        {reason.name}
                      </option>
                    ))}
                  </select>

                  {reasons.length === 0 && (
                    <p className="mt-1.5 text-xs text-muted">
                      No saved reasons yet. You can write a new reason below.
                    </p>
                  )}
                </div>

                {/* CUSTOM REASON */}
                <div>
                  <label
                    htmlFor="customReason"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Write a new reason{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>

                  <input
                    id="customReason"
                    type="text"
                    value={customReason}
                    onChange={(event) => {
                      setCustomReason(event.target.value);
                      setReasonId("");
                    }}
                    placeholder="e.g. Medical appointment"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />

                  <label className="mt-2.5 flex items-center gap-2 text-xs font-medium text-muted-strong">
                    <input
                      type="checkbox"
                      checked={saveReason}
                      onChange={(event) => setSaveReason(event.target.checked)}
                      className="size-4 rounded accent-indigo-600"
                    />
                    <span>Save this reason for future use</span>
                  </label>
                </div>

                {/* NOTE */}
                <div>
                  <label
                    htmlFor="note"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Note{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>

                  <textarea
                    id="note"
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    rows={3}
                    placeholder="Optional note"
                    className="w-full resize-none rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                {/* ACTIONS */}
                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <button
                    type="submit"
                    disabled={
                      saving ||
                      courses.length === 0 ||
                      (!editingId && limitReached)
                    }
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {!editingId && !limitReached && (
                      <PlusIcon className="h-4 w-4" />
                    )}
                    <span>
                      {saving
                        ? editingId
                          ? "Saving changes..."
                          : "Saving..."
                        : editingId
                          ? "Save changes"
                          : limitReached
                            ? selectedCourseUi?.isNoAllowance &&
                              !selectedCourseUi.isExceeded
                              ? "No absences allowed"
                              : "Absence limit reached"
                            : "Record absence"}
                    </span>
                  </button>

                  {editingId && (
                    <button
                      type="button"
                      onClick={handleCancelEdit}
                      disabled={saving}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </Card>

            {/* CURRENT SEMESTER ABSENCES */}
            <Card padding="none" className="overflow-hidden">
              <button
                type="button"
                onClick={() => setShowAbsencesList((current) => !current)}
                aria-expanded={showAbsencesList}
                aria-controls={absencesListId}
                className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      Your Absences
                    </h2>
                    <StatusBadge
                      variant="neutral"
                      label={`${absences.length} total`}
                      showDot={false}
                      size="sm"
                    />
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    Showing absences for{" "}
                    <span className="font-medium text-foreground">
                      {semester.name}
                    </span>
                  </p>
                </div>

                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                  <ChevronDownIcon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      showAbsencesList ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {showAbsencesList && (
                <div
                  id={absencesListId}
                  role="region"
                  aria-label="Your Absences"
                  className="border-t border-border p-5 sm:p-6"
                >
                  {absences.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 px-5 py-10 text-center">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
                        <ClipboardCheckIcon className="h-5 w-5" />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-foreground">
                        No absences recorded yet
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        Recorded absences for {semester.name} will appear here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {absences.map((absence) => {
                        const isEditingThis = editingId === absence.id;

                        return (
                          <div
                            key={absence.id}
                            className={`rounded-xl border p-4 transition sm:p-5 ${
                              isEditingThis
                                ? "border-accent bg-surface"
                                : "border-border bg-surface-muted/40"
                            }`}
                          >
                            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-base font-semibold text-foreground">
                                    {absence.courseName}
                                  </h3>
                                  <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs font-medium text-muted-strong">
                                    {absence.courseCode}
                                  </span>
                                </div>

                                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-strong">
                                  <span className="inline-flex items-center gap-1.5">
                                    <CalendarIcon className="h-3.5 w-3.5 text-muted" />
                                    <span>{absence.date}</span>
                                  </span>

                                  {absence.reasonName && (
                                    <StatusBadge
                                      variant="neutral"
                                      label={absence.reasonName}
                                      showDot={false}
                                      size="sm"
                                    />
                                  )}
                                </div>

                                {absence.note && (
                                  <p className="mt-2.5 whitespace-pre-line rounded-lg border border-border bg-surface px-3 py-2 text-xs leading-5 text-muted-strong">
                                    {absence.note}
                                  </p>
                                )}
                              </div>

                              <div className="flex shrink-0 gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleStartEdit(absence)}
                                  disabled={
                                    saving || deletingId === absence.id
                                  }
                                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial"
                                >
                                  <PencilIcon className="h-3.5 w-3.5 text-muted" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => requestDeleteAbsence(absence)}
                                  disabled={
                                    deletingId === absence.id || saving
                                  }
                                  className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/25 bg-surface px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 sm:flex-initial dark:text-red-400"
                                >
                                  <TrashIcon className="h-3.5 w-3.5" />
                                  <span>
                                    {deletingId === absence.id
                                      ? "Deleting..."
                                      : "Delete"}
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        )}
      </PageContainer>

      <ConfirmDialog
        open={absenceToDelete !== null}
        title="Delete absence"
        description={
          absenceToDelete
            ? `Are you sure you want to delete the absence for "${absenceToDelete.courseName}" on ${absenceToDelete.date}? This action cannot be undone.`
            : ""
        }
        variant="danger"
        confirmLabel="Delete absence"
        loading={
          absenceToDelete !== null && deletingId === absenceToDelete.id
        }
        onConfirm={confirmDeleteAbsence}
        onCancel={() => {
          if (!deletingId) {
            setAbsenceToDelete(null);
          }
        }}
      />
    </main>
  );
}
