"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card } from "@/app/components/ui/Card";
import {
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  MailIcon,
} from "@/app/components/ui/Icons";
import {
  classifyForgotPasswordError,
  classifyLoginError,
  validateAuthEmail,
} from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

export default function LoginPage() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [message, setMessage] = useState("");
  const [messageVariant, setMessageVariant] = useState<"error" | "success">(
    "error"
  );
  const [loading, setLoading] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function handleConfirmationRedirect() {
      const url = new URL(window.location.href);
      const hashParams = new URLSearchParams(url.hash.slice(1));
      const urlError =
        url.searchParams.get("error_description") ||
        hashParams.get("error_description") ||
        url.searchParams.get("error") ||
        hashParams.get("error");

      if (urlError) {
        if (!cancelled) {
          setMessageVariant("error");
          setMessage(
            "The email verification link is invalid or has expired. Please try logging in or creating an account again."
          );
          window.history.replaceState(window.history.state, "", "/login");
        }
        return;
      }

      const typeParam = url.searchParams.get("type") || hashParams.get("type");
      const hasAuthCode = url.searchParams.has("code");
      const hasHashTokens =
        hashParams.has("access_token") || hashParams.has("refresh_token");
      const isConfirmationLanding =
        hasAuthCode ||
        hasHashTokens ||
        typeParam === "signup" ||
        typeParam === "email";

      if (!isConfirmationLanding) {
        return;
      }

      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (cancelled) {
          return;
        }

        window.history.replaceState(window.history.state, "", "/login");

        if (sessionError) {
          setMessageVariant("error");
          setMessage(
            "The email verification link is invalid or has expired. Please try logging in or creating an account again."
          );
          return;
        }

        if (session) {
          router.replace("/dashboard");
          router.refresh();
          return;
        }

        setMessageVariant("success");
        setMessage("Email verified successfully. You can now log in.");
      } catch {
        if (!cancelled) {
          window.history.replaceState(window.history.state, "", "/login");
          setMessageVariant("error");
          setMessage(
            "Unable to verify your confirmation link right now. Please try logging in."
          );
        }
      }
    }

    void handleConfirmationRedirect();

    return () => {
      cancelled = true;
    };
  }, [supabase, router]);

  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (loading) {
      return;
    }

    const emailCheck = validateAuthEmail(email);
    if (!emailCheck.ok) {
      setMessageVariant("error");
      setMessage(emailCheck.error);
      return;
    }

    if (!password) {
      setMessageVariant("error");
      setMessage("Please enter your password.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailCheck.email,
        password,
      });

      if (error) {
        const classified = classifyLoginError(error);
        setMessageVariant("error");
        setMessage(classified.message);
        return;
      }

      if (!data.session) {
        setMessageVariant("error");
        setMessage(
          "Unable to establish an active session. Please check whether your email is verified and try again."
        );
        return;
      }

      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      console.error("LOGIN ERROR:", error);
      const classified = classifyLoginError(error);
      setMessageVariant("error");
      setMessage(classified.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleForgotPassword(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) {
      return;
    }

    const emailCheck = validateAuthEmail(email);
    if (!emailCheck.ok) {
      setMessageVariant("error");
      setMessage(emailCheck.error);
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const { error } = await supabase.auth.resetPasswordForEmail(
        emailCheck.email,
        {
          redirectTo: `${window.location.origin}/reset-password`,
        }
      );

      if (error) {
        setMessageVariant("error");
        setMessage(classifyForgotPasswordError(error));
        return;
      }

      setMessageVariant("success");
      setMessage(
        "If an account exists with this email, a password reset link has been sent."
      );
    } catch (error) {
      console.error("PASSWORD RESET ERROR:", error);
      setMessageVariant("error");
      setMessage(classifyForgotPasswordError(error));
    } finally {
      setLoading(false);
    }
  }

  function openForgotPassword() {
    setShowForgotPassword(true);
    setMessage("");
    setPassword("");
    setShowPassword(false);
  }

  function backToLogin() {
    setShowForgotPassword(false);
    setMessage("");
    setShowPassword(false);
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4 py-10 sm:px-6">
      <div className="w-full max-w-md">
        <Card padding="lg">
          {/* HEADER */}
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
              {showForgotPassword ? (
                <MailIcon className="h-5 w-5" />
              ) : (
                <LockIcon className="h-5 w-5" />
              )}
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              {showForgotPassword ? "Forgot password" : "Welcome back"}
            </h1>

            <p className="mt-2 text-sm text-muted">
              {showForgotPassword
                ? "Enter your email and we will send you a password reset link."
                : "Sign in to your Academic account."}
            </p>
          </div>

          {showForgotPassword ? (
            /* FORGOT PASSWORD FORM */
            <form onSubmit={handleForgotPassword} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="forgot-email"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Email
                </label>

                <input
                  id="forgot-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Sending..." : "Send reset link"}
              </button>

              <button
                type="button"
                onClick={backToLogin}
                disabled={loading}
                className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium text-muted-strong transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                <span>Back to login</span>
              </button>
            </form>
          ) : (
            /* LOGIN FORM */
            <form onSubmit={handleLogin} noValidate className="space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Email
                </label>

                <input
                  id="login-email"
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  required
                  autoComplete="email"
                  placeholder="you@example.com"
                  className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                />
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-medium text-foreground"
                  >
                    Password
                  </label>

                  <button
                    type="button"
                    onClick={openForgotPassword}
                    className="rounded-md text-xs font-medium text-muted-strong transition hover:text-foreground"
                  >
                    Forgot password?
                  </button>
                </div>

                <div className="relative">
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    required
                    autoComplete="current-password"
                    placeholder="Enter your password"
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
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Logging in..." : "Login"}
              </button>
            </form>
          )}

          {/* FEEDBACK MESSAGE */}
          {message && (
            <AlertBanner
              variant={messageVariant}
              className="mt-5"
              onDismiss={() => setMessage("")}
            >
              {message}
            </AlertBanner>
          )}

          {/* AUTH FOOTER */}
          <div className="mt-6 border-t border-border pt-5 text-center text-sm text-muted">
            New to Academic?{" "}
            <Link
              href="/signup"
              className="font-semibold text-foreground transition hover:text-accent"
            >
              Create an account
            </Link>
          </div>
        </Card>
      </div>
    </main>
  );
}
