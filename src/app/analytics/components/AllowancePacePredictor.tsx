"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/Card";
import { CalendarIcon, ClockIcon } from "@/app/components/ui/Icons";
import StatusBadge, {
  type StatusBadgeVariant,
} from "@/app/components/ui/StatusBadge";
import type {
  CoursePacePrediction,
  CoursePaceStatusTier,
} from "@/lib/analytics/pace-predictor";
import type { ScopedPacePredictorView } from "@/lib/analytics/pace-view";

type AllowancePacePredictorProps = {
  paceView: ScopedPacePredictorView;
  scopeLabel: string;
};

function getPaceBadgeVariant(status: CoursePaceStatusTier): StatusBadgeVariant {
  switch (status) {
    case "projected_to_exceed":
    case "allowance_exceeded":
    case "limit_reached":
    case "invalid_course_data":
    case "invalid_reference_date":
      return "danger";
    case "projected_near_limit":
    case "missing_semester_dates":
    case "invalid_semester_dates":
    case "reversed_semester_dates":
      return "warning";
    case "within_allowance_pace":
      return "safe";
    case "semester_not_started":
      return "upcoming";
    case "semester_ended":
      return "completed";
    case "no_allowance":
    case "no_absences_recorded":
    default:
      return "neutral";
  }
}

function formatPaceRate(prediction: CoursePacePrediction): string {
  if (prediction.weeklyAbsenceRate === null) {
    return "—";
  }
  return `${prediction.weeklyAbsenceRate.toFixed(2)} / wk`;
}

function formatProjectedRemaining(prediction: CoursePacePrediction): string {
  if (prediction.projectedRemainingAtEnd === null) {
    return "—";
  }
  if (Number.isInteger(prediction.projectedRemainingAtEnd)) {
    return String(prediction.projectedRemainingAtEnd);
  }
  return prediction.projectedRemainingAtEnd.toFixed(1);
}

function formatExhaustionSummary(prediction: CoursePacePrediction): string {
  if (prediction.projectedExhaustionDate !== null) {
    return prediction.projectedExhaustionDate;
  }
  if (prediction.status === "limit_reached") {
    return "Reached now";
  }
  if (prediction.status === "allowance_exceeded") {
    return "Already exceeded";
  }
  if (prediction.status === "within_allowance_pace") {
    return "After semester end";
  }
  if (
    prediction.status === "projected_near_limit" &&
    prediction.projectedAfterSemesterEnd
  ) {
    return "After semester end (< 1 left)";
  }
  return "—";
}

export default function AllowancePacePredictor({
  paceView,
  scopeLabel,
}: AllowancePacePredictorProps) {
  return (
    <section
      aria-labelledby="allowance-pace-predictor-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="allowance-pace-predictor-heading"
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            Allowance Pace Predictor
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Deterministic calendar-pace estimates for {scopeLabel} evaluated on{" "}
            <span className="font-medium text-foreground">
              {paceView.referenceDate}
            </span>
            .
          </p>
        </div>

        <StatusBadge
          variant="neutral"
          label={`Reference date: ${paceView.referenceDate}`}
        />
      </div>

      <AlertBanner variant="info" title="Estimate disclaimer">
        Projections estimate allowance exhaustion strictly from your recorded
        absence pace and inclusive semester start/end calendar dates. They do
        not represent statistical certainty, timetable class frequency, or
        actual class attendance percentages.
      </AlertBanner>

      {paceView.groups.length === 0 || paceView.totalCoursesCount === 0 ? (
        <Card padding="md">
          <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center">
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
              <ClockIcon className="h-5 w-5" />
            </div>
            <h3 className="mt-3 text-sm font-semibold text-foreground">
              No courses available for pace estimates
            </h3>
            <p className="mx-auto mt-1 max-w-md text-xs text-muted">
              Add courses in {scopeLabel} to evaluate calendar-based absence pace
              projections.
            </p>
          </div>
        </Card>
      ) : (
        <div className="space-y-6">
          {paceView.groups.map((group) => (
            <Card key={group.semester.id} padding="md">
              <CardHeader className="gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <CardTitle>{group.semester.name}</CardTitle>
                    <StatusBadge
                      variant={group.semester.is_active ? "active" : "inactive"}
                      label={group.semester.is_active ? "Active" : "Historical"}
                      size="sm"
                    />
                  </div>
                  <CardDescription className="mt-1 flex items-center gap-1.5 text-xs">
                    <CalendarIcon className="h-3.5 w-3.5 text-muted" />
                    <span>
                      {group.semester.start_date && group.semester.end_date
                        ? `${group.semester.start_date} to ${group.semester.end_date}`
                        : "Semester start/end dates not configured"}
                    </span>
                  </CardDescription>
                </div>

                <StatusBadge
                  variant="neutral"
                  label={`${group.predictions.length} course${group.predictions.length === 1 ? "" : "s"}`}
                  size="sm"
                />
              </CardHeader>

              <CardContent className="mt-4">
                {group.predictions.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border bg-surface-muted/40 px-4 py-6 text-center text-xs text-muted">
                    No courses recorded in {group.semester.name}.
                  </div>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {group.predictions.map((prediction) => (
                      <div
                        key={prediction.courseId}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface-muted/40 p-4"
                      >
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="truncate text-sm font-semibold text-foreground">
                                {prediction.courseName}
                              </h3>
                              <p className="mt-0.5 text-xs text-muted">
                                {prediction.courseCode
                                  ? `${prediction.courseCode} • `
                                  : ""}
                                {group.semester.name}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              {prediction.isLowObservationSample && (
                                <StatusBadge
                                  variant="neutral"
                                  label="Early estimate"
                                  size="sm"
                                  showDot={false}
                                />
                              )}
                              <StatusBadge
                                variant={getPaceBadgeVariant(prediction.status)}
                                label={prediction.statusLabel}
                                size="sm"
                              />
                            </div>
                          </div>

                          <p className="text-xs leading-5 text-muted-strong">
                            {prediction.explanation}
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2 border-t border-border pt-3 text-xs sm:grid-cols-3">
                          <div>
                            <p className="text-muted">Taken / Max</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {prediction.absencesTaken} /{" "}
                              {Number.isFinite(prediction.maxAbsences)
                                ? prediction.maxAbsences
                                : "Invalid"}
                            </p>
                          </div>

                          <div>
                            <p className="text-muted">Remaining now</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {prediction.remainingAllowance !== null
                                ? prediction.remainingAllowance
                                : "Invalid"}
                            </p>
                          </div>

                          <div>
                            <p className="text-muted">Recorded pace</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {formatPaceRate(prediction)}
                            </p>
                          </div>

                          <div>
                            <p className="text-muted">Projected rem. at end</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {formatProjectedRemaining(prediction)}
                            </p>
                          </div>

                          <div className="col-span-2">
                            <p className="text-muted">Est. exhaustion date</p>
                            <p className="mt-0.5 font-semibold text-foreground">
                              {formatExhaustionSummary(prediction)}
                            </p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}
