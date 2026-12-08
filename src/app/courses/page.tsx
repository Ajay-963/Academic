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
import { CoursesSkeleton } from "@/app/components/ui/Skeletons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { getCourseAllowanceBadgeState } from "@/lib/analytics/course-ui-status";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";

type Course = {
  id: string;
  name: string;
  code: string;
  instructor: string | null;
  max_absences: number;
  absence_count: number;
};

type Semester = {
  id: string;
  name: string;
};

type Absence = {
  id: string;
  course_id: string;
};

function sortCoursesByName(list: Course[]): Course[] {
  return [...list].sort((a, b) => a.name.localeCompare(b.name));
}

function classifyCourseDbError(
  err: { code?: string; message?: string },
  courseCode: string,
  semesterName: string
): string {
  const code = (err.code ?? "").toUpperCase();
  const msg = err.message ?? "";
  const msgLower = msg.toLowerCase();

  if (code === "23505" || msgLower.includes("courses_code_unique_per_semester")) {
    return `A course with code "${courseCode}" already exists in ${semesterName}. Please use a different course code.`;
  }

  return msg || "Unable to save course right now. Please try again.";
}

export default function CoursesPage() {
  const supabase = useMemo(() => createClient(), []);

  const [semester, setSemester] = useState<Semester | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [instructor, setInstructor] = useState("");
  const [maxAbsences, setMaxAbsences] = useState("0");

  const [message, setMessage] = useState("");
  const [messageVariant, setMessageVariant] =
    useState<AlertBannerVariant>("info");

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [courseToDelete, setCourseToDelete] = useState<Course | null>(null);
  const [showCourses, setShowCourses] = useState(false);
  const coursesRegionId = useId();

  function showMessage(text: string, variant: AlertBannerVariant) {
    setMessageVariant(variant);
    setMessage(text);
  }

  // =========================================================
  // LOAD DATA
  // =========================================================

  const loadData = useCallback(async () => {
    setMessage("");

    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      // 1. GET ACTIVE SEMESTER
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

      // 2. NO ACTIVE SEMESTER
      if (!semesterData) {
        setSemester(null);
        setCourses([]);
        showMessage("Please create or activate a semester first.", "info");
        return;
      }

      setSemester(semesterData);

      // 3. GET COURSES FOR ACTIVE SEMESTER ONLY
      const { data: courseData, error: courseError } = await supabase
        .from("courses")
        .select("id, name, code, instructor, max_absences")
        .eq("user_id", user.id)
        .eq("semester_id", semesterData.id)
        .order("name");

      if (courseError) {
        showMessage(courseError.message, "error");
        return;
      }

      const coursesList = courseData ?? [];

      // 4. GET ABSENCES FOR ACTIVE SEMESTER COURSES ONLY
      let absences: Absence[] = [];

      if (coursesList.length > 0) {
        const courseIds = coursesList.map((course) => course.id);

        const { data: absenceData, error: absenceError } = await supabase
          .from("absences")
          .select("id, course_id")
          .eq("user_id", user.id)
          .in("course_id", courseIds);

        if (absenceError) {
          showMessage(absenceError.message, "error");
          return;
        }

        absences = absenceData ?? [];
      }

      // 5. COUNT ABSENCES FOR EACH COURSE
      const coursesWithCounts: Course[] = coursesList.map((course) => {
        const absenceCount = absences.filter(
          (absence) => absence.course_id === course.id
        ).length;

        return {
          ...course,
          absence_count: absenceCount,
        };
      });

      setCourses(coursesWithCounts);
    } finally {
      setInitialLoading(false);
    }
  }, [supabase]);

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
  // FORM HELPERS
  // =========================================================

  function resetForm() {
    setName("");
    setCode("");
    setInstructor("");
    setMaxAbsences("0");
    setEditingId(null);
  }

  function startEditing(course: Course) {
    setEditingId(course.id);
    setName(course.name);
    setCode(course.code);
    setInstructor(course.instructor ?? "");
    setMaxAbsences(String(course.max_absences));
    setMessage("");

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  // =========================================================
  // CREATE / UPDATE COURSE
  // =========================================================

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading || deletingId !== null) {
      return;
    }

    if (!semester) {
      showMessage("Please create or activate a semester first.", "error");
      return;
    }

    const trimmedName = name.trim();
    const trimmedCode = code.trim();
    const trimmedInstructor = instructor.trim();
    const parsedMaxAbsences = Number(maxAbsences);

    if (!trimmedName) {
      showMessage("Course name is required.", "error");
      return;
    }

    if (!trimmedCode) {
      showMessage("Course code is required.", "error");
      return;
    }

    if (!Number.isInteger(parsedMaxAbsences) || parsedMaxAbsences < 0) {
      showMessage(
        "Maximum allowed absences must be a non-negative whole number.",
        "error"
      );
      return;
    }

    if (editingId) {
      const currentCourse = courses.find((course) => course.id === editingId);

      if (!currentCourse) {
        showMessage("Course not found.", "error");
        return;
      }

      // Don't allow changing the limit below the number of absences already recorded.
      if (parsedMaxAbsences < currentCourse.absence_count) {
        showMessage(
          `Maximum allowed absences cannot be less than the ${currentCourse.absence_count} absences already recorded for this course.`,
          "error"
        );
        return;
      }
    }

    setLoading(true);
    setMessage("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      // UPDATE
      if (editingId) {
        const { data, error } = await supabase
          .from("courses")
          .update({
            name: trimmedName,
            code: trimmedCode,
            instructor: trimmedInstructor || null,
            max_absences: parsedMaxAbsences,
          })
          .eq("id", editingId)
          .eq("user_id", user.id)
          .eq("semester_id", semester.id)
          .select("id, name, code, instructor, max_absences")
          .single();

        if (error) {
          showMessage(
            classifyCourseDbError(error, trimmedCode, semester.name),
            "error"
          );
          return;
        }

        setCourses((currentCourses) =>
          sortCoursesByName(
            currentCourses.map((course) =>
              course.id === editingId
                ? {
                    ...data,
                    absence_count: course.absence_count,
                  }
                : course
            )
          )
        );

        showMessage("Course updated successfully!", "success");
        resetForm();
        return;
      }

      // CREATE
      const { data, error } = await supabase
        .from("courses")
        .insert({
          user_id: user.id,
          semester_id: semester.id,
          name: trimmedName,
          code: trimmedCode,
          instructor: trimmedInstructor || null,
          max_absences: parsedMaxAbsences,
        })
        .select("id, name, code, instructor, max_absences")
        .single();

      if (error) {
        showMessage(
          classifyCourseDbError(error, trimmedCode, semester.name),
          "error"
        );
        return;
      }

      const newCourse: Course = {
        ...data,
        absence_count: 0,
      };

      setCourses((currentCourses) =>
        sortCoursesByName([...currentCourses, newCourse])
      );

      showMessage("Course created successfully!", "success");
      resetForm();
    } catch (caughtError) {
      console.error("SAVE COURSE ERROR:", caughtError);
      showMessage(
        caughtError instanceof Error
          ? caughtError.message
          : "Network error while saving course. Please try again.",
        "error"
      );
    } finally {
      setLoading(false);
    }
  }

  // =========================================================
  // DELETE COURSE
  // =========================================================

  function requestDelete(course: Course) {
    if (loading || deletingId !== null) {
      return;
    }

    if (course.absence_count > 0) {
      showMessage(
        `Cannot delete "${course.name}" because it has ${course.absence_count} recorded absence(s). Edit the course instead, or remove its absence records first.`,
        "error"
      );
      return;
    }

    setCourseToDelete(course);
  }

  async function confirmDelete() {
    if (!courseToDelete || deletingId !== null || loading) {
      return;
    }

    const course = courseToDelete;
    setDeletingId(course.id);
    setMessage("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        showMessage("You are not logged in.", "error");
        return;
      }

      if (!semester) {
        showMessage("There is no active semester.", "error");
        return;
      }

      // Check for absence history. We deliberately do NOT automatically delete absence records.
      const { count, error: absenceError } = await supabase
        .from("absences")
        .select("id", {
          count: "exact",
          head: true,
        })
        .eq("user_id", user.id)
        .eq("course_id", course.id);

      if (absenceError) {
        showMessage(absenceError.message, "error");
        return;
      }

      if ((count ?? 0) > 0) {
        showMessage(
          `Cannot delete "${course.name}" because it has ${count} recorded absence(s). Edit the course instead, or remove its absence records first.`,
          "error"
        );
        return;
      }

      const { error } = await supabase
        .from("courses")
        .delete()
        .eq("id", course.id)
        .eq("user_id", user.id)
        .eq("semester_id", semester.id);

      if (error) {
        console.error("DELETE COURSE ERROR:", error);
        showMessage(`Unable to delete course: ${error.message}`, "error");
        return;
      }

      setCourses((currentCourses) =>
        currentCourses.filter((item) => item.id !== course.id)
      );

      if (editingId === course.id) {
        resetForm();
      }

      showMessage("Course deleted successfully.", "success");
    } catch (caughtError) {
      console.error("DELETE COURSE ERROR:", caughtError);
      showMessage(
        caughtError instanceof Error
          ? `Unable to delete course: ${caughtError.message}`
          : "Network error while deleting course. Please try again.",
        "error"
      );
    } finally {
      setDeletingId(null);
      setCourseToDelete(null);
    }
  }

  // =========================================================
  // LOADING
  // =========================================================

  if (initialLoading) {
    return (
      <main className="flex-1 bg-background">
        <CoursesSkeleton />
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
          eyebrow="Curriculum"
          title="Courses"
          description="Manage courses and absence limits for your active semester."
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
                href="/absences"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
              >
                <ClipboardCheckIcon className="h-4 w-4 text-muted" />
                <span>Absences</span>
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

        {!semester ? (
          <Card padding="lg" className="text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-muted-strong">
              <CalendarIcon className="h-6 w-6" />
            </div>

            <h2 className="mt-4 text-lg font-semibold text-foreground">
              No active semester
            </h2>

            <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
              Create or activate a semester before adding and managing courses.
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
          <div className="grid items-start gap-6 lg:grid-cols-[380px_1fr]">
            {/* ADD / EDIT COURSE FORM */}
            <Card padding="md" className="lg:sticky lg:top-24">
              <CardHeader className="mb-5">
                <div>
                  <CardTitle>
                    {editingId ? "Edit Course" : "Add Course"}
                  </CardTitle>
                  <p className="mt-1 text-sm text-muted">
                    {editingId
                      ? "Update course details or adjust the absence limit."
                      : `Adding to ${semester.name}`}
                  </p>
                </div>

                {editingId && (
                  <StatusBadge variant="ongoing" label="Editing" size="sm" />
                )}
              </CardHeader>

              <form onSubmit={handleSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="name"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Course name
                  </label>

                  <input
                    id="name"
                    type="text"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    placeholder="e.g. Computer Networks"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="code"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Course code
                  </label>

                  <input
                    id="code"
                    type="text"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                    placeholder="e.g. CS301"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="instructor"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Instructor{" "}
                    <span className="font-normal text-muted">(optional)</span>
                  </label>

                  <input
                    id="instructor"
                    type="text"
                    value={instructor}
                    onChange={(event) => setInstructor(event.target.value)}
                    placeholder="e.g. Dr. Sharma"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="maxAbsences"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Maximum allowed absences
                  </label>

                  <input
                    id="maxAbsences"
                    type="number"
                    min="0"
                    step="1"
                    value={maxAbsences}
                    onChange={(event) => setMaxAbsences(event.target.value)}
                    required
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />

                  {editingId && (
                    <p className="mt-1.5 text-xs text-muted">
                      The limit cannot be reduced below the number of absences
                      already recorded.
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <button
                    type="submit"
                    disabled={loading}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {!editingId && <PlusIcon className="h-4 w-4" />}
                    <span>
                      {loading
                        ? editingId
                          ? "Saving..."
                          : "Creating..."
                        : editingId
                          ? "Save changes"
                          : "Create course"}
                    </span>
                  </button>

                  {editingId && (
                    <button
                      type="button"
                      onClick={() => {
                        resetForm();
                        setMessage("");
                      }}
                      disabled={loading}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              </form>
            </Card>

            {/* YOUR COURSES */}
            <Card padding="none" className="overflow-hidden">
              <button
                type="button"
                onClick={() => setShowCourses((current) => !current)}
                aria-expanded={showCourses}
                aria-controls={coursesRegionId}
                className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      Your Courses
                    </h2>
                    {courses.length > 0 && (
                      <StatusBadge
                        variant="neutral"
                        label={`${courses.length} total`}
                        showDot={false}
                        size="sm"
                      />
                    )}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {courses.length === 0
                      ? "Courses added to this semester will appear here."
                      : `${courses.length} ${
                          courses.length === 1 ? "course" : "courses"
                        } in ${semester.name}`}
                  </p>
                </div>

                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                  <ChevronDownIcon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      showCourses ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {showCourses && (
                <div
                  id={coursesRegionId}
                  role="region"
                  aria-label="Your Courses"
                  className="border-t border-border p-5 sm:p-6"
                >
                  {courses.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 px-5 py-10 text-center">
                      <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
                        <BookOpenIcon className="h-5 w-5" />
                      </div>
                      <p className="mt-3 text-sm font-semibold text-foreground">
                        No courses added yet
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        Add your first course using the form to start tracking
                        absences.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {courses.map((course) => {
                        const allowanceUi = getCourseAllowanceBadgeState(
                          course.max_absences,
                          course.absence_count
                        );
                        const remaining = allowanceUi.remaining;

                        const percentage =
                          course.max_absences > 0
                            ? Math.min(
                                (course.absence_count / course.max_absences) *
                                  100,
                                100
                              )
                            : allowanceUi.isExceeded
                              ? 100
                              : 0;

                        const isEditingThis = editingId === course.id;

                        return (
                          <div
                            key={course.id}
                            className={`rounded-xl border p-5 transition ${
                              isEditingThis
                                ? "border-accent bg-surface"
                                : "border-border bg-surface-muted/40"
                            }`}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-base font-semibold text-foreground">
                                    {course.name}
                                  </h3>
                                  <span className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs font-medium text-muted-strong">
                                    {course.code}
                                  </span>
                                </div>

                                {course.instructor && (
                                  <p className="mt-1 text-sm text-muted">
                                    Instructor: {course.instructor}
                                  </p>
                                )}
                              </div>

                              <StatusBadge
                                variant={allowanceUi.badgeVariant}
                                label={allowanceUi.label}
                                size="sm"
                              />
                            </div>

                            {/* STATS & PROGRESS */}
                            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface p-3 text-center">
                              <div>
                                <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                                  Allowed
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
                                  {course.absence_count}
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

                            <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-border">
                              <div
                                className={`h-full rounded-full transition-all ${
                                  allowanceUi.badgeVariant === "danger"
                                    ? "bg-danger"
                                    : allowanceUi.badgeVariant === "warning"
                                      ? "bg-warning"
                                      : allowanceUi.badgeVariant === "neutral"
                                        ? "bg-muted"
                                        : "bg-success"
                                }`}
                                style={{
                                  width: `${percentage}%`,
                                }}
                              />
                            </div>

                            {allowanceUi.requiresAttention && (
                              <AlertBanner variant="error" className="mt-4">
                                {allowanceUi.isExceeded
                                  ? "Absence allowance exceeded."
                                  : "Maximum absence limit reached."}
                              </AlertBanner>
                            )}

                            {allowanceUi.isNoAllowance &&
                              !allowanceUi.isExceeded && (
                                <AlertBanner variant="info" className="mt-4">
                                  No absences allowed in this course (0 allowed,
                                  0 logged).
                                </AlertBanner>
                              )}

                            {allowanceUi.isGettingClose && (
                              <AlertBanner variant="warning" className="mt-4">
                                Warning: only {remaining}{" "}
                                {remaining === 1 ? "absence" : "absences"}{" "}
                                remaining.
                              </AlertBanner>
                            )}

                            <div className="mt-4 flex flex-wrap gap-2.5">
                              <button
                                type="button"
                                onClick={() => startEditing(course)}
                                disabled={loading || deletingId === course.id}
                                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3 py-2 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                              >
                                <PencilIcon className="h-3.5 w-3.5 text-muted" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => requestDelete(course)}
                                disabled={deletingId === course.id || loading}
                                className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl border border-red-500/25 bg-surface px-3 py-2 text-xs font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                              >
                                <TrashIcon className="h-3.5 w-3.5" />
                                <span>
                                  {deletingId === course.id
                                    ? "Deleting..."
                                    : "Delete"}
                                </span>
                              </button>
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
        open={courseToDelete !== null}
        title="Delete course"
        description={
          courseToDelete
            ? `Are you sure you want to delete "${courseToDelete.name}"? This action cannot be undone.`
            : ""
        }
        variant="danger"
        confirmLabel="Delete course"
        loading={
          courseToDelete !== null && deletingId === courseToDelete.id
        }
        onConfirm={confirmDelete}
        onCancel={() => {
          if (!deletingId) {
            setCourseToDelete(null);
          }
        }}
      />
    </main>
  );
}
