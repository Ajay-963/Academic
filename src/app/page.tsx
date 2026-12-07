import AcademicLogo from "@/app/components/AcademicLogo";
import { Card } from "@/app/components/ui/Card";
import {
  AcademicCapIcon,
  ArrowRightIcon,
  BarChartIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClockIcon,
  MapPinIcon,
} from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import Link from "next/link";

const features = [
  {
    title: "Manage semesters",
    description:
      "Keep your current and previous semesters organized with clear date ranges and status tracking.",
    icon: AcademicCapIcon,
  },
  {
    title: "Track courses & absences",
    description:
      "Monitor every course and keep an eye on your absence allowance before limits get tight.",
    icon: BookOpenIcon,
  },
  {
    title: "Plan your timetable",
    description:
      "Organize your weekly classes by day, time, and room so your week is always easy to scan.",
    icon: CalendarIcon,
  },
  {
    title: "See your academic overview",
    description:
      "Get a focused summary of your semester progress without jumping across spreadsheets or portals.",
    icon: BarChartIcon,
  },
];

const previewSchedule = [
  {
    course: "Computer Networks",
    time: "10:00 AM",
    location: "Room 204",
  },
  {
    course: "Operating Systems",
    time: "2:00 PM",
    location: "Lab 3",
  },
];

export default function Home() {
  return (
    <main className="flex-1 bg-background text-foreground">
      {/* HERO */}
      <section className="mx-auto grid w-full max-w-7xl gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pb-24 sm:pt-16 lg:grid-cols-[1.05fr_0.95fr] lg:items-center lg:gap-16 lg:px-8 lg:pb-24 lg:pt-20">
        {/* HERO CONTENT */}
        <div className="max-w-2xl">
          <StatusBadge
            variant="ongoing"
            label="Your academic life, organized"
            size="md"
          />

          <h1 className="mt-6 text-4xl font-semibold tracking-tight text-foreground sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1]">
            Stay on top of your{" "}
            <span className="text-muted">academic life.</span>
          </h1>

          <p className="mt-5 max-w-xl text-base leading-7 text-muted-strong sm:text-lg sm:leading-8">
            Academic brings your semesters, courses, absences, and timetable
            together in one calm, focused workspace — so you spend less time
            organizing and more time studying.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
            >
              <span>Get started</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>

            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-6 py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
            >
              I already have an account
            </Link>
          </div>

          <ul className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs font-medium text-muted">
            <li className="inline-flex items-center gap-1.5">
              <CheckCircleIcon className="h-4 w-4 text-success" />
              <span>Semester management</span>
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CheckCircleIcon className="h-4 w-4 text-success" />
              <span>Course & absence tracking</span>
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CheckCircleIcon className="h-4 w-4 text-success" />
              <span>Weekly timetable</span>
            </li>
          </ul>
        </div>

        {/* PRODUCT PREVIEW */}
        <div className="mx-auto w-full max-w-xl lg:mx-0">
          <Card padding="none" className="overflow-hidden shadow-lg">
            {/* PREVIEW CHROME */}
            <div className="flex items-center justify-between border-b border-border bg-surface-muted/50 px-4 py-3">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
                <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
                <span className="h-2.5 w-2.5 rounded-full bg-border-strong" />
              </div>

              <span className="text-xs font-medium text-muted">
                Academic Overview
              </span>
            </div>

            {/* PREVIEW BODY */}
            <div className="space-y-4 p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-medium uppercase tracking-wider text-muted">
                    Dashboard preview
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-foreground">
                    Your academic life, at a glance
                  </h2>
                </div>

                <StatusBadge variant="active" label="Active semester" size="sm" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                  <p className="text-xs font-medium text-muted">
                    Current semester
                  </p>
                  <p className="mt-1.5 text-base font-semibold text-foreground">
                    Progress tracked
                  </p>
                  <div
                    className="mt-3 h-1.5 overflow-hidden rounded-full bg-border"
                    aria-hidden="true"
                  >
                    <div className="h-full w-3/4 rounded-full bg-accent" />
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-surface-muted/60 p-4">
                  <p className="text-xs font-medium text-muted">
                    Absence allowance
                  </p>
                  <p className="mt-1.5 text-base font-semibold text-foreground">
                    Courses monitored
                  </p>
                  <div className="mt-2.5">
                    <StatusBadge
                      variant="safe"
                      label="Within safe limit"
                      size="sm"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-border bg-surface p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-medium text-muted">
                      Weekly schedule
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      Keep your classes organized
                    </p>
                  </div>

                  <span className="rounded-lg border border-border bg-surface-muted px-2.5 py-1 text-xs font-medium text-muted-strong">
                    Today
                  </span>
                </div>

                <div className="mt-3.5 space-y-2">
                  {previewSchedule.map((item) => (
                    <div
                      key={item.course}
                      className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-muted/50 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-xs font-semibold text-foreground">
                          {item.course}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-muted">
                          <ClockIcon className="h-3 w-3" />
                          <span>{item.time}</span>
                        </p>
                      </div>

                      <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-muted-strong">
                        <MapPinIcon className="h-3 w-3 text-muted" />
                        <span>{item.location}</span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* FEATURES */}
      <section className="border-y border-border bg-surface/60">
        <div className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-accent">
              Everything in one place
            </p>

            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
              Built around your academic workflow.
            </h2>

            <p className="mt-3 text-base leading-7 text-muted-strong">
              Academic keeps the everyday parts of managing your semester
              together without adding unnecessary complexity.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => {
              const Icon = feature.icon;

              return (
                <Card key={feature.title} padding="md" className="flex flex-col">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
                    <Icon className="h-5 w-5" />
                  </div>

                  <h3 className="mt-5 text-base font-semibold text-foreground">
                    {feature.title}
                  </h3>

                  <p className="mt-2 text-sm leading-6 text-muted">
                    {feature.description}
                  </p>
                </Card>
              );
            })}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto w-full max-w-7xl px-4 py-16 sm:px-6 sm:py-20 lg:px-8">
        <Card
          padding="lg"
          className="flex flex-col items-start justify-between gap-6 rounded-3xl sm:px-10 sm:py-12 lg:flex-row lg:items-center"
        >
          <div className="max-w-xl">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground sm:text-3xl">
              Ready to organize your semester?
            </h2>

            <p className="mt-2.5 text-sm leading-6 text-muted sm:text-base">
              Create your Academic account and keep your semesters, courses,
              absences, and schedule in one calm workspace.
            </p>
          </div>

          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Link
              href="/signup"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-6 py-3 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
            >
              <span>Create your account</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>

            <Link
              href="/login"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-5 py-3 text-sm font-semibold text-foreground transition hover:bg-surface-muted"
            >
              Login
            </Link>
          </div>
        </Card>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-border bg-surface/40">
        <div className="mx-auto flex w-full max-w-7xl flex-col gap-4 px-4 py-8 text-xs text-muted sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <AcademicLogo href="/" showName={false} size="sm" />
            <p>Academic — manage your academic life in one place.</p>
          </div>

          <div className="flex items-center gap-4">
            <Link
              href="/login"
              className="font-medium text-muted-strong transition hover:text-foreground"
            >
              Login
            </Link>
            <Link
              href="/signup"
              className="font-medium text-muted-strong transition hover:text-foreground"
            >
              Create account
            </Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
