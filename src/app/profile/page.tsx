"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card, CardTitle } from "@/app/components/ui/Card";
import {
  AcademicCapIcon,
  BookOpenIcon,
  CalendarIcon,
  MailIcon,
  PencilIcon,
  SettingsIcon,
  UserIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import { ProfileSkeleton } from "@/app/components/ui/Skeletons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import {
  CURRENT_YEAR_OPTIONS,
  MAX_ACADEMIC_YEAR,
  MIN_ACADEMIC_YEAR,
  formatStudyYear,
  getDynamicGraduationMinYear,
  getInlineAcademicTimelineError,
  getProgramDurationYears,
  validateStudentProfileInput,
} from "@/lib/student-profile";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";

type Profile = {
  full_name: string | null;
  college_name: string | null;
  program: string | null;
  department: string | null;
  current_year: number | null;
  admission_year: number | null;
  expected_graduation_year: number | null;
  created_at: string;
  updated_at: string;
};

type Semester = {
  id: string;
  name: string;
  is_active: boolean;
};

type Course = {
  id: string;
  name: string;
  code: string;
};

type SupabaseErrorLike = {
  name?: string;
  code?: string;
  status?: number;
  message?: string;
  details?: string;
  hint?: string;
};

const PROFILE_SELECT_COLUMNS =
  "full_name, college_name, program, department, current_year, admission_year, expected_graduation_year, created_at, updated_at";

function extractErrorInfo(err: unknown): SupabaseErrorLike {
  if (!err || typeof err !== "object") {
    return { message: typeof err === "string" ? err : undefined };
  }

  const record = err as Record<string, unknown>;
  return {
    name: typeof record.name === "string" ? record.name : undefined,
    code: typeof record.code === "string" ? record.code : undefined,
    status: typeof record.status === "number" ? record.status : undefined,
    message: typeof record.message === "string" ? record.message : undefined,
    details: typeof record.details === "string" ? record.details : undefined,
    hint: typeof record.hint === "string" ? record.hint : undefined,
  };
}

function isNetworkFailure(info: SupabaseErrorLike): boolean {
  const msg = (info.message ?? "").toLowerCase();
  const name = (info.name ?? "").toLowerCase();

  return (
    name.includes("retryablefetch") ||
    (name === "typeerror" && msg.includes("fetch")) ||
    msg.includes("failed to fetch") ||
    msg.includes("networkerror") ||
    msg.includes("network request failed") ||
    msg.includes("load failed") ||
    info.status === 0 ||
    (typeof info.status === "number" && info.status >= 500)
  );
}

function isSessionMissingOrExpiredError(info: SupabaseErrorLike): boolean {
  const msg = (info.message ?? "").toLowerCase();
  const name = (info.name ?? "").toLowerCase();
  const code = (info.code ?? "").toLowerCase();

  return (
    name === "authsessionmissingerror" ||
    code === "session_not_found" ||
    code === "refresh_token_not_found" ||
    info.status === 401 ||
    msg.includes("auth session missing") ||
    msg.includes("jwt expired") ||
    msg.includes("session not found") ||
    msg.includes("invalid jwt")
  );
}

function classifyProfileUpdateError(err: unknown): string {
  const info = extractErrorInfo(err);
  const code = (info.code ?? "").toUpperCase();
  const msg = (info.message ?? "").trim();
  const msgLower = msg.toLowerCase();

  if (isNetworkFailure(info)) {
    return "Network error while saving your profile. Your changes have been preserved — please check your connection and try again.";
  }

  if (isSessionMissingOrExpiredError(info)) {
    return "Your session has expired. Please log in again.";
  }

  if (code === "23514") {
    if (
      msgLower.includes("graduation") ||
      msgLower.includes("current_year") ||
      msgLower.includes("admission_year")
    ) {
      return "Your academic timeline values violate database constraints. Please check your admission year, expected graduation year, and current year of study.";
    }
    return "One or more fields did not meet the required constraints. Please review your entries and try again.";
  }

  if (code === "22P02") {
    return "Invalid numeric value entered for an academic year field.";
  }

  if (code === "23502") {
    return "A required profile field is missing. Please fill in all required fields.";
  }

  if (code.startsWith("23")) {
    return msg || "Could not save changes due to a data validation conflict.";
  }

  if (
    code === "42501" ||
    info.status === 403 ||
    msgLower.includes("row-level security") ||
    msgLower.includes("permission denied")
  ) {
    return "You do not have permission to update this profile. Make sure you are signed in to your own account.";
  }

  if (code === "PGRST116") {
    return "Unable to locate your profile record for update. Please refresh the page and try again.";
  }

  return msg
    ? `Unable to update profile: ${msg}`
    : "Unable to update profile right now. Please try again.";
}

