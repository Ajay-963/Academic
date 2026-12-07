"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card, CardTitle } from "@/app/components/ui/Card";
import {
  AcademicCapIcon,
  ArrowLeftIcon,
  BarChartIcon,
  BellIcon,
  BookOpenIcon,
  CalendarIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LogOutIcon,
  MailIcon,
  ShieldCheckIcon,
  UserIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import StatusBadge from "@/app/components/ui/StatusBadge";
import {
  classifyLoginError,
  classifyPasswordResetUpdateError,
  extractAuthErrorInfo,
  isAuthNetworkError,
  isAuthRateLimitError,
  isAuthSessionError,
} from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";

const DEFAULT_NOTIFICATIONS = {
  attendance: true,
  classes: true,
  academic: true,
};

let cachedNotificationsRaw: string | null = null;
let cachedNotifications = DEFAULT_NOTIFICATIONS;

function subscribeNotifications(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("academic-notifications-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("academic-notifications-change", callback);
  };
}

function getNotificationsSnapshot() {
  let raw: string | null = null;

  try {
    raw = localStorage.getItem("academic-notification-preferences");
  } catch {
    return cachedNotifications;
  }

  if (!raw) {
    cachedNotificationsRaw = null;
    cachedNotifications = DEFAULT_NOTIFICATIONS;
    return DEFAULT_NOTIFICATIONS;
  }

  if (raw === cachedNotificationsRaw) {
    return cachedNotifications;
  }

  try {
    const parsed: unknown = JSON.parse(raw);
    cachedNotificationsRaw = raw;

    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      cachedNotifications = DEFAULT_NOTIFICATIONS;
      return DEFAULT_NOTIFICATIONS;
    }

    const record = parsed as Record<string, unknown>;
    cachedNotifications = {
      attendance:
        typeof record.attendance === "boolean" ? record.attendance : true,
      classes: typeof record.classes === "boolean" ? record.classes : true,
      academic: typeof record.academic === "boolean" ? record.academic : true,
    };
    return cachedNotifications;
  } catch {
    cachedNotificationsRaw = raw;
    cachedNotifications = DEFAULT_NOTIFICATIONS;
    return DEFAULT_NOTIFICATIONS;
  }
}

function getNotificationsServerSnapshot() {
  return DEFAULT_NOTIFICATIONS;
}

