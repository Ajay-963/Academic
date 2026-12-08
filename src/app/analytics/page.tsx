"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card } from "@/app/components/ui/Card";
import {
  ArrowRightIcon,
  BarChartIcon,
  CalendarIcon,
} from "@/app/components/ui/Icons";
import PageContainer from "@/app/components/ui/PageContainer";
import PageHeader from "@/app/components/ui/PageHeader";
import { AnalyticsSkeleton } from "@/app/components/ui/Skeletons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import {
  findSelectedSemester,
  getTodayLocalIsoDate,
  reconcileDatePresetOnSemesterChange,
  reconcileFiltersOnRefresh,
  resolveDateRangeForPreset,
  resolveDefaultSemesterSelection,
  type AnalyticsFilterState,
  type CustomDateRangeInput,
  type DateRangePreset,
  type SemesterScopeSelection,
} from "@/lib/analytics/filters";
import { buildScopedAnalyticsView } from "@/lib/analytics/overview-insights";
import { buildScopedPacePredictions } from "@/lib/analytics/pace-view";
import { fetchAnalyticsDataset } from "@/lib/analytics/queries";
import { buildScopedAbsenceTrendsView } from "@/lib/analytics/trend-charts";
import type { AnalyticsDataset } from "@/lib/analytics/types";
import { createClient } from "@/lib/supabase/client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import AbsenceTrendsSection from "./components/AbsenceTrendsSection";
import AcademicOverview from "./components/AcademicOverview";
import AcademicReportExport from "./components/AcademicReportExport";
import AllowancePacePredictor from "./components/AllowancePacePredictor";
import AnalyticsFilters from "./components/AnalyticsFilters";
import CourseInsightsSection from "./components/CourseInsightsSection";
import WhatIfCalculator from "./components/WhatIfCalculator";

type DatasetLoadOutcome =
  | { ok: true; data: AnalyticsDataset; requestId: number }
  | { ok: false; error: string; requestId: number };

