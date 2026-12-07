"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  PlusIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import { DashboardSkeleton } from "@/app/components/ui/Skeletons";
import StatusBadge, {
  type StatusBadgeVariant,
} from "@/app/components/ui/StatusBadge";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import type { TimetableEntry } from "../semester/timetable-types";
import TodaysClasses from "./TodaysClasses";

type Semester = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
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
  date: string;
  note: string | null;
};

type CourseStatus = {
  label: string;
  variant: StatusBadgeVariant;
};

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);

  const [semester, setSemester] = useState<Semester | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [timetableEntries, setTimetableEntries] = useState<TimetableEntry[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [showSemesterOverview, setShowSemesterOverview] = useState(false);
  const [showAttendanceOverview, setShowAttendanceOverview] = useState(false);
  const [showRecentAbsences, setShowRecentAbsences] = useState(false);
  const semesterOverviewId = useId();
  const attendanceOverviewId = useId();
  const recentAbsencesId = useId();

  // =========================================================
  // LOAD DASHBOARD
  // =========================================================

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setMessage("");

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      setMessage("Please log in first.");
      setLoading(false);
      return;
    }

    // 1. LOAD ACTIVE SEMESTER
    const { data: semesterData, error: semesterError } = await supabase
      .from("semesters")
      .select("id, name, start_date, end_date")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .maybeSingle();

    if (semesterError) {
      setMessage(semesterError.message);
      setLoading(false);
      return;
    }

    // 2. NO ACTIVE SEMESTER
    if (!semesterData) {
      setSemester(null);
      setCourses([]);
      setAbsences([]);
      setTimetableEntries([]);

      setMessage(
        "There is no active semester. Create or activate a semester to start tracking your attendance."
      );

      setLoading(false);
      return;
    }

    // 3. LOAD COURSES FROM ACTIVE SEMESTER ONLY
    const { data: coursesData, error: coursesError } = await supabase
      .from("courses")
      .select("id, name, code, instructor, max_absences")
      .eq("user_id", user.id)
      .eq("semester_id", semesterData.id)
      .order("name");

    if (coursesError) {
      setMessage(coursesError.message);
      setLoading(false);
      return;
    }

    const currentCourses = coursesData ?? [];

    // 4. LOAD ABSENCES FOR ACTIVE SEMESTER COURSES ONLY
    let currentAbsences: Absence[] = [];

    if (currentCourses.length > 0) {
      const courseIds = currentCourses.map((course) => course.id);

      const { data: absencesData, error: absencesError } = await supabase
        .from("absences")
        .select("id, course_id, date, note")
        .eq("user_id", user.id)
        .in("course_id", courseIds)
        .order("date", {
          ascending: false,
        });

      if (absencesError) {
        setMessage(absencesError.message);
        setLoading(false);
        return;
      }

      currentAbsences = absencesData ?? [];
    }

    // 5. LOAD TIMETABLE FOR ACTIVE SEMESTER
    const { data: timetableData, error: timetableError } = await supabase
      .from("timetable_entries")
      .select(
        "id, user_id, semester_id, course_id, day_of_week, start_time, end_time, venue, notes, created_at"
      )
      .eq("user_id", user.id)
      .eq("semester_id", semesterData.id)
      .order("start_time");

    if (timetableError) {
      setMessage(
        `Dashboard loaded, but today's timetable could not be loaded: ${timetableError.message}`
      );
      setTimetableEntries([]);
    } else {
      setTimetableEntries(timetableData ?? []);
    }

    // 6. SAVE CURRENT SEMESTER DATA
    setSemester({
      id: semesterData.id,
      name: semesterData.name,
      start_date: semesterData.start_date,
      end_date: semesterData.end_date,
    });

    setCourses(currentCourses);
    setAbsences(currentAbsences);

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadDashboard();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadDashboard]);

  // =========================================================
  // COURSE HELPERS
  // =========================================================

  function getCourseName(courseId: string) {
    const course = courses.find((item) => item.id === courseId);
    return course?.name ?? "Unknown course";
  }

  function getCourseCode(courseId: string) {
    const course = courses.find((item) => item.id === courseId);
    return course?.code ?? "—";
  }

  function getCourseAbsenceCount(courseId: string) {
    return absences.filter((absence) => absence.course_id === courseId).length;
  }

  function getCourseStatus(course: Course): CourseStatus {
    const absenceCount = getCourseAbsenceCount(course.id);
    const remaining = Math.max(course.max_absences - absenceCount, 0);

    if (remaining === 0) {
      return {
        label: "Limit Reached",
        variant: "danger",
      };
    }

    if (remaining <= 2) {
      return {
        label: "Getting Close",
        variant: "warning",
      };
    }

    return {
      label: "Safe",
      variant: "safe",
    };
  }

  // =========================================================
  // SEMESTER HEALTH
  // =========================================================

  const safeCourses = courses.filter((course) => {
    const remaining = Math.max(
      course.max_absences - getCourseAbsenceCount(course.id),
      0
    );
    return remaining > 2;
  });

  const warningCourses = courses.filter((course) => {
    const remaining = Math.max(
      course.max_absences - getCourseAbsenceCount(course.id),
      0
    );
    return remaining >= 1 && remaining <= 2;
  });

  const limitReachedCourses = courses.filter((course) => {
    const remaining = Math.max(
      course.max_absences - getCourseAbsenceCount(course.id),
      0
    );
    return remaining === 0;
  });

  function getOverallHealth(): {
    title: string;
    description: string;
    alertVariant: "error" | "warning" | "success" | "info";
    badgeVariant: StatusBadgeVariant;
  } {
    if (!semester) {
      return {
        title: "No Active Semester",
        description:
          "Create or activate a semester to start tracking your attendance.",
        alertVariant: "info",
        badgeVariant: "inactive",
      };
    }

    if (limitReachedCourses.length > 0) {
      return {
        title: "Attention Needed",
        description:
          "One or more courses have reached their maximum absence limit.",
        alertVariant: "error",
        badgeVariant: "danger",
      };
    }

    if (warningCourses.length > 0) {
      return {
        title: "Be Careful",
        description:
          "You are getting close to the absence limit in one or more courses.",
        alertVariant: "warning",
        badgeVariant: "warning",
      };
    }

    if (courses.length > 0) {
      return {
        title: "Good",
        description:
          "Your current absence allowance looks comfortable across all courses.",
        alertVariant: "success",
        badgeVariant: "safe",
      };
    }

    return {
      title: "No Courses",
      description: "Add courses to start tracking your semester health.",
      alertVariant: "info",
      badgeVariant: "neutral",
    };
  }

  const overallHealth = getOverallHealth();

  // =========================================================
  // LOADING
  // =========================================================

  if (loading) {
    return (
      <main className="flex-1 bg-background">
        <DashboardSkeleton />
      </main>
    );
  }

  // =========================================================
  // DASHBOARD
  // =========================================================

  return (
    <main className="flex-1 bg-background text-foreground">
      <PageContainer>
        <PageHeader
          eyebrow="Academic overview"
          title="Dashboard"
          description="Monitor your active semester, absence allowances, and today's schedule."
          badge={
            semester ? (
              <StatusBadge variant="active" label={semester.name} />
            ) : (
              <StatusBadge variant="inactive" label="No active semester" />
            )
          }
          actions={
            semester ? (
              <>
                <Link
                  href="/courses"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  <BookOpenIcon className="h-4 w-4 text-muted" />
                  <span>Courses</span>
                </Link>

                <Link
                  href="/absences"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
                >
                  <PlusIcon className="h-4 w-4" />
                  <span>Record absence</span>
                </Link>
              </>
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
            variant={semester ? "warning" : "info"}
            className="mb-6"
            onDismiss={() => setMessage("")}
          >
            {message}
          </AlertBanner>
        )}

        <div className="space-y-6">
          {/* TODAY'S CLASSES (PRIMARY SECTION WHEN ACTIVE SEMESTER EXISTS) */}
          {semester && (
            <TodaysClasses entries={timetableEntries} courses={courses} />
          )}

          {/* COLLAPSIBLE SEMESTER OVERVIEW */}
          <Card padding="none" className="overflow-hidden">
            <button
              type="button"
              onClick={() =>
                setShowSemesterOverview((current) => !current)
              }
              aria-expanded={showSemesterOverview}
              aria-controls={semesterOverviewId}
              className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                    Semester Overview
                  </h2>
                  <StatusBadge
                    variant={overallHealth.badgeVariant}
                    label={overallHealth.title}
                    size="sm"
                  />
                </div>

                <p className="mt-1 text-sm text-muted">
                  {semester
                    ? `${semester.name} · ${courses.length} ${
                        courses.length === 1 ? "course" : "courses"
                      } · ${absences.length} ${
                        absences.length === 1 ? "absence" : "absences"
                      }`
                    : "No active semester selected"}
                </p>
              </div>

              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                <ChevronDownIcon
                  className={`h-4 w-4 transition-transform duration-200 ${
                    showSemesterOverview ? "rotate-180" : ""
                  }`}
                />
              </span>
            </button>

            {showSemesterOverview && (
              <div
                id={semesterOverviewId}
                role="region"
                aria-label="Semester Overview"
                className="border-t border-border p-5 sm:p-6"
              >
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-muted/40 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted">
                          Current semester
                        </p>
                        <CalendarIcon className="h-4 w-4 text-muted" />
                      </div>

                      <p className="mt-2 truncate text-lg font-semibold text-foreground">
                        {semester?.name ?? "No active semester"}
                      </p>

                      <p className="mt-1 text-xs text-muted">
                        {semester
                          ? `${semester.start_date ?? "No start date"} – ${
                              semester.end_date ?? "No end date"
                            }`
                          : "Activate a semester to begin."}
                      </p>
                    </div>

                    <Link
                      href="/semester"
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition hover:opacity-80"
                    >
                      <span>Manage semester</span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-muted/40 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted">
                          Courses
                        </p>
                        <BookOpenIcon className="h-4 w-4 text-muted" />
                      </div>

                      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                        {courses.length}
                      </p>

                      <p className="mt-1 text-xs text-muted">
                        {courses.length === 1
                          ? "Course in active semester"
                          : "Courses in active semester"}
                      </p>
                    </div>

                    <Link
                      href="/courses"
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition hover:opacity-80"
                    >
                      <span>Manage courses</span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-muted/40 p-4">
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-medium uppercase tracking-wider text-muted">
                          Absences logged
                        </p>
                        <ClipboardCheckIcon className="h-4 w-4 text-muted" />
                      </div>

                      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
                        {absences.length}
                      </p>

                      <p className="mt-1 text-xs text-muted">
                        {absences.length === 1
                          ? "Total absence this semester"
                          : "Total absences this semester"}
                      </p>
                    </div>

                    <Link
                      href="/absences"
                      className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition hover:opacity-80"
                    >
                      <span>View absences</span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  <div className="flex flex-col justify-between rounded-xl border border-border bg-surface-muted/40 p-4">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Semester health
                      </p>

                      <div className="mt-2.5">
                        <StatusBadge
                          variant={overallHealth.badgeVariant}
                          label={overallHealth.title}
                        />
                      </div>

                      <p className="mt-2 text-xs leading-5 text-muted">
                        {limitReachedCourses.length > 0
                          ? `${limitReachedCourses.length} at limit`
                          : warningCourses.length > 0
                            ? `${warningCourses.length} getting close`
                            : courses.length > 0
                              ? "All courses within limit"
                              : "Add courses to evaluate"}
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </Card>

          {!semester ? (
            <Card padding="lg" className="text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-muted-strong">
                <CalendarIcon className="h-6 w-6" />
              </div>

              <h2 className="mt-4 text-lg font-semibold text-foreground">
                No active semester selected
              </h2>

              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
                Create or activate a semester to track courses, monitor absence
                allowances, and view today&apos;s scheduled classes.
              </p>

              <div className="mt-6">
                <Link
                  href="/semester"
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
                >
                  <span>Go to Semester</span>
                  <ArrowRightIcon className="h-4 w-4" />
                </Link>
              </div>
            </Card>
          ) : (
            <>

            {/* SEMESTER HEALTH + RECOVERY GUIDANCE */}
            <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
              <Card padding="md">
                <CardHeader className="mb-5">
                  <div>
                    <CardTitle>Semester Health</CardTitle>
                    <p className="mt-1 text-sm text-muted">
                      A quick overview of your current absence situation.
                    </p>
                  </div>

                  <StatusBadge
                    variant={overallHealth.badgeVariant}
                    label={overallHealth.title}
                  />
                </CardHeader>

                <AlertBanner
                  variant={overallHealth.alertVariant}
                  title={overallHealth.title}
                  className="mb-5"
                >
                  {overallHealth.description}
                </AlertBanner>

                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-4">
                    <StatusBadge variant="safe" label="Safe" size="sm" />
                    <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
                      {safeCourses.length}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {safeCourses.length === 1 ? "course" : "courses"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-4">
                    <StatusBadge
                      variant="warning"
                      label="Getting Close"
                      size="sm"
                    />
                    <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
                      {warningCourses.length}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {warningCourses.length === 1 ? "course" : "courses"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-red-500/20 bg-red-500/5 p-4">
                    <StatusBadge
                      variant="danger"
                      label="Limit Reached"
                      size="sm"
                    />
                    <p className="mt-3 text-2xl font-semibold tracking-tight text-foreground">
                      {limitReachedCourses.length}
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      {limitReachedCourses.length === 1 ? "course" : "courses"}
                    </p>
                  </div>
                </div>
              </Card>

              <Card padding="md">
                <div className="mb-5">
                  <CardTitle>Recovery Recommendations</CardTitle>
                  <p className="mt-1 text-sm text-muted">
                    Simple guidance based on your current absence limits.
                  </p>
                </div>

                {courses.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 p-5 text-center">
                    <p className="text-sm text-muted">
                      Add courses to receive attendance guidance.
                    </p>
                    <Link
                      href="/courses"
                      className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-accent transition hover:opacity-80"
                    >
                      <span>Add courses</span>
                      <ArrowRightIcon className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {limitReachedCourses.map((course) => (
                      <AlertBanner
                        key={`limit-${course.id}`}
                        variant="error"
                        title={course.name}
                      >
                        You have reached the maximum absence limit. Avoid
                        further absences in this course.
                      </AlertBanner>
                    ))}

                    {warningCourses.map((course) => {
                      const remaining = Math.max(
                        course.max_absences - getCourseAbsenceCount(course.id),
                        0
                      );

                      return (
                        <AlertBanner
                          key={`warning-${course.id}`}
                          variant="warning"
                          title={course.name}
                        >
                          Only {remaining}{" "}
                          {remaining === 1 ? "absence" : "absences"} remaining.
                          Try to avoid unnecessary absences.
                        </AlertBanner>
                      );
                    })}

                    {safeCourses.length > 0 &&
                      limitReachedCourses.length === 0 &&
                      warningCourses.length === 0 && (
                        <AlertBanner
                          variant="success"
                          title="You're doing well"
                        >
                          All of your courses currently have a comfortable
                          absence allowance.
                        </AlertBanner>
                      )}
                  </div>
                )}
              </Card>
            </div>

            {/* ATTENDANCE OVERVIEW */}
            <Card padding="none" className="overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between">
                <button
                  type="button"
                  onClick={() =>
                    setShowAttendanceOverview((current) => !current)
                  }
                  aria-expanded={showAttendanceOverview}
                  aria-controls={attendanceOverviewId}
                  className="flex min-w-0 flex-1 items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
                >
                  <div className="min-w-0">
                    <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                      Attendance Overview
                    </h2>
                    <p className="mt-1 text-sm text-muted">
                      See your absence allowance for each course.
                    </p>
                  </div>

                  <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                    <ChevronDownIcon
                      className={`h-4 w-4 transition-transform duration-200 ${
                        showAttendanceOverview ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                <div className="border-t border-border px-5 py-3 sm:border-t-0 sm:border-l sm:px-5 sm:py-0">
                  <Link
                    href="/courses"
                    className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-medium text-accent transition hover:opacity-80"
                  >
                    <span>Manage courses</span>
                    <ArrowRightIcon className="h-4 w-4" />
                  </Link>
                </div>
              </div>

              {showAttendanceOverview && (
                <div
                  id={attendanceOverviewId}
                  role="region"
                  aria-label="Attendance Overview"
                  className="border-t border-border p-5 sm:p-6"
                >
                  {courses.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 px-5 py-8 text-center">
                      <p className="text-sm font-medium text-foreground">
                        No courses added for this semester
                      </p>
                      <p className="mt-1 text-sm text-muted">
                        Add your courses to start monitoring absence limits.
                      </p>
                      <Link
                        href="/courses"
                        className="mt-4 inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground transition hover:opacity-90"
                      >
                        <PlusIcon className="h-4 w-4" />
                        <span>Add courses</span>
                      </Link>
                    </div>
                  ) : (
                    <div className="grid gap-4 md:grid-cols-2">
                      {courses.map((course) => {
                        const absenceCount = getCourseAbsenceCount(course.id);
                        const remaining = Math.max(
                          course.max_absences - absenceCount,
                          0
                        );
                        const status = getCourseStatus(course);
                        const percentage =
                          course.max_absences > 0
                            ? Math.min(
                                (absenceCount / course.max_absences) * 100,
                                100
                              )
                            : 0;

                        return (
                          <div
                            key={course.id}
                            className="rounded-xl border border-border bg-surface-muted/40 p-5"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <h3 className="truncate text-base font-semibold text-foreground">
                                  {course.name}
                                </h3>
                                <p className="mt-0.5 font-mono text-xs text-muted">
                                  {course.code}
                                </p>
                              </div>

                              <StatusBadge
                                variant={status.variant}
                                label={status.label}
                                size="sm"
                              />
                            </div>

                            <div className="mt-4">
                              <div className="mb-1.5 flex items-center justify-between text-xs">
                                <span className="text-muted">Absences used</span>
                                <span className="font-semibold text-foreground">
                                  {absenceCount} / {course.max_absences}
                                </span>
                              </div>

                              <div className="h-2 overflow-hidden rounded-full bg-border">
                                <div
                                  className={`h-full rounded-full transition-all ${
                                    remaining === 0
                                      ? "bg-danger"
                                      : remaining <= 2
                                        ? "bg-warning"
                                        : "bg-success"
                                  }`}
                                  style={{
                                    width: `${percentage}%`,
                                  }}
                                />
                              </div>
                            </div>

                            <div className="mt-4 flex items-center justify-between gap-2 text-sm">
                              <p className="font-medium text-foreground">
                                {remaining}{" "}
                                {remaining === 1 ? "absence" : "absences"}{" "}
                                remaining
                              </p>

                              {remaining === 0 && (
                                <span className="text-xs font-semibold text-danger">
                                  No more absences
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* RECENT ABSENCES */}
            <Card padding="none" className="overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRecentAbsences((current) => !current)}
                aria-expanded={showRecentAbsences}
                aria-controls={recentAbsencesId}
                className="flex w-full items-center justify-between gap-4 p-5 text-left transition hover:bg-surface-muted/40 sm:p-6"
              >
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-foreground sm:text-xl">
                    Recent Absences
                  </h2>

                  <p className="mt-1 text-sm text-muted">
                    {absences.length === 0
                      ? "No absences recorded for the current semester."
                      : `${Math.min(absences.length, 5)} recent ${
                          Math.min(absences.length, 5) === 1
                            ? "absence"
                            : "absences"
                        }`}
                  </p>
                </div>

                <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-muted-strong">
                  <ChevronDownIcon
                    className={`h-4 w-4 transition-transform duration-200 ${
                      showRecentAbsences ? "rotate-180" : ""
                    }`}
                  />
                </span>
              </button>

              {showRecentAbsences && (
                <div
                  id={recentAbsencesId}
                  role="region"
                  aria-label="Recent Absences"
                  className="border-t border-border p-5 sm:p-6"
                >
                  {absences.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 p-5 text-center">
                      <p className="text-sm text-muted">
                        No absences recorded for the current semester.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {absences.slice(0, 5).map((absence) => (
                        <div
                          key={absence.id}
                          className="flex flex-col gap-2 rounded-xl border border-border bg-surface-muted/40 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {getCourseName(absence.course_id)}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-muted">
                              {getCourseCode(absence.course_id)}
                            </p>
                          </div>

                          <div className="text-left sm:text-right">
                            <p className="text-sm font-medium text-foreground">
                              {absence.date}
                            </p>
                            {absence.note && (
                              <p className="mt-0.5 max-w-xs truncate text-xs text-muted">
                                {absence.note}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="mt-4">
                    <Link
                      href="/absences"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-accent transition hover:opacity-80"
                    >
                      <span>View all absences</span>
                      <ArrowRightIcon className="h-4 w-4" />
                    </Link>
                  </div>
                </div>
              )}
            </Card>
            </>
          )}
        </div>
      </PageContainer>
    </main>
  );
}
