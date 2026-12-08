"use client";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/Card";
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  BookOpenIcon,
} from "@/app/components/ui/Icons";
import StatusBadge, {
  type StatusBadgeVariant,
} from "@/app/components/ui/StatusBadge";
import {
  filterCourseInsightRows,
  sortCourseInsightRows,
  type CourseInsightRow,
  type CourseInsightsFilterOption,
  type CourseInsightsSortOption,
} from "@/lib/analytics/overview-insights";
import type { CourseAllowanceStatus } from "@/lib/analytics/types";
import Link from "next/link";
import { useId, useMemo, useState } from "react";

type CourseInsightsSectionProps = {
  courseRows: readonly CourseInsightRow[];
  scopeLabel: string;
};

function getCourseBadgeProps(status: CourseAllowanceStatus): {
  variant: StatusBadgeVariant;
  label: string;
} {
  switch (status.tier) {
    case "safe":
      return { variant: "safe", label: status.label };
    case "getting_close":
      return { variant: "warning", label: status.label };
    case "limit_reached":
      return { variant: "danger", label: status.label };
    case "exceeded":
      return { variant: "danger", label: status.label };
    case "no_allowance":
      return { variant: "neutral", label: status.label };
    case "invalid":
      return { variant: "danger", label: status.label };
  }
}

function getProgressBarClass(status: CourseAllowanceStatus): string {
  switch (status.tier) {
    case "safe":
      return "bg-emerald-500";
    case "getting_close":
      return "bg-amber-500";
    case "limit_reached":
    case "exceeded":
    case "invalid":
      return "bg-red-500";
    case "no_allowance":
      return "bg-slate-400 dark:bg-slate-500";
  }
}

function formatCourseUtilization(row: CourseInsightRow): string {
  const { metric } = row;
  if (metric.status.isInvalid) {
    return "Unavailable";
  }
  if (metric.status.isZeroAllowance) {
    return metric.status.isExceeded ? "Exceeded (0 max)" : "N/A (0 max)";
  }
  if (metric.utilizationPercentage === null) {
    return "N/A";
  }
  return `${metric.utilizationPercentage.toFixed(1)}%`;
}