export default function ProfilePage() {
  const supabase = useMemo(() => createClient(), []);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [userEmail, setUserEmail] = useState("");

  const [activeSemester, setActiveSemester] = useState<Semester | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);

  const [fullName, setFullName] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [program, setProgram] = useState("");
  const [department, setDepartment] = useState("");
  const [currentYear, setCurrentYear] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [expectedGraduationYear, setExpectedGraduationYear] = useState("");

  const [isEditing, setIsEditing] = useState(false);
  const [hasSubmittedEdit, setHasSubmittedEdit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const syncFormFromProfile = useCallback((data: Profile | null) => {
    setFullName(data?.full_name ?? "");
    setCollegeName(data?.college_name ?? "");
    setProgram(data?.program ?? "");
    setDepartment(data?.department ?? "");
    setCurrentYear(
      data?.current_year !== null && data?.current_year !== undefined
        ? String(data.current_year)
        : ""
    );
    setAdmissionYear(
      data?.admission_year !== null && data?.admission_year !== undefined
        ? String(data.admission_year)
        : ""
    );
    setExpectedGraduationYear(
      data?.expected_graduation_year !== null &&
        data?.expected_graduation_year !== undefined
        ? String(data.expected_graduation_year)
        : ""
    );
  }, []);

  const graduationMinYear = useMemo(
    () => getDynamicGraduationMinYear(admissionYear),
    [admissionYear]
  );

  const inlineTimelineError = useMemo(
    () =>
      isEditing
        ? getInlineAcademicTimelineError(
            {
              currentYear,
              admissionYear,
              expectedGraduationYear,
            },
            hasSubmittedEdit
          )
        : null,
    [
      isEditing,
      currentYear,
      admissionYear,
      expectedGraduationYear,
      hasSubmittedEdit,
    ]
  );

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setMessage("");
    setError("");

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        setError("Please log in to view your profile.");
        return;
      }

      setUserEmail(user.email ?? "");

      const { data: profileData, error: profileError } = await supabase
        .from("profiles")
        .select(PROFILE_SELECT_COLUMNS)
        .eq("id", user.id)
        .maybeSingle<Profile>();

      if (profileError) {
        setError(profileError.message);
        return;
      }

      setProfile(profileData);
      syncFormFromProfile(profileData);

      const { data: semesterData, error: semesterError } = await supabase
        .from("semesters")
        .select("id, name, is_active")
        .eq("user_id", user.id)
        .eq("is_active", true)
        .maybeSingle();

      if (semesterError) {
        setError(semesterError.message);
        return;
      }

      setActiveSemester(semesterData);

      if (semesterData) {
        const { data: courseData, error: courseError } = await supabase
          .from("courses")
          .select("id, name, code")
          .eq("user_id", user.id)
          .eq("semester_id", semesterData.id)
          .order("name");

        if (courseError) {
          setError(courseError.message);
          return;
        }

        setCourses(courseData ?? []);
      } else {
        setCourses([]);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, syncFormFromProfile]);

  useEffect(() => {
    let cancelled = false;

    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadProfile();
      }
    });

    return () => {
      cancelled = true;
    };
  }, [loadProfile]);

  function handleStartEditing() {
    syncFormFromProfile(profile);
    setHasSubmittedEdit(false);
    setMessage("");
    setError("");
    setIsEditing(true);
  }

  function handleCancelEditing() {
    if (saving) {
      return;
    }

    syncFormFromProfile(profile);
    setHasSubmittedEdit(false);
    setMessage("");
    setError("");
    setIsEditing(false);
  }

  async function resolveAuthenticatedUserId(): Promise<
    { ok: true; userId: string } | { ok: false; error: string }
  > {
    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (user) {
      return { ok: true, userId: user.id };
    }

    if (userError) {
      const info = extractErrorInfo(userError);

      if (isNetworkFailure(info)) {
        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (session?.user) {
          return { ok: true, userId: session.user.id };
        }

        return {
          ok: false,
          error:
            "Network error while verifying your account. Your changes have been preserved — please check your connection and try again.",
        };
      }

      if (isSessionMissingOrExpiredError(info)) {
        return {
          ok: false,
          error: "Your session has expired. Please log in again.",
        };
      }
    }

    const {
      data: { session },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (session?.user) {
      return { ok: true, userId: session.user.id };
    }

    if (sessionError) {
      const sessionInfo = extractErrorInfo(sessionError);
      if (isNetworkFailure(sessionInfo)) {
        return {
          ok: false,
          error:
            "Network error while verifying your account. Please check your connection and try again.",
        };
      }
      if (!isSessionMissingOrExpiredError(sessionInfo)) {
        return {
          ok: false,
          error:
            sessionInfo.message ||
            "Unable to verify your account right now. Please try again.",
        };
      }
    }

    return {
      ok: false,
      error: "Your session has expired. Please log in again.",
    };
  }

  async function handleSaveProfile() {
    if (saving) {
      return;
    }

    setHasSubmittedEdit(true);

    const validation = validateStudentProfileInput({
      fullName,
      collegeName,
      program,
      department,
      currentYear,
      admissionYear,
      expectedGraduationYear,
    });

    if (!validation.ok) {
      setError(validation.error);
      return;
    }

    setSaving(true);
    setMessage("");
    setError("");

    try {
      const authResult = await resolveAuthenticatedUserId();
      if (!authResult.ok) {
        setError(authResult.error);
        return;
      }

      const { data, error: updateError } = await supabase
        .from("profiles")
        .update({
          full_name: validation.data.full_name,
          college_name: validation.data.college_name,
          program: validation.data.program,
          department: validation.data.department,
          current_year: validation.data.current_year,
          admission_year: validation.data.admission_year,
          expected_graduation_year: validation.data.expected_graduation_year,
          updated_at: new Date().toISOString(),
        })
        .eq("id", authResult.userId)
        .select(PROFILE_SELECT_COLUMNS)
        .single<Profile>();

      if (updateError) {
        setError(classifyProfileUpdateError(updateError));
        return;
      }

      setProfile(data);
      syncFormFromProfile(data);
      setHasSubmittedEdit(false);
      setIsEditing(false);
      setMessage("Profile updated successfully.");
      window.dispatchEvent(new Event("academic:profile-updated"));
    } catch (caughtError) {
      console.error("PROFILE UPDATE ERROR:", caughtError);
      setError(classifyProfileUpdateError(caughtError));
    } finally {
      setSaving(false);
    }
  }

  function getInitials(name: string) {
    const parts = name.trim().split(/\s+/).filter(Boolean);

    if (parts.length === 0) {
      return "A";
    }

    if (parts.length === 1) {
      return parts[0].slice(0, 1).toUpperCase();
    }

    return `${parts[0].slice(0, 1)}${
      parts[parts.length - 1].slice(0, 1)
    }`.toUpperCase();
  }

  function formatDate(dateString: string | undefined) {
    if (!dateString) {
      return "—";
    }

    const date = new Date(dateString);

    if (Number.isNaN(date.getTime())) {
      return "—";
    }

    return date.toLocaleDateString(undefined, {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  }

  if (loading) {
    return (
      <main className="flex-1 bg-background">
        <ProfileSkeleton />
      </main>
    );
  }

  const displayName = profile?.full_name?.trim() || "Academic Student";
  const programDuration = getProgramDurationYears(
    profile?.admission_year,
    profile?.expected_graduation_year
  );
  const hasIncompleteEducationalInfo =
    !profile?.program?.trim() ||
    !profile?.department?.trim() ||
    profile?.current_year === null ||
    profile?.current_year === undefined ||
    profile?.admission_year === null ||
    profile?.admission_year === undefined ||
    profile?.expected_graduation_year === null ||
    profile?.expected_graduation_year === undefined;

  return (
    <main className="flex-1 bg-background text-foreground">
      <PageContainer>
        <PageHeader
          eyebrow="Account"
          title="Your profile"
          description="Manage your personal information, educational background, and active academic workspace."
          actions={
            <div className="flex flex-wrap items-center gap-2.5">
              {!isEditing && (
                <button
                  type="button"
                  onClick={handleStartEditing}
                  className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
                >
                  <PencilIcon className="h-4 w-4" />
                  <span>Edit profile</span>
                </button>
              )}

              <Link
                href="/settings"
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
              >
                <SettingsIcon className="h-4 w-4 text-muted" />
                <span>Account settings</span>
              </Link>
            </div>
          }
        />

        {/* PROFILE HERO */}
        <Card padding="md" className="mb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-center gap-4">
              <div
                className="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-brand text-lg font-semibold text-brand-foreground"
                aria-hidden="true"
              >
                {getInitials(displayName)}
              </div>

              <div className="min-w-0">
                <h2 className="truncate text-xl font-semibold text-foreground">
                  {displayName}
                </h2>

                <p className="mt-1 inline-flex max-w-full items-center gap-1.5 truncate text-sm text-muted">
                  <MailIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">
                    {userEmail || "No email available"}
                  </span>
                </p>

                {(profile?.program || profile?.department) && (
                  <p className="mt-1 truncate text-xs text-muted-strong">
                    {[profile?.program?.trim(), profile?.department?.trim()]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                )}
              </div>
            </div>

            <StatusBadge variant="active" label="Student account" />
          </div>
        </Card>

        {/* FEEDBACK */}
        {(message || error) && (
          <AlertBanner
            variant={error ? "error" : "success"}
            className="mb-6"
            onDismiss={() => {
              setMessage("");
              setError("");
            }}
          >
            {error || message}
          </AlertBanner>
        )}

        {!isEditing && hasIncompleteEducationalInfo && (
          <AlertBanner
            variant="info"
            title="Complete your educational profile"
            className="mb-6"
          >
            Some educational details are not filled in yet. Click{" "}
            <button
              type="button"
              onClick={handleStartEditing}
              className="font-semibold underline underline-offset-2 hover:opacity-80"
            >
              Edit profile
            </button>{" "}
            whenever you want to add or update them.
          </AlertBanner>
        )}

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]">
          {/* PERSONAL & EDUCATIONAL INFORMATION */}
          <div className="space-y-6">
            {isEditing ? (
              <Card padding="md">
                <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-muted">
                      Edit profile
                    </p>
                    <CardTitle className="mt-1">
                      Personal & educational details
                    </CardTitle>
                    <p className="mt-1 text-sm leading-6 text-muted">
                      Update the information displayed throughout your Academic
                      account.
                    </p>
                  </div>

                  <StatusBadge variant="ongoing" label="Editing" size="sm" />
                </div>

                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    void handleSaveProfile();
                  }}
                  noValidate
                  className="space-y-6"
                >
                  {/* PERSONAL INFORMATION */}
                  <div className="space-y-4">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Personal Information
                    </p>

                    <div>
                      <label
                        htmlFor="full-name"
                        className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-foreground"
                      >
                        <UserIcon className="h-3.5 w-3.5 text-muted" />
                        <span>Full name</span>
                      </label>

                      <input
                        id="full-name"
                        type="text"
                        value={fullName}
                        onChange={(event) => {
                          setFullName(event.target.value);
                          setMessage("");
                          setError("");
                        }}
                        required
                        autoComplete="name"
                        maxLength={100}
                        placeholder="Enter your full name"
                        className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="email"
                        className="mb-1.5 flex items-center gap-1.5 text-sm font-medium text-foreground"
                      >
                        <MailIcon className="h-3.5 w-3.5 text-muted" />
                        <span>Email address</span>
                      </label>

                      <input
                        id="email"
                        type="email"
                        value={userEmail}
                        disabled
                        className="min-h-11 w-full cursor-not-allowed rounded-xl border border-border bg-surface-muted/70 px-3.5 py-2.5 text-sm text-muted"
                      />

                      <p className="mt-1.5 text-xs text-muted">
                        Email changes are handled through account settings.
                      </p>
                    </div>
                  </div>

                  {/* EDUCATIONAL INFORMATION */}
                  <div className="space-y-4 border-t border-border pt-6">
                    <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                      Educational Information
                    </p>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between gap-2">
                        <label
                          htmlFor="college-name"
                          className="block text-sm font-medium text-foreground"
                        >
                          College / University
                        </label>
                        <span className="text-xs text-muted">Optional</span>
                      </div>

                      <input
                        id="college-name"
                        type="text"
                        value={collegeName}
                        onChange={(event) => {
                          setCollegeName(event.target.value);
                          setMessage("");
                          setError("");
                        }}
                        autoComplete="organization"
                        maxLength={150}
                        placeholder="e.g. Delhi Technological University, MIT, Anna University"
                        className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                      />
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor="program"
                          className="mb-1.5 block text-sm font-medium text-foreground"
                        >
                          Program / Degree
                        </label>

                        <input
                          id="program"
                          type="text"
                          value={program}
                          onChange={(event) => {
                            setProgram(event.target.value);
                            setMessage("");
                            setError("");
                          }}
                          required
                          autoComplete="organization-title"
                          maxLength={100}
                          placeholder="e.g. B.Tech, B.Sc., M.Tech, MBA"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="department"
                          className="mb-1.5 block text-sm font-medium text-foreground"
                        >
                          Department / Branch
                        </label>

                        <input
                          id="department"
                          type="text"
                          value={department}
                          onChange={(event) => {
                            setDepartment(event.target.value);
                            setMessage("");
                            setError("");
                          }}
                          required
                          maxLength={150}
                          placeholder="e.g. Computer Science, Mechanical"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                        />
                      </div>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-3">
                      <div>
                        <label
                          htmlFor="current-year"
                          className="mb-1.5 block text-sm font-medium text-foreground"
                        >
                          Current year of study
                        </label>

                        <select
                          id="current-year"
                          value={currentYear}
                          onChange={(event) => {
                            setCurrentYear(event.target.value);
                            setMessage("");
                            setError("");
                          }}
                          required
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-sm text-foreground transition focus:border-accent"
                        >
                          <option value="">Select year</option>
                          {CURRENT_YEAR_OPTIONS.map((option) => (
                            <option
                              key={option.value}
                              value={String(option.value)}
                            >
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label
                          htmlFor="admission-year"
                          className="mb-1.5 block text-sm font-medium text-foreground"
                        >
                          Admission year
                        </label>

                        <input
                          id="admission-year"
                          type="number"
                          inputMode="numeric"
                          min={MIN_ACADEMIC_YEAR}
                          max={MAX_ACADEMIC_YEAR}
                          step={1}
                          value={admissionYear}
                          onChange={(event) => {
                            setAdmissionYear(event.target.value);
                            setMessage("");
                            setError("");
                          }}
                          required
                          placeholder="e.g. 2024"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="expected-graduation-year"
                          className="mb-1.5 block text-sm font-medium text-foreground"
                        >
                          Expected graduation year
                        </label>

                        <input
                          id="expected-graduation-year"
                          type="number"
                          inputMode="numeric"
                          min={graduationMinYear}
                          max={MAX_ACADEMIC_YEAR}
                          step={1}
                          value={expectedGraduationYear}
                          onChange={(event) => {
                            setExpectedGraduationYear(event.target.value);
                            setMessage("");
                            setError("");
                          }}
                          required
                          placeholder="e.g. 2028"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                        />
                      </div>
                    </div>

                    {inlineTimelineError && (
                      <AlertBanner variant="error">
                        {inlineTimelineError}
                      </AlertBanner>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-3 pt-1">
                    <button
                      type="submit"
                      disabled={saving || Boolean(inlineTimelineError)}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {saving ? "Saving..." : "Save changes"}
                    </button>

                    <button
                      type="button"
                      onClick={handleCancelEditing}
                      disabled={saving}
                      className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              </Card>
            ) : (
              <>
                {/* PERSONAL INFORMATION */}
                <Card padding="md">
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Personal Information
                      </p>
                      <CardTitle className="mt-1">Identity & contact</CardTitle>
                    </div>

                    <UserIcon className="h-4 w-4 text-muted" />
                  </div>

                  <div className="divide-y divide-border">
                    <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Full name
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Displayed across your workspace
                        </p>
                      </div>

                      <p className="max-w-[55%] break-words text-right text-sm font-semibold text-foreground">
                        {profile?.full_name?.trim() || "Not set"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Email address
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Read-only account identifier
                        </p>
                      </div>

                      <p className="max-w-[55%] truncate text-right text-sm font-semibold text-foreground">
                        {userEmail || "Not available"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Member since
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Account creation date
                        </p>
                      </div>

                      <p className="max-w-[55%] text-right text-sm font-semibold text-foreground">
                        {formatDate(profile?.created_at)}
                      </p>
                    </div>
                  </div>
                </Card>

                {/* EDUCATIONAL INFORMATION */}
                <Card padding="md">
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wider text-muted">
                        Educational Information
                      </p>
                      <CardTitle className="mt-1">Academic background</CardTitle>
                    </div>

                    <AcademicCapIcon className="h-4 w-4 text-muted" />
                  </div>

                  <div className="divide-y divide-border">
                    <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          College / University
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Your institution
                        </p>
                      </div>

                      <p className="max-w-[55%] break-words text-right text-sm font-semibold text-foreground">
                        {profile?.college_name?.trim() || "Not set"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Program / Degree
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Your degree program
                        </p>
                      </div>

                      <p className="max-w-[55%] break-words text-right text-sm font-semibold text-foreground">
                        {profile?.program?.trim() || "Not set"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Department / Branch
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Your academic department
                        </p>
                      </div>

                      <p className="max-w-[55%] break-words text-right text-sm font-semibold text-foreground">
                        {profile?.department?.trim() || "Not set"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Current year of study
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Current academic year standing
                        </p>
                      </div>

                      <p className="max-w-[55%] text-right text-sm font-semibold text-foreground">
                        {formatStudyYear(profile?.current_year)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Admission year
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Year you began your program
                        </p>
                      </div>

                      <p className="max-w-[55%] text-right text-sm font-semibold text-foreground">
                        {profile?.admission_year ?? "Not set"}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-4 py-3.5 last:pb-0">
                      <div>
                        <p className="text-sm font-medium text-foreground">
                          Expected graduation year
                        </p>
                        <p className="mt-0.5 text-xs text-muted">
                          Estimated completion year
                        </p>
                      </div>

                      <p className="max-w-[55%] text-right text-sm font-semibold text-foreground">
                        {profile?.expected_graduation_year ?? "Not set"}
                      </p>
                    </div>
                  </div>
                </Card>
              </>
            )}
          </div>

          {/* ACADEMIC OVERVIEW */}
          <Card padding="md" className="h-fit">
            <div className="mb-5">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Academic workspace
              </p>
              <CardTitle className="mt-1">Current overview</CardTitle>
              <p className="mt-1 text-sm leading-6 text-muted">
                Your currently active semester and enrolled courses.
              </p>
            </div>

            <div className="divide-y divide-border">
              <div className="flex items-center justify-between gap-4 py-3.5 first:pt-0">
                <div className="flex items-center gap-2">
                  <CalendarIcon className="h-4 w-4 text-muted" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Active semester
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      Your currently active semester
                    </p>
                  </div>
                </div>

                {activeSemester ? (
                  <StatusBadge
                    variant="active"
                    label={activeSemester.name}
                    size="sm"
                  />
                ) : (
                  <StatusBadge variant="inactive" label="None" size="sm" />
                )}
              </div>

              <div className="flex items-center justify-between gap-4 py-3.5">
                <div className="flex items-center gap-2">
                  <BookOpenIcon className="h-4 w-4 text-muted" />
                  <div>
                    <p className="text-sm font-medium text-foreground">
                      Active courses
                    </p>
                    <p className="mt-0.5 text-xs text-muted">
                      Courses in your active semester
                    </p>
                  </div>
                </div>

                <p className="text-right text-sm font-semibold text-foreground">
                  {courses.length}
                </p>
              </div>

              <div className="pt-4">
                <p className="text-sm font-medium text-foreground">
                  Course list
                </p>

                {courses.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">
                    No courses have been added to your active semester yet.
                  </p>
                ) : (
                  <div className="mt-3 space-y-2">
                    {courses.map((course) => (
                      <div
                        key={course.id}
                        className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 px-3.5 py-2.5"
                      >
                        <span className="min-w-0 truncate text-sm font-medium text-foreground">
                          {course.name}
                        </span>

                        <span className="shrink-0 font-mono text-xs text-muted">
                          {course.code || "—"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* ACADEMIC TIMELINE */}
        <Card padding="md" className="mt-6">
          <div className="mb-4 flex items-center gap-2">
            <CalendarIcon className="h-4 w-4 text-muted" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Academic Timeline
              </p>
              <CardTitle className="mt-0.5">Program timeline</CardTitle>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Admission year
              </p>

              <p className="mt-1.5 text-sm font-semibold text-foreground">
                {profile?.admission_year ?? "Not set"}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Expected graduation
              </p>

              <p className="mt-1.5 text-sm font-semibold text-foreground">
                {profile?.expected_graduation_year ?? "Not set"}
              </p>
            </div>

            <div className="rounded-xl border border-border bg-surface-muted/50 p-4">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Program duration
              </p>

              <p className="mt-1.5 text-sm font-semibold text-foreground">
                {programDuration !== null
                  ? `${programDuration} ${
                      programDuration === 1 ? "year" : "years"
                    }`
                  : "Not set"}
              </p>
            </div>
          </div>
        </Card>
      </PageContainer>
    </main>
  );
}
