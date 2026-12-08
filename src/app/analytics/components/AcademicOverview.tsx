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
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  ClipboardCheckIcon,
} from "@/app/components/ui/Icons";
import StatusBadge, {
  type StatusBadgeVariant,
} from "@/app/components/ui/StatusBadge";
import type { SemesterScopeSelection } from "@/lib/analytics/filters";
import type {
  OverallAllowanceSummary,
  OverallHealthTier,
  SemesterAllowanceSummary,
} from "@/lib/analytics/types";

type AcademicOverviewProps = {
  overview: OverallAllowanceSummary;
  semesterSummaries: readonly SemesterAllowanceSummary[];
  semesterScope: SemesterScopeSelection;
  scopeLabel: string;
  dateRangeAbsenceCount: number | null;
  dateRangeLabel: string;
  onSelectSemester?: (semesterId: string) => void;
};

function getHealthBadgeVariant(tier: OverallHealthTier): StatusBadgeVariant {
  switch (tier) {
    case "good":
      return "safe";
    case "be_careful":
      return "warning";
    case "attention_needed":
      return "danger";
    case "empty":
    default:
      return "neutral";
  }
}

function formatUtilization(percentage: number | null): string {
  if (percentage === null || !Number.isFinite(percentage)) {
    return "N/A";
  }
  return `${percentage.toFixed(1)}%`;
}