export default function CourseInsightsSection({
  courseRows,
  scopeLabel,
}: CourseInsightsSectionProps) {
  const sortSelectId = useId();
  const [filterOption, setFilterOption] =
    useState<CourseInsightsFilterOption>("all");
  const [sortOption, setSortOption] =
    useState<CourseInsightsSortOption>("risk_priority");

  const filterCounts = useMemo(() => {
    return {
      all: courseRows.length,
      needs_attention: filterCourseInsightRows(courseRows, "needs_attention")
        .length,
      no_allowance: filterCourseInsightRows(courseRows, "no_allowance").length,
      safe: filterCourseInsightRows(courseRows, "safe").length,
    };
  }, [courseRows]);

  const visibleRows = useMemo(() => {
    const filtered = filterCourseInsightRows(courseRows, filterOption);
    return sortCourseInsightRows(filtered, sortOption);
  }, [courseRows, filterOption, sortOption]);

  const filterButtons: {
    value: CourseInsightsFilterOption;
    label: string;
    count: number;
  }[] = [
    { value: "all", label: "All", count: filterCounts.all },
    {
      value: "needs_attention",
      label: "Needs attention",
      count: filterCounts.needs_attention,
    },
    {
      value: "no_allowance",
      label: "No allowance",
      count: filterCounts.no_allowance,
    },
    { value: "safe", label: "Safe", count: filterCounts.safe },
  ];

  return (
    <section aria-labelledby="course-insights-heading">
      <Card padding="md">
        <CardHeader className="gap-4">
          <div>
            <CardTitle id="course-insights-heading">Course Insights</CardTitle>
            <CardDescription className="mt-1">
              Course-level absence-allowance standing for {scopeLabel}, sorted
              deterministically by risk priority.
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={sortSelectId} className="text-xs text-muted">
              Sort by
            </label>
            <select
              id={sortSelectId}
              value={sortOption}
              onChange={(event) =>
                setSortOption(event.target.value as CourseInsightsSortOption)
              }
              className="min-h-9 rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition focus:border-accent"
            >
              <option value="risk_priority">Risk priority</option>
              <option value="most_absences">Most absences logged</option>
              <option value="name_asc">Course name (A–Z)</option>
            </select>
          </div>
        </CardHeader>

        <CardContent className="mt-4 space-y-4">
          {courseRows.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
                <BookOpenIcon className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-sm font-semibold text-foreground">
                No courses found in {scopeLabel}
              </h3>
              <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">
                Add courses on the Courses page to track absence allowance and
                course standing here.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  href="/courses"
                  className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted"
                >
                  <span>Go to Courses</span>
                  <ArrowRightIcon className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ) : (
            <>
              {/* STATUS CATEGORY FILTER PILLS */}
              <div
                role="group"
                aria-label="Filter courses by allowance standing"
                className="flex flex-wrap items-center gap-2"
              >
                {filterButtons.map((btn) => {
                  const active = filterOption === btn.value;
                  return (
                    <button
                      key={btn.value}
                      type="button"
                      onClick={() => setFilterOption(btn.value)}
                      aria-pressed={active}
                      className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                        active
                          ? "border-accent bg-accent/10 text-foreground"
                          : "border-border bg-surface-muted/50 text-muted-strong hover:bg-surface-muted hover:text-foreground"
                      }`}
                    >
                      <span>{btn.label}</span>
                      <span className="text-[11px] opacity-80">
                        ({btn.count})
                      </span>
                    </button>
                  );
                })}
              </div>

              {visibleRows.length === 0 ? (
                <div className="rounded-xl border border-border bg-surface-muted/40 px-4 py-6 text-center text-xs text-muted">
                  No courses match this allowance filter in {scopeLabel}.
                </div>
              ) : (
                <>
                  {/* DESKTOP TABLE */}
                  <div className="hidden overflow-x-auto lg:block">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-border text-xs font-medium uppercase tracking-wider text-muted">
                          <th className="py-3 pr-4">Course</th>
                          <th className="px-3 py-3">Semester</th>
                          <th className="px-3 py-3 text-right">Taken</th>
                          <th className="px-3 py-3 text-right">Max allowed</th>
                          <th className="px-3 py-3 text-right">Remaining</th>
                          <th className="px-3 py-3">Allowance utilization</th>
                          <th className="py-3 pl-3 text-right">Standing</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-border">
                        {visibleRows.map((row) => {
                          const { metric, semesterName, semesterIsActive } =
                            row;
                          const badge = getCourseBadgeProps(metric.status);
                          const utilizationText = formatCourseUtilization(row);
                          const barWidth =
                            metric.clampedUtilizationPercentage ??
                            (metric.status.isExceeded ? 100 : 0);

                          return (
                            <tr
                              key={metric.courseId}
                              className="align-middle transition hover:bg-surface-muted/30"
                            >
                              <td className="py-3.5 pr-4">
                                <div className="min-w-0">
                                  <p className="font-semibold text-foreground">
                                    {metric.courseName}
                                  </p>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                                    {metric.courseCode ? (
                                      <span className="font-mono">
                                        {metric.courseCode}
                                      </span>
                                    ) : (
                                      <span>No code</span>
                                    )}
                                    {metric.warnings.length > 0 && (
                                      <span
                                        title={metric.warnings
                                          .map((w) => w.message)
                                          .join(" ")}
                                        className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-300"
                                      >
                                        <AlertTriangleIcon className="h-3.5 w-3.5" />
                                        <span>Warning</span>
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </td>

                              <td className="px-3 py-3.5 text-xs text-muted-strong">
                                <span>{semesterName}</span>
                                {semesterIsActive && (
                                  <span className="ml-1.5 rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                                    Active
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-3.5 text-right font-medium text-foreground">
                                {metric.absencesTaken}
                              </td>

                              <td className="px-3 py-3.5 text-right text-muted-strong">
                                {Number.isFinite(metric.maxAbsences)
                                  ? metric.maxAbsences
                                  : "Invalid"}
                              </td>

                              <td className="px-3 py-3.5 text-right">
                                {metric.remainingAllowance !== null ? (
                                  <div>
                                    <span className="font-medium text-foreground">
                                      {metric.remainingAllowance}
                                    </span>
                                    {metric.exceededBy !== null &&
                                      metric.exceededBy > 0 && (
                                        <p className="text-[11px] font-medium text-danger">
                                          +{metric.exceededBy} over
                                        </p>
                                      )}
                                  </div>
                                ) : (
                                  <span className="text-xs font-medium text-danger">
                                    Invalid
                                  </span>
                                )}
                              </td>

                              <td className="px-3 py-3.5">
                                <div className="w-36">
                                  <div className="flex items-center justify-between text-xs">
                                    <span className="font-medium text-foreground">
                                      {utilizationText}
                                    </span>
                                  </div>
                                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                                    <div
                                      className={`h-full rounded-full ${getProgressBarClass(
                                        metric.status
                                      )}`}
                                      style={{ width: `${barWidth}%` }}
                                    />
                                  </div>
                                </div>
                              </td>

                              <td className="py-3.5 pl-3 text-right">
                                <StatusBadge
                                  variant={badge.variant}
                                  label={badge.label}
                                  size="sm"
                                />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* MOBILE & TABLET CARDS */}
                  <div className="grid gap-3 md:grid-cols-2 lg:hidden">
                    {visibleRows.map((row) => {
                      const { metric, semesterName, semesterIsActive } = row;
                      const badge = getCourseBadgeProps(metric.status);
                      const utilizationText = formatCourseUtilization(row);
                      const barWidth =
                        metric.clampedUtilizationPercentage ??
                        (metric.status.isExceeded ? 100 : 0);

                      return (
                        <div
                          key={metric.courseId}
                          className="rounded-xl border border-border bg-surface-muted/40 p-4"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-semibold text-foreground">
                                {metric.courseName}
                              </h3>
                              <p className="mt-0.5 text-xs text-muted">
                                {metric.courseCode
                                  ? `${metric.courseCode} • `
                                  : ""}
                                {semesterName}
                                {semesterIsActive ? " (Active)" : ""}
                              </p>
                            </div>

                            <StatusBadge
                              variant={badge.variant}
                              label={badge.label}
                              size="sm"
                            />
                          </div>

                          <div className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                            <div>
                              <p className="text-muted">Taken</p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {metric.absencesTaken}
                              </p>
                            </div>
                            <div>
                              <p className="text-muted">Max allowed</p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {Number.isFinite(metric.maxAbsences)
                                  ? metric.maxAbsences
                                  : "Invalid"}
                              </p>
                            </div>
                            <div>
                              <p className="text-muted">Remaining</p>
                              <p className="mt-0.5 font-semibold text-foreground">
                                {metric.remainingAllowance !== null
                                  ? metric.remainingAllowance
                                  : "Invalid"}
                                {metric.exceededBy !== null &&
                                  metric.exceededBy > 0 && (
                                    <span className="ml-1 text-danger">
                                      (+{metric.exceededBy})
                                    </span>
                                  )}
                              </p>
                            </div>
                          </div>

                          <div className="mt-3">
                            <div className="flex items-center justify-between text-xs">
                              <span className="text-muted">
                                Allowance utilization
                              </span>
                              <span className="font-medium text-foreground">
                                {utilizationText}
                              </span>
                            </div>
                            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                              <div
                                className={`h-full rounded-full ${getProgressBarClass(
                                  metric.status
                                )}`}
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs text-muted">
                <span>
                  Manage active semester courses or log new absences on their
                  dedicated pages.
                </span>
                <div className="flex flex-wrap items-center gap-3">
                  <Link
                    href="/courses"
                    className="font-medium text-accent hover:underline"
                  >
                    Manage Courses
                  </Link>
                  <Link
                    href="/absences"
                    className="font-medium text-accent hover:underline"
                  >
                    Manage Absences
                  </Link>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
