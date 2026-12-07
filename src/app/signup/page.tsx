"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card } from "@/app/components/ui/Card";
import { EyeIcon, EyeOffIcon, UserIcon } from "@/app/components/ui/Icons";
import {
  evaluateSignupResult,
  validateAuthEmail,
} from "@/lib/auth-feedback";
import {
  CURRENT_YEAR_OPTIONS,
  MAX_ACADEMIC_YEAR,
  MIN_ACADEMIC_YEAR,
  getDynamicGraduationMinYear,
  getInlineAcademicTimelineError,
  validateStudentProfileInput,
} from "@/lib/student-profile";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

export default function SignupPage() {
  const supabase = createClient();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [collegeName, setCollegeName] = useState("");
  const [program, setProgram] = useState("");
  const [department, setDepartment] = useState("");
  const [currentYear, setCurrentYear] = useState("");
  const [admissionYear, setAdmissionYear] = useState("");
  const [expectedGraduationYear, setExpectedGraduationYear] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [hasSubmitted, setHasSubmitted] = useState(false);
  const [message, setMessage] = useState("");
  const [messageVariant, setMessageVariant] = useState<"error" | "success">(
    "error"
  );
  const [loading, setLoading] = useState(false);

  const graduationMinYear = useMemo(
    () => getDynamicGraduationMinYear(admissionYear),
    [admissionYear]
  );

  const inlineTimelineError = useMemo(
    () =>
      getInlineAcademicTimelineError(
        {
          currentYear,
          admissionYear,
          expectedGraduationYear,
        },
        hasSubmitted
      ),
    [currentYear, admissionYear, expectedGraduationYear, hasSubmitted]
  );

  async function handleSignup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) {
      return;
    }

    setHasSubmitted(true);

    const emailCheck = validateAuthEmail(email);
    if (!emailCheck.ok) {
      setMessageVariant("error");
      setMessage(emailCheck.error);
      return;
    }

    if (!password || password.length < 6) {
      setMessageVariant("error");
      setMessage("Password must be at least 6 characters long.");
      return;
    }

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
      setMessageVariant("error");
      setMessage(validation.error);
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await supabase.auth.signUp({
        email: emailCheck.email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/login`,
          data: {
            full_name: validation.data.full_name,
            college_name: validation.data.college_name,
            program: validation.data.program,
            department: validation.data.department,
            current_year: validation.data.current_year,
            admission_year: validation.data.admission_year,
            expected_graduation_year: validation.data.expected_graduation_year,
          },
        },
      });

      const outcome = evaluateSignupResult({
        user: data?.user,
        session: data?.session,
        error,
      });

      if (outcome.kind === "authenticated") {
        router.push("/dashboard");
        router.refresh();
        return;
      }

      if (outcome.kind === "error") {
        setMessageVariant("error");
        setMessage(outcome.message);
        return;
      }

      setMessageVariant("success");
      setMessage(outcome.message);
    } catch (error) {
      console.error("SIGNUP ERROR:", error);
      const outcome = evaluateSignupResult({
        user: null,
        session: null,
        error,
      });
      setMessageVariant("error");
      setMessage(
        outcome.kind === "error"
          ? outcome.message
          : "Unable to create your account right now. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4 py-10 sm:px-6">
      <div className="w-full max-w-xl">
        <Card padding="lg">
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
              <UserIcon className="h-5 w-5" />
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Create account
            </h1>

            <p className="mt-2 text-sm text-muted">
              Start organizing your semesters, courses, and schedule.
            </p>
          </div>

          <form onSubmit={handleSignup} noValidate className="space-y-6">
            {/* PERSONAL INFORMATION */}
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Personal Information
                </p>
              </div>

              <div>
                <label
                  htmlFor="fullName"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Full name
                </label>

                <input
                  id="fullName"
                  type="text"
                  value={fullName}
                  onChange={(event) => {
                    setFullName(event.target.value);
                    setMessage("");
                  }}
                  required
                  maxLength={100}
                  autoComplete="name"
                  placeholder="Enter your full name"
                  className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="email"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Email
                  </label>

                  <input
                    id="email"
                    type="email"
                    value={email}
                    onChange={(event) => {
                      setEmail(event.target.value);
                      setMessage("");
                    }}
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="password"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Password
                  </label>

                  <div className="relative">
                    <input
                      id="password"
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setMessage("");
                      }}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      aria-describedby="password-hint"
                      placeholder="At least 6 characters"
                      className="min-h-11 w-full rounded-xl border border-border-strong bg-surface py-2.5 pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword((current) => !current)}
                      aria-label={
                        showPassword ? "Hide password" : "Show password"
                      }
                      className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOffIcon className="h-4 w-4" />
                      ) : (
                        <EyeIcon className="h-4 w-4" />
                      )}
                    </button>
                  </div>

                  <p id="password-hint" className="mt-1.5 text-xs text-muted">
                    Must be at least 6 characters long.
                  </p>
                </div>
              </div>
            </div>

            {/* EDUCATIONAL INFORMATION */}
            <div className="space-y-4 border-t border-border pt-6">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Educational Information
                </p>
                <p className="mt-1 text-xs text-muted">
                  Saved to your academic profile and editable anytime.
                </p>
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="collegeName"
                    className="block text-sm font-medium text-foreground"
                  >
                    College / University
                  </label>
                  <span className="text-xs text-muted">Optional</span>
                </div>

                <input
                  id="collegeName"
                  type="text"
                  value={collegeName}
                  onChange={(event) => {
                    setCollegeName(event.target.value);
                    setMessage("");
                  }}
                  maxLength={150}
                  autoComplete="organization"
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
                    }}
                    required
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
                    htmlFor="currentYear"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Current year
                  </label>

                  <select
                    id="currentYear"
                    value={currentYear}
                    onChange={(event) => {
                      setCurrentYear(event.target.value);
                      setMessage("");
                    }}
                    required
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3 py-2.5 text-sm text-foreground transition focus:border-accent"
                  >
                    <option value="">Select year</option>
                    {CURRENT_YEAR_OPTIONS.map((option) => (
                      <option key={option.value} value={String(option.value)}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="admissionYear"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Admission year
                  </label>

                  <input
                    id="admissionYear"
                    type="number"
                    inputMode="numeric"
                    min={MIN_ACADEMIC_YEAR}
                    max={MAX_ACADEMIC_YEAR}
                    step={1}
                    value={admissionYear}
                    onChange={(event) => {
                      setAdmissionYear(event.target.value);
                      setMessage("");
                    }}
                    required
                    placeholder="e.g. 2024"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>

                <div>
                  <label
                    htmlFor="expectedGraduationYear"
                    className="mb-1.5 block text-sm font-medium text-foreground"
                  >
                    Graduation year
                  </label>

                  <input
                    id="expectedGraduationYear"
                    type="number"
                    inputMode="numeric"
                    min={graduationMinYear}
                    max={MAX_ACADEMIC_YEAR}
                    step={1}
                    value={expectedGraduationYear}
                    onChange={(event) => {
                      setExpectedGraduationYear(event.target.value);
                      setMessage("");
                    }}
                    required
                    placeholder="e.g. 2028"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />
                </div>
              </div>

              {inlineTimelineError && (
                <AlertBanner variant="error">{inlineTimelineError}</AlertBanner>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || Boolean(inlineTimelineError)}
              className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loading ? "Creating account..." : "Create account"}
            </button>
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

          <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted">
            Already have an account?{" "}
            <Link
              href="/login"
              className="font-semibold text-foreground transition hover:text-accent"
            >
              Login
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