export default function AnalyticsPage() {
  const supabase = useMemo(() => createClient(), []);
  const requestIdRef = useRef(0);
  const hasInitializedFiltersRef = useRef(false);

  const [referenceDate, setReferenceDate] = useState<string>(() =>
    getTodayLocalIsoDate()
  );

  const [dataset, setDataset] = useState<AnalyticsDataset | null>(null);
  const [filterState, setFilterState] = useState<AnalyticsFilterState>({
    semesterScope: "all",
    preset: "all",
    customRange: { startDate: "", endDate: "" },
  });

  const [initialLoading, setInitialLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const executeDatasetLoad =
    useCallback(async (): Promise<DatasetLoadOutcome> => {
      requestIdRef.current += 1;
      const requestId = requestIdRef.current;

      try {
        const {
          data: { user },
          error: userError,
        } = await supabase.auth.getUser();

        if (userError) {
          return {
            ok: false,
            error: userError.message || "Unable to verify session.",
            requestId,
          };
        }

        if (!user) {
          return {
            ok: false,
            error: "You are not logged in.",
            requestId,
          };
        }

        const result = await fetchAnalyticsDataset(supabase, user.id);

        if (!result.ok) {
          return {
            ok: false,
            error: result.error.message || "Failed to load analytics data.",
            requestId,
          };
        }

        return {
          ok: true,
          data: result.data,
          requestId,
        };
      } catch {
        return {
          ok: false,
          error: "Unexpected error while loading Analytics workspace.",
          requestId,
        };
      }
    }, [supabase]);

  const commitDatasetOutcome = useCallback((outcome: DatasetLoadOutcome) => {
    // Discard stale asynchronous responses if a newer request was issued.
    if (outcome.requestId !== requestIdRef.current) {
      return;
    }

    if (!outcome.ok) {
      setLoadError(outcome.error);
      return;
    }

    setLoadError(null);
    setDataset(outcome.data);

    if (!hasInitializedFiltersRef.current) {
      hasInitializedFiltersRef.current = true;
      setFilterState({
        semesterScope: resolveDefaultSemesterSelection(outcome.data.semesters),
        preset: "all",
        customRange: { startDate: "", endDate: "" },
      });
    } else {
      setFilterState((previous) =>
        reconcileFiltersOnRefresh(previous, outcome.data.semesters)
      );
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void executeDatasetLoad().then((outcome) => {
      if (cancelled) {
        return;
      }
      commitDatasetOutcome(outcome);
      if (outcome.requestId === requestIdRef.current) {
        setInitialLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [commitDatasetOutcome, executeDatasetLoad]);

  async function handleRefresh() {
    setRefreshing(true);
    setReferenceDate(getTodayLocalIsoDate());

    const outcome = await executeDatasetLoad();
    commitDatasetOutcome(outcome);

    if (outcome.requestId === requestIdRef.current) {
      setRefreshing(false);
      setInitialLoading(false);
    }
  }

  const semesters = useMemo(() => dataset?.semesters ?? [], [dataset]);

  const selectedSemester = useMemo(
    () => findSelectedSemester(semesters, filterState.semesterScope),
    [filterState.semesterScope, semesters]
  );

  const resolvedRange = useMemo(
    () =>
      resolveDateRangeForPreset({
        preset: filterState.preset,
        referenceDate,
        selectedSemester,
        customRange: filterState.customRange,
      }),
    [
      filterState.customRange,
      filterState.preset,
      referenceDate,
      selectedSemester,
    ]
  );

  const scopedView = useMemo(() => {
    if (!dataset) {
      return null;
    }
    return buildScopedAnalyticsView(
      dataset,
      filterState.semesterScope,
      resolvedRange
    );
  }, [dataset, filterState.semesterScope, resolvedRange]);

  const trendsView = useMemo(() => {
    if (!dataset) {
      return null;
    }
    return buildScopedAbsenceTrendsView(
      dataset,
      filterState.semesterScope,
      resolvedRange
    );
  }, [dataset, filterState.semesterScope, resolvedRange]);

  const paceView = useMemo(() => {
    if (!dataset) {
      return null;
    }
    return buildScopedPacePredictions(
      dataset,
      filterState.semesterScope,
      referenceDate
    );
  }, [dataset, filterState.semesterScope, referenceDate]);

  function handleSemesterChange(nextScope: SemesterScopeSelection) {
    const nextSemester = findSelectedSemester(semesters, nextScope);
    setFilterState((prev) => ({
      ...prev,
      semesterScope: nextScope,
      preset: reconcileDatePresetOnSemesterChange(prev.preset, nextSemester),
    }));
  }

  function handlePresetChange(nextPreset: DateRangePreset) {
    setFilterState((prev) => ({
      ...prev,
      preset: nextPreset,
    }));
  }

  function handleCustomRangeChange(nextRange: CustomDateRangeInput) {
    setFilterState((prev) => ({
      ...prev,
      customRange: nextRange,
    }));
  }

  function handleResetFilters() {
    setFilterState({
      semesterScope: resolveDefaultSemesterSelection(semesters),
      preset: "all",
      customRange: { startDate: "", endDate: "" },
    });
  }

  if (initialLoading) {
    return <AnalyticsSkeleton />;
  }

  const scopeBadgeLabel =
    semesters.length === 0
      ? "No Semesters"
      : selectedSemester
        ? selectedSemester.name
        : "All Semesters";

  const activeDateRangeLabel = !resolvedRange.appliedRange.isValid
    ? "Invalid range"
    : !resolvedRange.appliedRange.startDate &&
        !resolvedRange.appliedRange.endDate
      ? "All Dates"
      : resolvedRange.appliedRange.startDate &&
          resolvedRange.appliedRange.endDate
        ? `${resolvedRange.appliedRange.startDate} to ${resolvedRange.appliedRange.endDate}`
        : resolvedRange.appliedRange.startDate
          ? `From ${resolvedRange.appliedRange.startDate}`
          : `Through ${resolvedRange.appliedRange.endDate}`;

  const dataIntegrityWarnings = (scopedView?.warnings ?? []).filter(
    (warning) =>
      warning.code !== "MISSING_SEMESTER_DATES" &&
      warning.code !== "INVALID_DATE_RANGE"
  );

  return (
    <PageContainer>
      <PageHeader
        eyebrow="Insights"
        title="Analytics"
        description="Analyze logged absences, course allowance utilization, and trends across your academic semesters."
        badge={
          <StatusBadge
            variant={selectedSemester?.is_active ? "active" : "neutral"}
            label={scopeBadgeLabel}
          />
        }
        actions={
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={refreshing}
            className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
          >
            <BarChartIcon className="h-4 w-4 text-accent" />
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        }
      />

      {loadError && !dataset ? (
        <AlertBanner variant="error" title="Unable to load analytics">
          <div className="space-y-3">
            <p>{loadError}</p>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              className="inline-flex min-h-9 items-center justify-center rounded-xl border border-border-strong bg-surface px-3.5 py-1.5 text-xs font-semibold text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-60"
            >
              {refreshing ? "Retrying..." : "Try again"}
            </button>
          </div>
        </AlertBanner>
      ) : semesters.length === 0 || !scopedView ? (
        <Card padding="lg" className="text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface-muted text-muted-strong">
            <CalendarIcon className="h-6 w-6" />
          </div>

          <h2 className="mt-4 text-lg font-semibold text-foreground">
            No semesters available
          </h2>

          <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted">
            Create your first semester and add courses to begin analyzing
            recorded absences and course allowance limits.
          </p>

          <div className="mt-6">
            <Link
              href="/semester"
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
            >
              <span>Create a semester</span>
              <ArrowRightIcon className="h-4 w-4" />
            </Link>
          </div>
        </Card>
      ) : (
        <div className="space-y-8">
          {loadError && (
            <AlertBanner variant="error" title="Refresh failed">
              {loadError} (Showing previously loaded data.)
            </AlertBanner>
          )}

          <AnalyticsFilters
            semesters={scopedView.sortedSemesters}
            semesterScope={filterState.semesterScope}
            selectedSemester={selectedSemester}
            preset={filterState.preset}
            customRange={filterState.customRange}
            resolvedRange={resolvedRange}
            onSemesterChange={handleSemesterChange}
            onPresetChange={handlePresetChange}
            onCustomRangeChange={handleCustomRangeChange}
            onResetFilters={handleResetFilters}
            disabled={refreshing}
          />

          {dataIntegrityWarnings.length > 0 && (
            <AlertBanner
              variant="warning"
              title={`Data integrity notices (${dataIntegrityWarnings.length})`}
            >
              <ul className="mt-1 list-disc space-y-1 pl-4 text-xs">
                {dataIntegrityWarnings.slice(0, 5).map((warning, idx) => (
                  <li key={`${warning.code}-${warning.entityId ?? idx}`}>
                    {warning.message}
                  </li>
                ))}
                {dataIntegrityWarnings.length > 5 && (
                  <li>
                    And {dataIntegrityWarnings.length - 5} additional warning(s)
                    included in analytics diagnostics.
                  </li>
                )}
              </ul>
            </AlertBanner>
          )}

          <AcademicOverview
            overview={scopedView.overview}
            semesterSummaries={scopedView.semesterSummaries}
            semesterScope={filterState.semesterScope}
            scopeLabel={scopeBadgeLabel}
            dateRangeAbsenceCount={scopedView.dateRangeAbsenceCount}
            dateRangeLabel={activeDateRangeLabel}
            onSelectSemester={(semesterId) => handleSemesterChange(semesterId)}
          />

          {trendsView && (
            <AbsenceTrendsSection
              trendsView={trendsView}
              scopeLabel={scopeBadgeLabel}
              dateRangeLabel={activeDateRangeLabel}
            />
          )}

          <CourseInsightsSection
            courseRows={scopedView.courseRows}
            scopeLabel={scopeBadgeLabel}
          />

          {paceView && (
            <AllowancePacePredictor
              paceView={paceView}
              scopeLabel={scopeBadgeLabel}
            />
          )}

          <WhatIfCalculator />

          <AcademicReportExport
            dataset={dataset}
            semesterScope={filterState.semesterScope}
            scopeLabel={scopeBadgeLabel}
            resolvedRange={resolvedRange}
            dateRangeLabel={activeDateRangeLabel}
            referenceDate={referenceDate}
            disabled={refreshing || initialLoading}
          />
        </div>
      )}
    </PageContainer>
  );
}
