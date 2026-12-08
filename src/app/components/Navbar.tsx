"use client";

import AcademicLogo from "@/app/components/AcademicLogo";
import {
  BarChartIcon,
  BookOpenIcon,
  CalendarIcon,
  ChevronDownIcon,
  ClipboardCheckIcon,
  LayoutDashboardIcon,
  LogOutIcon,
  MenuIcon,
  SettingsIcon,
  UserIcon,
  XIcon,
  type IconProps,
} from "@/app/components/ui/Icons";
import ThemeToggle, { useTheme } from "@/app/components/ui/ThemeToggle";
import {
  extractAuthErrorInfo,
  isAuthNetworkError,
} from "@/lib/auth-feedback";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ComponentType } from "react";

type NavigationItem = {
  label: string;
  href: string;
  icon: ComponentType<IconProps>;
};

const navigationItems: NavigationItem[] = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboardIcon,
  },
  {
    label: "Semester",
    href: "/semester",
    icon: CalendarIcon,
  },
  {
    label: "Courses",
    href: "/courses",
    icon: BookOpenIcon,
  },
  {
    label: "Absences",
    href: "/absences",
    icon: ClipboardCheckIcon,
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: BarChartIcon,
  },
];

type ProfileData = {
  full_name: string | null;
};

export default function Navbar() {
  const supabase = useMemo(() => createClient(), []);
  const router = useRouter();
  const pathname = usePathname();

  const accountMenuRef = useRef<HTMLDivElement>(null);
  const hasLoadedAccountRef = useRef(false);

  useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [accountLoading, setAccountLoading] = useState(true);

  /*
   * Public and authentication pages use the minimal public header
   * rather than the authenticated application navigation.
   */
  const isPublicPage =
    pathname === "/" ||
    pathname === "/login" ||
    pathname === "/signup" ||
    pathname === "/reset-password";

  /*
   * Load and keep authenticated account information in sync.
   */
  useEffect(() => {
    if (isPublicPage) {
      hasLoadedAccountRef.current = false;
      return;
    }

    let cancelled = false;

    async function loadAccount(silent = false) {
      if (!silent && !hasLoadedAccountRef.current) {
        setAccountLoading(true);
      }

      try {
        /*
         * First get the authenticated user.
         * This is the authoritative source for the account email.
         */
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        let activeUser = !userError ? user : null;

        if (!activeUser) {
          /*
           * If getUser does not immediately return the user,
           * try the existing local session as a safe fallback.
           */
          const {
            data: { session },
          } = await supabase.auth.getSession();

          activeUser = session?.user ?? null;
        }

        if (!activeUser) {
          if (!cancelled) {
            hasLoadedAccountRef.current = false;
            setUserName("");
            setUserEmail("");
          }
          return;
        }

        if (!cancelled) {
          setUserEmail(activeUser.email ?? "");
        }

        /*
         * Prefer the profile table because Profile page also
         * uses it as the source of the student's full name.
         */
        const { data: profileData } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", activeUser.id)
          .maybeSingle<ProfileData>();

        const profileName = profileData?.full_name?.trim() ?? "";

        /*
         * If the profile has no name, use Supabase metadata.
         */
        const metadataName =
          typeof activeUser.user_metadata?.full_name === "string"
            ? activeUser.user_metadata.full_name.trim()
            : "";

        if (!cancelled) {
          hasLoadedAccountRef.current = true;
          setUserName(profileName || metadataName);
        }
      } catch {
        /*
         * Do not break the entire Navbar if account loading fails.
         */
        if (!cancelled && !hasLoadedAccountRef.current) {
          setUserName("");
          setUserEmail("");
        }
      } finally {
        if (!cancelled) {
          setAccountLoading(false);
        }
      }
    }

    void Promise.resolve().then(() => {
      if (!cancelled) {
        void loadAccount(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        hasLoadedAccountRef.current = false;
        setUserName("");
        setUserEmail("");
        setAccountLoading(false);
        return;
      }

      if (event === "SIGNED_IN") {
        void loadAccount(false);
        return;
      }

      if (event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        void loadAccount(true);
      }
    });

    function handleProfileUpdated() {
      void loadAccount(true);
    }

    window.addEventListener("academic:profile-updated", handleProfileUpdated);

    return () => {
      cancelled = true;
      subscription.unsubscribe();
      window.removeEventListener(
        "academic:profile-updated",
        handleProfileUpdated
      );
    };
  }, [supabase, isPublicPage]);

  /*
   * Prevent the page behind the mobile drawer from scrolling.
   */
  useEffect(() => {
    if (!menuOpen) {
      document.body.style.overflow = "";
      return;
    }

    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = "";
    };
  }, [menuOpen]);

  /*
   * Close the mobile menu or account dropdown with Escape.
   */
  useEffect(() => {
    if (!menuOpen && !accountMenuOpen) {
      return;
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        return;
      }

      setMenuOpen(false);
      setAccountMenuOpen(false);
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [menuOpen, accountMenuOpen]);

  /*
   * Close the desktop account dropdown when clicking outside it.
   */
  useEffect(() => {
    if (!accountMenuOpen) {
      return;
    }

    function handlePointerDown(event: MouseEvent) {
      const target = event.target as Node;

      if (
        accountMenuRef.current &&
        !accountMenuRef.current.contains(target)
      ) {
        setAccountMenuOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [accountMenuOpen]);

  function closeMenu() {
    setMenuOpen(false);
  }

  function closeAccountMenu() {
    setAccountMenuOpen(false);
  }

  async function handleLogout() {
    if (signingOut) {
      return;
    }

    setSigningOut(true);
    setLogoutError("");

    try {
      const { error } = await supabase.auth.signOut();

      if (error) {
        const info = extractAuthErrorInfo(error);
        setLogoutError(
          isAuthNetworkError(info)
            ? "Network error while signing out. Please check your connection and try again."
            : info.message || "Unable to sign out right now. Please try again."
        );
        return;
      }

      closeMenu();
      closeAccountMenu();
      hasLoadedAccountRef.current = false;
      setUserName("");
      setUserEmail("");
      router.replace("/login");
      router.refresh();
    } catch (caughtError) {
      const info = extractAuthErrorInfo(caughtError);
      setLogoutError(
        isAuthNetworkError(info)
          ? "Network error while signing out. Please check your connection and try again."
          : info.message || "Unable to sign out right now. Please try again."
      );
    } finally {
      setSigningOut(false);
    }
  }

  function isActiveRoute(href: string) {
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  function getDisplayName() {
    if (userName.trim()) {
      return userName.trim();
    }

    if (userEmail.trim()) {
      const emailName = userEmail.split("@")[0]?.trim();

      if (emailName) {
        return emailName;
      }
    }

    return "Academic Student";
  }

  function getInitials(name: string) {
    const parts = name
      .trim()
      .split(/\s+/)
      .filter(Boolean);

    if (parts.length === 0) {
      return "A";
    }

    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }

    return `${parts[0].slice(0, 1)}${
      parts[parts.length - 1].slice(0, 1)
    }`.toUpperCase();
  }

  if (isPublicPage) {
    return (
      <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6 lg:px-8">
          <AcademicLogo href="/" size="md" />

          <nav
            aria-label="Public navigation"
            className="flex shrink-0 items-center gap-1.5 sm:gap-2.5"
          >
            <ThemeToggle size="sm" />

            {pathname === "/" && (
              <>
                <Link
                  href="/login"
                  className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl px-2.5 py-1.5 text-sm font-medium text-muted-strong transition hover:bg-surface-muted hover:text-foreground sm:px-3"
                >
                  Login
                </Link>

                <Link
                  href="/signup"
                  className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl bg-brand px-2.5 py-1.5 text-sm font-medium text-brand-foreground shadow-xs transition hover:opacity-90 sm:px-3.5"
                >
                  <span className="hidden sm:inline">Create account</span>
                  <span className="sm:hidden">Sign up</span>
                </Link>
              </>
            )}

            {pathname === "/login" && (
              <Link
                href="/signup"
                className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-surface-muted sm:px-3.5"
              >
                Create account
              </Link>
            )}

            {pathname === "/signup" && (
              <Link
                href="/login"
                className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-surface-muted sm:px-3.5"
              >
                Login
              </Link>
            )}

            {pathname === "/reset-password" && (
              <Link
                href="/login"
                className="inline-flex min-h-9 shrink-0 items-center justify-center whitespace-nowrap rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-sm font-medium text-foreground transition hover:bg-surface-muted sm:px-3.5"
              >
                Back to login
              </Link>
            )}
          </nav>
        </div>
      </header>
    );
  }

  const displayName = getDisplayName();
  const initials = getInitials(displayName);

  return (
    <nav
      aria-label="Main navigation"
      className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur-md"
    >
      <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* DESKTOP / MOBILE HEADER */}
        <div className="flex min-h-16 items-center justify-between gap-4">
          {/* FAR LEFT: BRAND */}
          <AcademicLogo href="/dashboard" size="md" />

          {/* RIGHT SIDE: NAVIGATION + THEME + ACCOUNT */}
          <div className="hidden items-center gap-2 md:flex lg:gap-3">
            <div className="flex items-center gap-1">
              {navigationItems.map((item) => {
                const active = isActiveRoute(item.href);
                const Icon = item.icon;

                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-9 items-center gap-2 whitespace-nowrap rounded-xl px-2.5 py-2 text-sm transition lg:px-3 ${
                      active
                        ? "bg-surface-muted font-semibold text-foreground"
                        : "font-medium text-muted-strong hover:bg-surface-muted/70 hover:text-foreground"
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 ${
                        active ? "text-accent" : "text-muted"
                      }`}
                    />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </div>

            <div
              className="mx-1 h-5 w-px bg-border"
              aria-hidden="true"
            />

            <ThemeToggle size="sm" />

            <div ref={accountMenuRef} className="relative">
              <button
                type="button"
                onClick={() =>
                  setAccountMenuOpen((current) => !current)
                }
                aria-label="Open account menu"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                className="inline-flex min-h-9 items-center gap-2 rounded-xl border border-border-strong bg-surface py-1 pl-1.5 pr-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand text-xs font-semibold text-brand-foreground">
                  {accountLoading ? (
                    <span
                      className="h-3.5 w-3.5 animate-pulse rounded-full bg-brand-foreground/30"
                      aria-hidden="true"
                    />
                  ) : (
                    initials
                  )}
                </span>

                <span className="hidden max-w-28 truncate lg:inline">
                  {accountLoading ? "Account" : displayName}
                </span>

                <ChevronDownIcon
                  className={`h-4 w-4 text-muted transition-transform ${
                    accountMenuOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {accountMenuOpen && (
                <div
                  role="menu"
                  aria-label="Account menu"
                  className="absolute right-0 top-11 w-72 overflow-hidden rounded-2xl border border-border bg-surface shadow-xl"
                >
                  {/* ACCOUNT HEADER */}
                  <div className="border-b border-border px-4 py-4">
                    <div className="flex items-center gap-3.5">
                      <div
                        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-brand-foreground"
                        aria-hidden="true"
                      >
                        {accountLoading ? "…" : initials}
                      </div>

                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-foreground">
                          {accountLoading
                            ? "Loading account..."
                            : displayName}
                        </p>

                        <p className="mt-0.5 truncate text-xs text-muted">
                          {accountLoading
                            ? "Please wait..."
                            : userEmail || "Email unavailable"}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* ACCOUNT LINKS */}
                  <div className="p-1.5">
                    <Link
                      href="/profile"
                      role="menuitem"
                      onClick={closeAccountMenu}
                      className="flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted-strong transition hover:bg-surface-muted hover:text-foreground"
                    >
                      <UserIcon className="h-4 w-4 text-muted" />
                      <span>Profile</span>
                    </Link>

                    <Link
                      href="/settings"
                      role="menuitem"
                      onClick={closeAccountMenu}
                      className="flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-muted-strong transition hover:bg-surface-muted hover:text-foreground"
                    >
                      <SettingsIcon className="h-4 w-4 text-muted" />
                      <span>Settings</span>
                    </Link>
                  </div>

                  {/* SIGN OUT */}
                  <div className="border-t border-border p-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      disabled={signingOut}
                      onClick={handleLogout}
                      className="flex min-h-10 w-full items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                    >
                      <LogOutIcon className="h-4 w-4" />
                      <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* MOBILE CONTROLS */}
          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle size="sm" />

            <button
              type="button"
              onClick={() => setMenuOpen((current) => !current)}
              aria-label={
                menuOpen
                  ? "Close navigation menu"
                  : "Open navigation menu"
              }
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border-strong bg-surface text-muted-strong transition hover:bg-surface-muted hover:text-foreground"
            >
              {menuOpen ? (
                <XIcon className="h-5 w-5" />
              ) : (
                <MenuIcon className="h-5 w-5" />
              )}
            </button>
          </div>
        </div>

        {/* MOBILE NAVIGATION */}
        {menuOpen && (
          <>
            <button
              type="button"
              aria-label="Close navigation menu"
              onClick={closeMenu}
              className="fixed inset-0 top-16 z-40 bg-slate-950/40 backdrop-blur-[2px] md:hidden"
            />

            <div
              id="mobile-navigation"
              className="absolute inset-x-0 top-full z-50 border-b border-border bg-surface shadow-xl md:hidden"
            >
              <div className="mx-auto w-full max-w-7xl px-4 py-4 sm:px-6">
                {/* MOBILE ACCOUNT HEADER */}
                <div className="mb-3 flex items-center gap-3 rounded-xl border border-border bg-surface-muted/70 px-3.5 py-3">
                  <div
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand text-sm font-semibold text-brand-foreground"
                    aria-hidden="true"
                  >
                    {accountLoading ? "…" : initials}
                  </div>

                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {accountLoading
                        ? "Loading account..."
                        : displayName}
                    </p>

                    <p className="truncate text-xs text-muted">
                      {accountLoading
                        ? "Please wait..."
                        : userEmail || "Email unavailable"}
                    </p>
                  </div>
                </div>

                {/* NAVIGATION LINKS */}
                <div className="flex flex-col gap-1">
                  {navigationItems.map((item) => {
                    const active = isActiveRoute(item.href);
                    const Icon = item.icon;

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={closeMenu}
                        aria-current={active ? "page" : undefined}
                        className={`flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition ${
                          active
                            ? "bg-surface-muted font-semibold text-foreground"
                            : "font-medium text-muted-strong hover:bg-surface-muted/70 hover:text-foreground"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 ${
                            active ? "text-accent" : "text-muted"
                          }`}
                        />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>

                {/* MOBILE ACCOUNT ACTIONS */}
                <div className="mt-3 border-t border-border pt-3">
                  <div className="grid grid-cols-2 gap-2">
                    <Link
                      href="/profile"
                      onClick={closeMenu}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                    >
                      <UserIcon className="h-4 w-4 text-muted" />
                      <span>Profile</span>
                    </Link>

                    <Link
                      href="/settings"
                      onClick={closeMenu}
                      className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted"
                    >
                      <SettingsIcon className="h-4 w-4 text-muted" />
                      <span>Settings</span>
                    </Link>
                  </div>

                  <button
                    type="button"
                    disabled={signingOut}
                    onClick={handleLogout}
                    className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-2.5 text-sm font-medium text-red-600 transition hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-50 dark:text-red-400"
                  >
                    <LogOutIcon className="h-4 w-4" />
                    <span>{signingOut ? "Signing out..." : "Sign out"}</span>
                  </button>
                </div>
              </div>
            </div>
          </>
        )}

        {logoutError && (
          <div
            role="alert"
            className="mb-3 flex items-center justify-between gap-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2 text-xs font-medium text-red-700 dark:text-red-300"
          >
            <span>{logoutError}</span>
            <button
              type="button"
              onClick={() => setLogoutError("")}
              aria-label="Dismiss sign out error"
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-current transition hover:bg-red-500/15"
            >
              <XIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </div>
    </nav>
  );
}