export default function SettingsPage() {
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  // Password state
  const [changingPassword, setChangingPassword] = useState(false);
  const [updatingPassword, setUpdatingPassword] = useState(false);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Notification preferences
  const notifications = useSyncExternalStore(
    subscribeNotifications,
    getNotificationsSnapshot,
    getNotificationsServerSnapshot
  );

  function toggleNotification(key: "attendance" | "classes" | "academic") {
    const updated = {
      ...notifications,
      [key]: !notifications[key],
    };

    try {
      localStorage.setItem(
        "academic-notification-preferences",
        JSON.stringify(updated)
      );
      window.dispatchEvent(new Event("academic-notifications-change"));

      setMessage("Notification preferences saved.");
      setError("");
    } catch {
      setMessage("");
      setError(
        "Unable to save notification preferences because browser storage is unavailable."
      );
    }
  }

  async function handleSignOut() {
    if (signingOut) {
      return;
    }

    setSigningOut(true);
    setMessage("");
    setError("");

    try {
      const supabase = createClient();

      const { error: signOutError } = await supabase.auth.signOut();

      if (signOutError) {
        const info = extractAuthErrorInfo(signOutError);
        if (isAuthNetworkError(info)) {
          setError(
            "Network error while signing out. Please check your connection and try again."
          );
        } else {
          setError(
            info.message || "Unable to sign out right now. Please try again."
          );
        }
        setSigningOut(false);
        return;
      }

      router.replace("/login");
      router.refresh();
    } catch (caughtError) {
      const info = extractAuthErrorInfo(caughtError);
      setError(
        isAuthNetworkError(info)
          ? "Network error while signing out. Please check your connection and try again."
          : info.message || "Unable to sign out right now. Please try again."
      );
      setSigningOut(false);
    }
  }

  function openPasswordForm() {
    setMessage("");
    setError("");

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);

    setChangingPassword(true);
  }

  function closePasswordForm() {
    if (updatingPassword) {
      return;
    }

    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");

    setShowCurrentPassword(false);
    setShowNewPassword(false);
    setShowConfirmPassword(false);

    setChangingPassword(false);
    setMessage("");
    setError("");
  }

  async function handleChangePassword(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (updatingPassword) {
      return;
    }

    setMessage("");
    setError("");

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError("Please fill in all password fields.");
      return;
    }

    if (newPassword.length < 6) {
      setError("Your new password must be at least 6 characters long.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("The new passwords do not match.");
      return;
    }

    if (currentPassword === newPassword) {
      setError(
        "Your new password must be different from your current password."
      );
      return;
    }

    setUpdatingPassword(true);

    try {
      const supabase = createClient();

      /*
       * Get the currently authenticated user first.
       * We need the user's email to verify the current password.
       */
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError) {
        const info = extractAuthErrorInfo(userError);
        if (isAuthNetworkError(info)) {
          setError(
            "Network error while verifying your account. Please check your connection and try again."
          );
          return;
        }
        if (isAuthRateLimitError(info)) {
          setError(
            "Too many requests right now. Please wait a few minutes and try again."
          );
          return;
        }
        if (isAuthSessionError(info)) {
          setError("Your session has expired. Please sign in again.");
          return;
        }
        setError(
          info.message ||
            "Unable to verify your account right now. Please try again."
        );
        return;
      }

      if (!user?.email) {
        setError("Your session has expired. Please sign in again.");
        return;
      }

      /*
       * Verify the current password before allowing the password change.
       * This also gives Supabase a recent authenticated login before updateUser() is called.
       */
      const { error: verificationError } =
        await supabase.auth.signInWithPassword({
          email: user.email,
          password: currentPassword,
        });

      if (verificationError) {
        const classified = classifyLoginError(verificationError);
        if (classified.category === "invalid_credentials") {
          setError("Your current password is incorrect.");
        } else {
          setError(classified.message);
        }
        return;
      }

      /*
       * Update the password through Supabase Auth.
       */
      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        const classified = classifyPasswordResetUpdateError(updateError);
        setError(classified.message);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      setShowCurrentPassword(false);
      setShowNewPassword(false);
      setShowConfirmPassword(false);

      setChangingPassword(false);
      setMessage("Your password has been changed successfully.");
    } catch (caughtError) {
      const classified = classifyPasswordResetUpdateError(caughtError);
      setError(classified.message);
    } finally {
      setUpdatingPassword(false);
    }
  }

  return (
    <main className="flex-1 bg-background text-foreground">
      <PageContainer>
        <PageHeader
          eyebrow="Account"
          title="Settings"
          description="Manage your account, security, notifications, and academic preferences."
          actions={
            <Link
              href="/dashboard"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
            >
              <ArrowLeftIcon className="h-4 w-4 text-muted" />
              <span>Back to dashboard</span>
            </Link>
          }
        />

        <div className="space-y-6">
          {/* Feedback */}
          {(message || error) && (
            <AlertBanner
              variant={error ? "error" : "success"}
              onDismiss={() => {
                setMessage("");
                setError("");
              }}
            >
              {error || message}
            </AlertBanner>
          )}

          {/* Account */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-border px-5 py-5 sm:px-6">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Account
              </p>
              <CardTitle className="mt-1">Account settings</CardTitle>
              <p className="mt-1 text-sm text-muted">
                Manage your personal information and account details.
              </p>
            </div>

            <div className="divide-y divide-border">
              <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                    <UserIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Profile
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Update your name, program, department, and academic
                      information.
                    </p>
                  </div>
                </div>

                <Link
                  href="/profile"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  Open profile
                </Link>
              </div>

              <div className="flex items-start gap-3.5 px-5 py-5 sm:px-6">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                  <MailIcon className="h-5 w-5" />
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    Email address
                  </h3>
                  <p className="mt-1 text-sm text-muted">
                    Your account email is managed through your authentication
                    provider.
                  </p>
                  <p className="mt-1.5 text-xs font-medium text-muted">
                    Email management will be added with account security
                    features.
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {/* Security */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-border px-5 py-5 sm:px-6">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Security
              </p>
              <CardTitle className="mt-1">Account security</CardTitle>
              <p className="mt-1 text-sm text-muted">
                Manage how your Academic account is protected.
              </p>
            </div>

            <div className="divide-y divide-border">
              {/* Change password */}
              <div className="px-5 py-5 sm:px-6">
                {!changingPassword ? (
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                        <LockIcon className="h-5 w-5" />
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Password
                        </h3>
                        <p className="mt-1 text-sm text-muted">
                          Change your password or recover access to your
                          account.
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={openPasswordForm}
                      className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                    >
                      Change password
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleChangePassword} className="space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                        <LockIcon className="h-5 w-5" />
                      </div>

                      <div>
                        <h3 className="text-sm font-semibold text-foreground">
                          Change password
                        </h3>
                        <p className="mt-1 text-sm text-muted">
                          Enter your current password and choose a new password
                          for your Academic account.
                        </p>
                      </div>
                    </div>

                    {/* Current password */}
                    <div>
                      <label
                        htmlFor="current-password"
                        className="mb-1.5 block text-sm font-medium text-foreground"
                      >
                        Current password
                      </label>

                      <div className="relative">
                        <input
                          id="current-password"
                          type={showCurrentPassword ? "text" : "password"}
                          value={currentPassword}
                          onChange={(event) =>
                            setCurrentPassword(event.target.value)
                          }
                          autoComplete="current-password"
                          disabled={updatingPassword}
                          placeholder="Enter current password"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface py-2.5 pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            setShowCurrentPassword((current) => !current)
                          }
                          disabled={updatingPassword}
                          aria-label={
                            showCurrentPassword
                              ? "Hide current password"
                              : "Show current password"
                          }
                          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {showCurrentPassword ? (
                            <EyeOffIcon className="h-4 w-4" />
                          ) : (
                            <EyeIcon className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* New password */}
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
                          type={showNewPassword ? "text" : "password"}
                          value={newPassword}
                          onChange={(event) =>
                            setNewPassword(event.target.value)
                          }
                          autoComplete="new-password"
                          disabled={updatingPassword}
                          placeholder="Enter new password"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface py-2.5 pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            setShowNewPassword((current) => !current)
                          }
                          disabled={updatingPassword}
                          aria-label={
                            showNewPassword
                              ? "Hide new password"
                              : "Show new password"
                          }
                          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {showNewPassword ? (
                            <EyeOffIcon className="h-4 w-4" />
                          ) : (
                            <EyeIcon className="h-4 w-4" />
                          )}
                        </button>
                      </div>

                      <p className="mt-1.5 text-xs text-muted">
                        Your new password must be at least 6 characters long.
                      </p>
                    </div>

                    {/* Confirm password */}
                    <div>
                      <label
                        htmlFor="confirm-password"
                        className="mb-1.5 block text-sm font-medium text-foreground"
                      >
                        Confirm new password
                      </label>

                      <div className="relative">
                        <input
                          id="confirm-password"
                          type={showConfirmPassword ? "text" : "password"}
                          value={confirmPassword}
                          onChange={(event) =>
                            setConfirmPassword(event.target.value)
                          }
                          autoComplete="new-password"
                          disabled={updatingPassword}
                          placeholder="Confirm new password"
                          className="min-h-11 w-full rounded-xl border border-border-strong bg-surface py-2.5 pl-3.5 pr-11 text-sm text-foreground placeholder:text-muted transition focus:border-accent disabled:cursor-not-allowed disabled:opacity-60"
                        />

                        <button
                          type="button"
                          onClick={() =>
                            setShowConfirmPassword((current) => !current)
                          }
                          disabled={updatingPassword}
                          aria-label={
                            showConfirmPassword
                              ? "Hide confirmed password"
                              : "Show confirmed password"
                          }
                          className="absolute right-1.5 top-1/2 inline-flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {showConfirmPassword ? (
                            <EyeOffIcon className="h-4 w-4" />
                          ) : (
                            <EyeIcon className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-col gap-2.5 pt-1 sm:flex-row sm:justify-end">
                      <button
                        type="button"
                        onClick={closePasswordForm}
                        disabled={updatingPassword}
                        className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Cancel
                      </button>

                      <button
                        type="submit"
                        disabled={updatingPassword}
                        className="inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {updatingPassword
                          ? "Updating password..."
                          : "Update password"}
                      </button>
                    </div>
                  </form>
                )}
              </div>

              {/* Sessions */}
              <div className="flex flex-col gap-3 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                    <ShieldCheckIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Active session
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      You are currently signed in to Academic on this device.
                      Session management will be expanded later.
                    </p>
                  </div>
                </div>

                <StatusBadge variant="active" label="Signed in" size="sm" />
              </div>
            </div>
          </Card>

          {/* Notifications */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-border px-5 py-5 sm:px-6">
              <div className="flex items-center gap-2">
                <BellIcon className="h-4 w-4 text-muted" />
                <p className="text-xs font-medium uppercase tracking-wider text-muted">
                  Notifications
                </p>
              </div>
              <CardTitle className="mt-1">Notification preferences</CardTitle>
              <p className="mt-1 text-sm text-muted">
                Choose which academic events you want Academic to prepare
                notifications for.
              </p>
            </div>

            <div className="space-y-3 p-5 sm:p-6">
              {/* Attendance alerts */}
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground">
                    <BarChartIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Attendance alerts
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Get notified when attendance needs attention.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notifications.attendance}
                  aria-label="Toggle attendance alerts"
                  onClick={() => toggleNotification("attendance")}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                    notifications.attendance ? "bg-brand" : "bg-border-strong"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full shadow-xs transition-transform ${
                      notifications.attendance
                        ? "translate-x-6 bg-brand-foreground"
                        : "translate-x-1 bg-surface"
                    }`}
                  />
                </button>
              </div>

              {/* Class reminders */}
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground">
                    <CalendarIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Class reminders
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Receive reminders about upcoming classes.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notifications.classes}
                  aria-label="Toggle class reminders"
                  onClick={() => toggleNotification("classes")}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                    notifications.classes ? "bg-brand" : "bg-border-strong"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full shadow-xs transition-transform ${
                      notifications.classes
                        ? "translate-x-6 bg-brand-foreground"
                        : "translate-x-1 bg-surface"
                    }`}
                  />
                </button>
              </div>

              {/* Academic updates */}
              <div className="flex flex-col gap-4 rounded-xl border border-border bg-surface-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground">
                    <AcademicCapIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Academic updates
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Receive important updates related to your academic
                      workspace.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  role="switch"
                  aria-checked={notifications.academic}
                  aria-label="Toggle academic updates"
                  onClick={() => toggleNotification("academic")}
                  className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition ${
                    notifications.academic ? "bg-brand" : "bg-border-strong"
                  }`}
                >
                  <span
                    className={`inline-block h-5 w-5 rounded-full shadow-xs transition-transform ${
                      notifications.academic
                        ? "translate-x-6 bg-brand-foreground"
                        : "translate-x-1 bg-surface"
                    }`}
                  />
                </button>
              </div>

              <p className="pt-1 text-xs leading-5 text-muted">
                Notification delivery will be connected in a future version.
                Your preferences are currently saved on this device.
              </p>
            </div>
          </Card>

          {/* Academic preferences */}
          <Card padding="none" className="overflow-hidden">
            <div className="border-b border-border px-5 py-5 sm:px-6">
              <p className="text-xs font-medium uppercase tracking-wider text-muted">
                Academic
              </p>
              <CardTitle className="mt-1">Academic preferences</CardTitle>
              <p className="mt-1 text-sm text-muted">
                Preferences for how your academic workspace behaves.
              </p>
            </div>

            <div className="divide-y divide-border">
              <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                    <CalendarIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Active semester
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Your active semester is currently managed from the
                      Semester section.
                    </p>
                  </div>
                </div>

                <Link
                  href="/semester"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  Manage semesters
                </Link>
              </div>

              <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                    <BookOpenIcon className="h-5 w-5" />
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      Courses
                    </h3>
                    <p className="mt-1 text-sm text-muted">
                      Manage your courses and course-related academic data from
                      the Courses section.
                    </p>
                  </div>
                </div>

                <Link
                  href="/courses"
                  className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                >
                  Manage courses
                </Link>
              </div>
            </div>
          </Card>

          {/* Sign out */}
          <Card variant="danger" padding="none" className="overflow-hidden">
            <div className="border-b border-red-500/20 px-5 py-5 sm:px-6">
              <p className="text-xs font-medium uppercase tracking-wider text-danger">
                Account access
              </p>
              <CardTitle className="mt-1">Sign out</CardTitle>
              <p className="mt-1 text-sm text-muted">
                Sign out of your Academic account on this device.
              </p>
            </div>

            <div className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-sm text-muted">
                You can sign in again at any time using your existing account.
              </p>

              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <LogOutIcon className="h-4 w-4" />
                <span>{signingOut ? "Signing out..." : "Sign out"}</span>
              </button>
            </div>
          </Card>

          <p className="pb-2 text-center text-xs text-muted">
            Academic settings
          </p>
        </div>
      </PageContainer>
    </main>
  );
}
