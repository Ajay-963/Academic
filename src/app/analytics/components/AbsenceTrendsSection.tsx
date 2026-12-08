"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/Card";
import { BarChartIcon, CalendarIcon } from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import {
  computeTrendChartSvgWidth,
  type ScopedAbsenceTrendsView,
  type TrendChartPoint,
  type TrendSeriesSummary,
} from "@/lib/analytics/trend-charts";
import { useMemo, useState } from "react";

type AbsenceTrendsSectionProps = {
  trendsView: ScopedAbsenceTrendsView;
  scopeLabel: string;
  dateRangeLabel: string;
};

type TrendGranularity = "weekly" | "monthly";

function buildIntegerTicks(maxValue: number): number[] {
  if (maxValue <= 0) {
    return [0, 1];
  }
  if (maxValue <= 4) {
    return Array.from({ length: maxValue + 1 }, (_, i) => i);
  }
  const step = Math.ceil(maxValue / 4);
  const ticks: number[] = [];
  for (let v = 0; v < maxValue; v += step) {
    ticks.push(v);
  }
  ticks.push(maxValue);
  return ticks;
}

function TrendColumnChart({
  title,
  series,
  granularity,
}: {
  title: string;
  series: TrendSeriesSummary;
  granularity: TrendGranularity;
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const selectedPoint: TrendChartPoint | null = useMemo(() => {
    if (series.points.length === 0) {
      return null;
    }
    const found = selectedKey
      ? series.points.find((point) => point.key === selectedKey)
      : undefined;
    if (found) {
      return found;
    }
    return (
      series.points.find((point) => point.count > 0) ?? series.points[0] ?? null
    );
  }, [selectedKey, series.points]);

  if (!series.appliedRange.isValid) {
    return (
      <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center text-xs text-muted">
        Fix the invalid date range filter above to inspect {title.toLowerCase()}.
      </div>
    );
  }

  if (series.points.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center">
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
          <CalendarIcon className="h-5 w-5" />
        </div>
        <h3 className="mt-3 text-sm font-semibold text-foreground">
          No logged absences in this scope
        </h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-5 text-muted">
          No absence records exist for the selected semester and date range.
          Zero logged records only indicates no absences were entered, not a
          verified attendance percentage.
        </p>
      </div>
    );
  }

  const paddingLeft = 34;
  const paddingRight = 16;
  const paddingTop = 20;
  const paddingBottom = 38;
  const plotHeight = 148;
  const svgWidth = computeTrendChartSvgWidth(series.points.length, granularity);
  const svgHeight = paddingTop + plotHeight + paddingBottom;
  const plotWidth = svgWidth - paddingLeft - paddingRight;
  const slotWidth = plotWidth / series.points.length;
  const barWidth = Math.max(14, Math.min(34, slotWidth * 0.56));
  const yCeiling = Math.max(1, series.maxCount);
  const ticks = buildIntegerTicks(series.maxCount);

  return (
    <div className="space-y-3">
      <div className="w-full overflow-x-auto pb-1">
        <svg
          role="img"
          aria-label={`${title}: ${series.totalMatchedAbsences} absences logged across ${series.points.length} ${granularity === "weekly" ? "weeks" : "months"}`}
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          style={{ minWidth: `${svgWidth}px` }}
          className="h-56 w-full select-none"
        >
          {/* Horizontal gridlines & integer Y-axis labels */}
          {ticks.map((tick) => {
            const yPos =
              paddingTop + plotHeight - (tick / yCeiling) * plotHeight;
            return (
              <g key={`tick-${tick}`}>
                <line
                  x1={paddingLeft}
                  y1={yPos}
                  x2={svgWidth - paddingRight}
                  y2={yPos}
                  stroke="var(--border)"
                  strokeDasharray={tick === 0 ? undefined : "3 3"}
                  strokeWidth={1}
                />
                <text
                  x={paddingLeft - 8}
                  y={yPos + 3.5}
                  textAnchor="end"
                  fontSize={10}
                  fill="var(--muted)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Bars */}
          {series.points.map((point, index) => {
            const centerX = paddingLeft + slotWidth * (index + 0.5);
            const x = centerX - barWidth / 2;
            const rawHeight =
              point.count > 0 ? (point.count / yCeiling) * plotHeight : 3;
            const barHeight = Math.max(point.count > 0 ? 6 : 3, rawHeight);
            const y = paddingTop + plotHeight - barHeight;
            const isSelected = selectedPoint?.key === point.key;
            const labelStep = series.points.length > 18 ? 2 : 1;
            const showXAxisLabel =
              index % labelStep === 0 ||
              index === series.points.length - 1 ||
              isSelected;

            return (
              <g
                key={point.key}
                role="button"
                tabIndex={0}
                aria-label={`${point.label}: ${point.countLabel}. ${point.rangeDescription}`}
                aria-pressed={isSelected}
                onClick={() => setSelectedKey(point.key)}
                onFocus={() => setSelectedKey(point.key)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    setSelectedKey(point.key);
                  }
                }}
                className="cursor-pointer focus:outline-none"
              >
                <title>
                  {`${point.label} (${point.rangeDescription}): ${point.countLabel}${
                    point.boundaryNote ? ` — ${point.boundaryNote}` : ""
                  }`}
                </title>

                {/* Invisible larger hit target for touch/mouse convenience */}
                <rect
                  x={paddingLeft + slotWidth * index}
                  y={paddingTop}
                  width={slotWidth}
                  height={plotHeight + 24}
                  fill="transparent"
                />

                {/* Selection ring */}
                {isSelected && (
                  <rect
                    x={x - 3}
                    y={y - 3}
                    width={barWidth + 6}
                    height={barHeight + 6}
                    rx={6}
                    fill="none"
                    stroke="var(--ring)"
                    strokeWidth={1.75}
                  />
                )}

                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={barHeight}
                  rx={point.count > 0 ? 4 : 1.5}
                  fill={
                    point.count > 0 ? "var(--accent)" : "var(--border-strong)"
                  }
                  opacity={point.count > 0 ? (isSelected ? 1 : 0.88) : 0.7}
                />

                {/* Value readout above bar */}
                <text
                  x={centerX}
                  y={y - 5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={point.count > 0 ? 600 : 400}
                  fill={point.count > 0 ? "var(--foreground)" : "var(--muted)"}
                >
                  {point.count}
                </text>

                {/* X-axis label */}
                {showXAxisLabel && (
                  <text
                    x={centerX}
                    y={paddingTop + plotHeight + 16}
                    textAnchor="middle"
                    fontSize={10}
                    fontWeight={isSelected ? 600 : 400}
                    fill={isSelected ? "var(--foreground)" : "var(--muted)"}
                  >
                    {point.compactLabel}
                    {point.isPartialRangeEdge ? "*" : ""}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Interactive / accessible selected period detail bar */}
      {selectedPoint && (
        <div
          aria-live="polite"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface-muted/60 px-3.5 py-2.5 text-xs"
        >
          <div className="min-w-0">
            <span className="font-semibold text-foreground">
              {selectedPoint.label}
            </span>
            <span className="mx-1.5 text-muted">•</span>
            <span className="text-muted-strong">
              {selectedPoint.rangeDescription}
            </span>
            {selectedPoint.boundaryNote && (
              <span className="ml-2 font-medium text-amber-700 dark:text-amber-300">
                ({selectedPoint.boundaryNote})
              </span>
            )}
          </div>

          <StatusBadge
            variant={selectedPoint.hasRecordedAbsences ? "ongoing" : "neutral"}
            label={selectedPoint.countLabel}
            size="sm"
          />
        </div>
      )}
    </div>
  );
}

export default function AbsenceTrendsSection({
  trendsView,
  scopeLabel,
  dateRangeLabel,
}: AbsenceTrendsSectionProps) {
  const [granularity, setGranularity] = useState<TrendGranularity>("weekly");
  const [showDataTable, setShowDataTable] = useState(false);

  const activeSeries =
    granularity === "weekly" ? trendsView.weekly : trendsView.monthly;
  const activeTitle =
    granularity === "weekly" ? "Weekly Absence Trend" : "Monthly Absence Trend";

  const weekdayMax = useMemo(
    () =>
      trendsView.weekday.buckets.reduce(
        (max, b) => Math.max(max, b.absenceCount),
        0
      ),
    [trendsView.weekday.buckets]
  );

  const reasonMax = useMemo(
    () =>
      trendsView.reason.items.reduce(
        (max, item) => Math.max(max, item.absenceCount),
        0
      ),
    [trendsView.reason.items]
  );

  const partialBoundaryWarnings = trendsView.warnings.filter(
    (w) =>
      w.code === "PARTIAL_BOUNDARY_WEEK" || w.code === "UNKNOWN_REASON_REFERENCE"
  );

  return (
    <section aria-labelledby="absence-trends-heading" className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2
            id="absence-trends-heading"
            className="text-lg font-semibold tracking-tight text-foreground sm:text-xl"
          >
            Absence Trends
          </h2>
          <p className="mt-0.5 text-sm text-muted">
            Chronological and categorical views of absences logged for{" "}
            {scopeLabel} ({dateRangeLabel}).
          </p>
        </div>

        <StatusBadge
          variant="neutral"
          label={`${trendsView.weekly.totalMatchedAbsences} Absences Logged`}
        />
      </div>

      {partialBoundaryWarnings.length > 0 && (
        <AlertBanner variant="info" title="Trend boundary & reference notes">
          <ul className="mt-1 list-disc space-y-0.5 pl-4 text-xs">
            {partialBoundaryWarnings.slice(0, 4).map((warning, idx) => (
              <li key={`${warning.code}-${warning.entityId ?? idx}`}>
                {warning.message}
              </li>
            ))}
          </ul>
        </AlertBanner>
      )}

      {/* WEEKLY & MONTHLY ABSENCE TREND */}
      <Card padding="md">
        <CardHeader className="gap-4">
          <div>
            <CardTitle>{activeTitle}</CardTitle>
            <CardDescription className="mt-1">
              {granularity === "weekly"
                ? "Grouped by ISO-8601 Monday–Sunday weeks."
                : "Grouped by Gregorian calendar months."}{" "}
              {activeSeries.isBoundedZeroFillActive
                ? 'Empty periods in your bounded range show "0 absences logged" and do not imply full attendance.'
                : "Showing periods with logged absences for this scope."}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              role="tablist"
              aria-label="Trend granularity"
              className="inline-flex rounded-xl border border-border bg-surface-muted/70 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={granularity === "weekly"}
                onClick={() => setGranularity("weekly")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  granularity === "weekly"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-strong hover:text-foreground"
                }`}
              >
                Weekly Absence Trend
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={granularity === "monthly"}
                onClick={() => setGranularity("monthly")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  granularity === "monthly"
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted-strong hover:text-foreground"
                }`}
              >
                Monthly Absence Trend
              </button>
            </div>

            {activeSeries.points.length > 0 && (
              <button
                type="button"
                aria-pressed={showDataTable}
                onClick={() => setShowDataTable((prev) => !prev)}
                className="inline-flex min-h-8 items-center rounded-xl border border-border-strong bg-surface px-3 py-1 text-xs font-medium text-foreground transition hover:bg-surface-muted"
              >
                {showDataTable ? "Show chart" : "Show table"}
              </button>
            )}
          </div>
        </CardHeader>

        <CardContent className="mt-4 space-y-3">
          {activeSeries.zeroFillSkippedForLargeSpan && (
            <AlertBanner variant="info">
              Zero-filled empty periods are omitted for spans exceeding 3 years
              so the chart remains legible; periods with logged absences are
              still shown.
            </AlertBanner>
          )}

          {showDataTable && activeSeries.points.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-border font-medium uppercase tracking-wider text-muted">
                    <th className="py-2.5 pr-3">Period</th>
                    <th className="px-3 py-2.5">Date Span</th>
                    <th className="px-3 py-2.5 text-right">Absences Logged</th>
                    <th className="py-2.5 pl-3">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {activeSeries.points.map((point) => (
                    <tr key={point.key}>
                      <td className="py-2.5 pr-3 font-medium text-foreground">
                        {point.label}
                      </td>
                      <td className="px-3 py-2.5 text-muted-strong">
                        {point.rangeDescription}
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-foreground">
                        {point.countLabel}
                      </td>
                      <td className="py-2.5 pl-3 text-muted">
                        {point.boundaryNote ?? "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <TrendColumnChart
              key={`${granularity}-${scopeLabel}-${dateRangeLabel}`}
              title={activeTitle}
              series={activeSeries}
              granularity={granularity}
            />
          )}
        </CardContent>
      </Card>

      {/* WEEKDAY DISTRIBUTION & REASON BREAKDOWN */}
      <div className="grid gap-6 lg:grid-cols-2">
        {/* WEEKDAY DISTRIBUTION */}
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Weekday Distribution</CardTitle>
              <CardDescription className="mt-1">
                Absences logged Monday through Sunday in ISO weekday order. Does
                not infer class schedules or attendance.
              </CardDescription>
            </div>
            <BarChartIcon className="hidden h-5 w-5 text-muted sm:block" />
          </CardHeader>

          <CardContent className="mt-4">
            {!trendsView.weekday.appliedRange.isValid ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-6 text-center text-xs text-muted">
                Fix the invalid date range above to inspect weekday distribution.
              </div>
            ) : (
              <div className="space-y-3">
                {trendsView.weekday.buckets.map((bucket) => {
                  const barPercent =
                    weekdayMax > 0
                      ? Math.max(
                          bucket.absenceCount > 0 ? 4 : 0,
                          (bucket.absenceCount / weekdayMax) * 100
                        )
                      : 0;

                  return (
                    <div
                      key={bucket.dayOfWeek}
                      aria-label={`${bucket.label}: ${bucket.absenceCount} absences logged (${bucket.sharePercentage.toFixed(1)}%)`}
                      className="space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-foreground">
                          {bucket.label}
                        </span>
                        <span className="text-muted-strong">
                          <span className="font-semibold text-foreground">
                            {bucket.absenceCount}
                          </span>{" "}
                          {bucket.absenceCount === 1
                            ? "absence logged"
                            : "absences logged"}{" "}
                          <span className="text-muted">
                            ({bucket.sharePercentage.toFixed(1)}%)
                          </span>
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className="h-full rounded-full bg-accent transition-[width]"
                          style={{ width: `${barPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}

                {trendsView.weekday.totalMatchedAbsences === 0 && (
                  <p className="pt-2 text-xs text-muted">
                    No absences logged in this scope; all weekdays show 0 logged
                    entries.
                  </p>
                )}
              </div>
            )}
          </CardContent>
        </Card>

        {/* ABSENCE REASON BREAKDOWN */}
        <Card padding="md">
          <CardHeader>
            <div>
              <CardTitle>Absence Reason Breakdown</CardTitle>
              <CardDescription className="mt-1">
                Logged absences grouped by your saved reasons, Unspecified, or
                Unknown reason references.
              </CardDescription>
            </div>
            <StatusBadge
              variant="neutral"
              label={`${trendsView.reason.items.length} categor${trendsView.reason.items.length === 1 ? "y" : "ies"}`}
              size="sm"
            />
          </CardHeader>

          <CardContent className="mt-4">
            {!trendsView.reason.appliedRange.isValid ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-6 text-center text-xs text-muted">
                Fix the invalid date range above to inspect absence reasons.
              </div>
            ) : trendsView.reason.items.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border-strong bg-surface-muted/40 px-4 py-8 text-center text-xs text-muted">
                No logged absences match this scope to break down by reason.
              </div>
            ) : (
              <div className="space-y-3.5">
                {trendsView.reason.items.map((item) => {
                  const barPercent =
                    reasonMax > 0
                      ? Math.max(4, (item.absenceCount / reasonMax) * 100)
                      : 0;

                  const barColorClass = item.isUnknownReference
                    ? "bg-amber-500"
                    : item.isUnspecified
                      ? "bg-slate-400 dark:bg-slate-500"
                      : "bg-accent";

                  return (
                    <div
                      key={`${item.reasonId ?? "special"}-${item.reasonName}`}
                      aria-label={`${item.reasonName}: ${item.absenceCount} absences logged (${item.sharePercentage.toFixed(1)}%)`}
                      className="space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2">
                          <span className="font-medium text-foreground">
                            {item.reasonName}
                          </span>
                          {item.isUnspecified && (
                            <StatusBadge
                              variant="neutral"
                              label="No reason saved"
                              size="sm"
                              showDot={false}
                            />
                          )}
                          {item.isUnknownReference && (
                            <StatusBadge
                              variant="warning"
                              label="Unknown ID"
                              size="sm"
                            />
                          )}
                        </div>

                        <span className="text-muted-strong">
                          <span className="font-semibold text-foreground">
                            {item.absenceCount}
                          </span>{" "}
                          {item.absenceCount === 1 ? "logged" : "logged"}{" "}
                          <span className="text-muted">
                            ({item.sharePercentage.toFixed(1)}%)
                          </span>
                        </span>
                      </div>

                      <div className="h-2 w-full overflow-hidden rounded-full bg-surface-muted">
                        <div
                          className={`h-full rounded-full transition-[width] ${barColorClass}`}
                          style={{ width: `${barPercent}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </section>
  );
}
