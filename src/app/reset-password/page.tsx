"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card } from "@/app/components/ui/Card";
import {
  ArrowLeftIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldCheckIcon,
} from "@/app/components/ui/Icons";
import { Skeleton } from "@/app/components/ui/Skeletons";
import { classifyPasswordResetUpdateError } from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export default function ResetPasswordPage() {
  const router = useRouter();

  const [checkingRecovery, setCheckingRecovery] = useState(true);
  const [recoveryReady, setRecoveryReady] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [completed, setCompleted] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function verifyRecoveryLink() {
      const supabase = createClient();

      try {
        const url = new URL(window.location.href);

        const urlError =
          url.searchParams.get("error_description") ||
          new URLSearchParams(url.hash.slice(1)).get(
            "error_description"
          );

        if (urlError) {
          if (!cancelled) {
            setError(
              "The recovery link could not be verified. Please request a new password reset link."
            );
            setCheckingRecovery(false);
          }
          return;
        }

        // Let the Supabase browser client process the recovery URL.
        // Do not exchange the same code a second time.
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError || !session) {
          if (!cancelled) {
            setError(
              "This recovery link is invalid, expired, or could not be verified. Please request a new one."
            );
            setCheckingRecovery(false);
          }
          return;
        }

        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError || !user) {
          if (!cancelled) {
            setError(
              "Unable to verify your recovery session. Please request a new reset link."
            );
            setCheckingRecovery(false);
          }
          return;
        }

        if (!cancelled) {
          window.history.replaceState(
            window.history.state,
            "",
            "/reset-password"
          );

          setRecoveryReady(true);
          setCheckingRecovery(false);
        }
      } catch {
        if (!cancelled) {
          setError(
            "Unable to verify the recovery link. Please request a new one."
          );
          setCheckingRecovery(false);
        }
      }
    }

    void verifyRecoveryLink();

    return () => {
      cancelled = true;
    };
  }, []);

  async function handleResetPassword(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (loading) {
      return;
    }

    setMessage("");
    setError("");

    if (newPassword.length < 6) {
      setError("Your password must be at least 6 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      // Recheck the authenticated user before changing credentials.
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user || !recoveryReady) {
        const classified = userError
          ? classifyPasswordResetUpdateError(userError)
          : null;

        if (classified && classified.category === "network") {
          setError(classified.message);
          return;
        }

        setError(
          "Your recovery session is no longer valid. Please request a new reset link."
        );
        setRecoveryReady(false);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        const classified = classifyPasswordResetUpdateError(updateError);
        setError(classified.message);
        if (classified.category === "session_expired") {
          setRecoveryReady(false);
        }
        return;
      }

      setCompleted(true);
      setMessage("Your password has been reset successfully.");
      setNewPassword("");
      setConfirmPassword("");
    } catch (caughtError) {
      const classified = classifyPasswordResetUpdateError(caughtError);
      setError(classified.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center bg-background px-4 py-10 sm:px-6">
      <div className="w-full max-w-md">
        <Card padding="lg">
          <div className="mb-7 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
              <ShieldCheckIcon className="h-5 w-5" />
            </div>

            <h1 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Reset password
            </h1>

            <p className="mt-2 text-sm text-muted">
              {checkingRecovery
                ? "Verifying your recovery link..."
                : completed
                  ? "Your account password has been updated."
                  : recoveryReady
                    ? "Choose a new password for your Academic account."
                    : "Password recovery requires a valid email link."}
            </p>
          </div>

          {checkingRecovery ? (
            <div role="status" className="space-y-3 py-2">
              <Skeleton className="h-11 w-full rounded-xl" />
              <Skeleton className="h-11 w-full rounded-xl" />
              <p className="pt-2 text-center text-sm text-muted">
                Please wait while we verify your link...
              </p>
            </div>
          ) : completed ? (
            <div className="space-y-4">
              <AlertBanner variant="success">{message}</AlertBanner>

              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
              >
                <ArrowLeftIcon className="h-4 w-4" />
                <span>Back to login</span>
              </button>
            </div>
          ) : recoveryReady ? (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  New password
                </label>

                <div className="relative">
                  <input
                    id="new-password"
                    type={showPassword ? "text" : "password"}
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    placeholder="At least 6 characters"
                    className="min-h-11 w-full rounded-xl border border-border-strong bg-surface py-2.5 pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                  />

                  <button
                    type="button"
                    onClick={() => setShowPassword((current) => !current)}
                    aria-label={
                      showPassword ? "Hide passwords" : "Show passwords"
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

              <div>
                <label
                  htmlFor="confirm-password"
                  className="mb-1.5 block text-sm font-medium text-foreground"
                >
                  Confirm new password
                </label>

                <input
                  id="confirm-password"
                  type={showPassword ? "text" : "password"}
                  value={confirmPassword}
                  onChange={(event) =>
                    setConfirmPassword(event.target.value)
                  }
                  required
                  minLength={6}
                  autoComplete="new-password"
                  placeholder="Enter the password again"
                  className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-11 w-full items-center justify-center rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {loading ? "Updating password..." : "Reset password"}
              </button>
            </form>
          ) : null}

          {error && (
            <div className="mt-5 space-y-3">
              <AlertBanner variant="error">{error}</AlertBanner>

              {!checkingRecovery && !recoveryReady && (
                <button
                  type="button"
                  onClick={() => router.replace("/login")}
                  className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  <ArrowLeftIcon className="h-4 w-4" />
                  <span>Return to login</span>
                </button>
              )}
            </div>
          )}
        </Card>
      </div>
    </main>
  );
}
