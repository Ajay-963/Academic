"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/Card";
import StatusBadge from "@/app/components/ui/StatusBadge";
import {
  calculateWhatIfAttendance,
  type WhatIfCalculatorInput,
} from "@/lib/analytics/what-if-calculator";
import { useId, useMemo, useState } from "react";

function formatPercentageValue(value: number): string {
  const rounded = Number(value.toFixed(2));
  return `${rounded}%`;
}

function formatDeltaPoints(delta: number): string {
  const rounded = Number(delta.toFixed(2));
  const prefix = rounded > 0 ? "+" : "";
  return `${prefix}${rounded} pp`;
}

export default function WhatIfCalculator() {
  const conductedId = useId();
  const attendedId = useId();
  const targetId = useId();

  // Strictly start all three user inputs empty without localStorage persistence.
  const [inputs, setInputs] = useState<WhatIfCalculatorInput>({
    classesConducted: "",
    classesAttended: "",
    targetPercentage: "",
  });

  const result = useMemo(() => calculateWhatIfAttendance(inputs), [inputs]);

  const hasAnyInput =
    inputs.classesConducted.length > 0 ||
    inputs.classesAttended.length > 0 ||
    inputs.targetPercentage.length > 0;

  return (
    <section aria-labelledby="what-if-calculator-heading">
      <Card padding="md">
        <CardHeader className="gap-3">
          <div>
            <CardTitle id="what-if-calculator-heading">
              What-if Attendance Calculator
            </CardTitle>
            <CardDescription className="mt-1">
              Test hypothetical class attendance scenarios manually. Inputs are
              never saved and do not modify your recorded Academic absences or
              course allowances.
            </CardDescription>
          </div>

          <StatusBadge
            variant="neutral"
            label="Hypothetical only"
            size="sm"
          />
        </CardHeader>

        <CardContent className="mt-4 space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            {/* CLASSES CONDUCTED */}
            <div>
              <label
                htmlFor={conductedId}
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Classes conducted
              </label>
              <input
                id={conductedId}
                type="text"
                inputMode="numeric"
                placeholder="e.g. 40"
                value={inputs.classesConducted}
                onChange={(event) =>
                  setInputs((prev) => ({
                    ...prev,
                    classesConducted: event.target.value,
                  }))
                }
                aria-invalid={result.errors.classesConducted !== null}
                aria-describedby={
                  result.errors.classesConducted
                    ? `${conductedId}-err`
                    : undefined
                }
                className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
              />
              {result.errors.classesConducted && (
                <p
                  id={`${conductedId}-err`}
                  className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {result.errors.classesConducted}
                </p>
              )}
            </div>

            {/* CLASSES ATTENDED */}
            <div>
              <label
                htmlFor={attendedId}
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Classes attended
              </label>
              <input
                id={attendedId}
                type="text"
                inputMode="numeric"
                placeholder="e.g. 32"
                value={inputs.classesAttended}
                onChange={(event) =>
                  setInputs((prev) => ({
                    ...prev,
                    classesAttended: event.target.value,
                  }))
                }
                aria-invalid={result.errors.classesAttended !== null}
                aria-describedby={
                  result.errors.classesAttended
                    ? `${attendedId}-err`
                    : undefined
                }
                className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
              />
              {result.errors.classesAttended && (
                <p
                  id={`${attendedId}-err`}
                  className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {result.errors.classesAttended}
                </p>
              )}
            </div>

            {/* TARGET PERCENTAGE */}
            <div>
              <label
                htmlFor={targetId}
                className="mb-1.5 block text-sm font-medium text-foreground"
              >
                Target attendance (%)
              </label>
              <input
                id={targetId}
                type="text"
                inputMode="decimal"
                placeholder="e.g. 75"
                value={inputs.targetPercentage}
                onChange={(event) =>
                  setInputs((prev) => ({
                    ...prev,
                    targetPercentage: event.target.value,
                  }))
                }
                aria-invalid={result.errors.targetPercentage !== null}
                aria-describedby={
                  result.errors.targetPercentage
                    ? `${targetId}-err`
                    : undefined
                }
                className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
              />
              {result.errors.targetPercentage && (
                <p
                  id={`${targetId}-err`}
                  className="mt-1.5 text-xs font-medium text-red-600 dark:text-red-400"
                >
                  {result.errors.targetPercentage}
                </p>
              )}
            </div>
          </div>

          {hasAnyInput && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setInputs({
                    classesConducted: "",
                    classesAttended: "",
                    targetPercentage: "",
                  })
                }
                className="inline-flex min-h-8 items-center justify-center rounded-xl border border-border-strong bg-surface px-3 py-1 text-xs font-medium text-foreground transition hover:bg-surface-muted"
              >
                Clear inputs
              </button>
            </div>
          )}

          {result.errors.general && (
            <AlertBanner variant="error">{result.errors.general}</AlertBanner>
          )}

          <div aria-live="polite">
            {result.status === "incomplete" ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-5 text-xs text-muted">
                Enter values for classes conducted, classes attended, and your
                target percentage to calculate a hypothetical scenario.
              </div>
            ) : result.status === "invalid" ? (
              <div className="rounded-xl border border-red-500/25 bg-red-500/5 px-4 py-4 text-xs text-red-700 dark:text-red-300">
                Fix the highlighted input values above to compute hypothetical
                results.
              </div>
            ) : (
              <div className="space-y-4 rounded-xl border border-border bg-surface-muted/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-medium text-muted-strong">
                    Hypothetical scenario based strictly on your manual inputs (
                    {result.metrics.classesAttended} attended of{" "}
                    {result.metrics.classesConducted} conducted)
                  </p>
                  <StatusBadge
                    variant={
                      result.metrics.targetAchieved ? "safe" : "warning"
                    }
                    label={
                      result.metrics.targetAchieved
                        ? "Target achieved"
                        : "Below target"
                    }
                    size="sm"
                  />
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  <div className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Hypothetical attendance
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-foreground">
                      {formatPercentageValue(
                        result.metrics.hypotheticalAttendancePercentage
                      )}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Target
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-foreground">
                      {formatPercentageValue(result.metrics.targetPercentage)}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Difference
                    </p>
                    <p
                      className={`mt-1.5 text-xl font-semibold ${
                        result.metrics.targetAchieved
                          ? "text-emerald-700 dark:text-emerald-300"
                          : "text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {formatDeltaPoints(
                        result.metrics.percentageDifferenceFromTarget
                      )}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Classes needed
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-foreground">
                      {result.metrics.targetUnreachable
                        ? "Unreachable"
                        : result.metrics.additionalClassesNeeded}
                    </p>
                    {result.metrics.targetUnreachable && (
                      <p className="mt-1 text-[11px] text-amber-700 dark:text-amber-300">
                        100% cannot be reached after a missed class.
                      </p>
                    )}
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-3">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Skippable classes
                    </p>
                    <p className="mt-1.5 text-xl font-semibold text-foreground">
                      {result.metrics.skippableClassesWithoutDropping}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