export default function AcademicOverview({
  overview,
  semesterSummaries,
  semesterScope,
  scopeLabel,
  dateRangeAbsenceCount,
  dateRangeLabel,
  onSelectSemester,
}: AcademicOverviewProps) {
  const tierDistributionItems = [
    {
      key: "invalid",
      label: "Invalid data",
      count: overview.countsByTier.invalid,
      variant: "danger" as const,
      dotClass: "bg-red-500",
    },
    {
      key: "exceeded",
      label: "Allowance exceeded",
      count: overview.countsByTier.exceeded,
      variant: "danger" as const,
      dotClass: "bg-red-500",
    },
    {
      key: "limit_reached",
      label: "Limit Reached",
      count: overview.countsByTier.limitReached,
      variant: "danger" as const,
      dotClass: "bg-red-500",
    },
    {
      key: "getting_close",
      label: "Getting Close",
      count: overview.countsByTier.gettingClose,
      variant: "warning" as const,
      dotClass: "bg-amber-500",
    },
    {
      key: "no_allowance",
      label: "No absences allowed",
      count: overview.countsByTier.noAllowance,
      variant: "neutral" as const,
      dotClass: "bg-slate-400 dark:bg-slate-500",
    },
    {
      key: "safe",
      label: "Safe",
      count: overview.countsByTier.safe,
      variant: "safe" as const,
      dotClass: "bg-emerald-500",
    },
  ];

  const showSemesterComparison =
    semesterScope === "all" && semesterSummaries.length > 0;

  return (
    <section aria-labelledby="academic-overview-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="academic-overview-heading"
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            Academic Overview
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Lifetime absence-allowance summary for {scopeLabel}. Allowance metrics
            remain independent of date-range filters.
          </p>
        </div>

        <StatusBadge
          variant={getHealthBadgeVariant(overview.overallHealth.tier)}
          label={`Overall health: ${overview.overallHealth.label}`}
        />
      </div>

      {/* KPI SUMMARY STRIP */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card padding="md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Total absences logged
            </p>
            <ClipboardCheckIcon className="h-4 w-4 text-muted" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            {overview.totalAbsences}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {dateRangeAbsenceCount !== null ? (
              <>
                <span className="font-medium text-foreground">
                  {dateRangeAbsenceCount}
                </span>{" "}
                logged in selected range ({dateRangeLabel})
              </>
            ) : (
              "Selected range count unavailable (fix invalid dates)"
            )}
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Maximum allowed absences
            </p>
            <BookOpenIcon className="h-4 w-4 text-muted" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            {overview.totalAllowedAbsences}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            Across {overview.validCourseCount} valid course
            {overview.validCourseCount === 1 ? "" : "s"}
            {overview.hasInvalidCourses
              ? ` (${overview.invalidCourseCount} invalid excluded)`
              : ""}
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Remaining allowance
            </p>
            <CheckCircleIcon className="h-4 w-4 text-muted" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            {overview.totalRemainingAllowance}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {overview.totalExceededBy > 0 ? (
              <span className="font-medium text-danger">
                +{overview.totalExceededBy} over limit across{" "}
                {overview.exceededCourseCount} exceeded course
                {overview.exceededCourseCount === 1 ? "" : "s"}
              </span>
            ) : (
              "Combined remaining buffer across valid courses"
            )}
          </p>
        </Card>

        <Card padding="md">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Allowance utilization
            </p>
            <AlertTriangleIcon className="h-4 w-4 text-muted" />
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            {formatUtilization(overview.overallUtilizationPercentage)}
          </p>
          <p className="mt-1.5 text-xs text-muted">
            {overview.overallUtilizationPercentage !== null
              ? "Share of positive allowance used (not class attendance %)"
              : "No valid courses with positive absence allowance"}
          </p>
        </Card>
      </div>

      {/* HEALTH DISTRIBUTION BY ALLOWANCE TIER */}
      <Card padding="md">
        <CardHeader>
          <div>
            <CardTitle>Course Health Distribution</CardTitle>
            <CardDescription className="mt-1">
              Courses grouped across all six allowance statuses (
              {overview.courseCount} total). Zero-allowance courses are tracked
              separately from Limit Reached.
            </CardDescription>
          </div>
          <StatusBadge
            variant={getHealthBadgeVariant(overview.overallHealth.tier)}
            label={overview.overallHealth.label}
            size="sm"
          />
        </CardHeader>

        <CardContent className="mt-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {tierDistributionItems.map((item) => (
              <div
                key={item.key}
                className="rounded-xl border border-border bg-surface-muted/50 px-3.5 py-3"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 shrink-0 rounded-full ${item.dotClass}`}
                    aria-hidden="true"
                  />
                  <p className="truncate text-xs font-medium text-muted-strong">
                    {item.label}
                  </p>
                </div>
                <p className="mt-2 text-xl font-semibold tracking-tight text-foreground">
                  {item.count}
                </p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* SEMESTER COMPARISON (ALL SEMESTERS SCOPE) */}
      {showSemesterComparison && (
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Semester Comparison</CardTitle>
              <CardDescription className="mt-1">
                Active and historical semesters included in All Semesters. Select
                a semester to scope all analytics views.
              </CardDescription>
            </div>
            <CalendarIcon className="hidden h-5 w-5 text-muted sm:block" />
          </CardHeader>

          <CardContent className="mt-4">
            <div className="grid gap-3 md:grid-cols-2">
              {semesterSummaries.map((item) => (
                <div
                  key={item.semesterId}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="truncate text-sm font-semibold text-foreground">
                          {item.semesterName}
                        </h3>
                        <StatusBadge
                          variant={item.isActive ? "active" : "inactive"}
                          label={item.isActive ? "Active" : "Historical"}
                          size="sm"
                        />
                      </div>
                      <p className="mt-1 text-xs text-muted">
                        {item.hasCompleteDates
                          ? `${item.startDate} to ${item.endDate}`
                          : "Dates not set"}
                      </p>
                    </div>

                    <StatusBadge
                      variant={getHealthBadgeVariant(
                        item.summary.overallHealth.tier
                      )}
                      label={item.summary.overallHealth.label}
                      size="sm"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-2 border-t border-border pt-3 text-xs">
                    <div>
                      <p className="text-muted">Courses</p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {item.summary.courseCount}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Logged</p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {item.summary.totalAbsences}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Remaining</p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {item.summary.totalRemainingAllowance}
                      </p>
                    </div>
                    <div>
                      <p className="text-muted">Utilization</p>
                      <p className="mt-0.5 font-semibold text-foreground">
                        {formatUtilization(
                          item.summary.overallUtilizationPercentage
                        )}
                      </p>
                    </div>
                  </div>

                  {onSelectSemester && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => onSelectSemester(item.semesterId)}
                        className="inline-flex min-h-8 items-center justify-center rounded-lg border border-border-strong bg-surface px-3 py-1 text-xs font-medium text-foreground transition hover:bg-surface-muted"
                      >
                        Scope to semester
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </section>
  );
}
