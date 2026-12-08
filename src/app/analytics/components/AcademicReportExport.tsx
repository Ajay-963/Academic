"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/app/components/ui/Card";
import { DownloadIcon } from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import type {
  ResolvedDateRangeFilter,
  SemesterScopeSelection,
} from "@/lib/analytics/filters";
import type { AnalyticsDataset } from "@/lib/analytics/types";
import {
  buildAbsenceLogCsv,
  buildAnalyticsPdfReport,
  buildCourseSummaryCsv,
  createAnalyticsReportSnapshot,
} from "@/lib/reports/analytics-report";
import { useMemo, useState } from "react";

type AcademicReportExportProps = {
  dataset: AnalyticsDataset | null;
  semesterScope: SemesterScopeSelection;
  scopeLabel: string;
  resolvedRange: ResolvedDateRangeFilter;
  dateRangeLabel: string;
  referenceDate: string;
  disabled?: boolean;
};

type ExportActionKind = "pdf" | "courses_csv" | "absences_csv";

function triggerCsvBrowserDownload(content: string, filename: string): void {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = filename;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export default function AcademicReportExport({
  dataset,
  semesterScope,
  scopeLabel,
  resolvedRange,
  dateRangeLabel,
  referenceDate,
  disabled = false,
}: AcademicReportExportProps) {
  const [activeExport, setActiveExport] = useState<ExportActionKind | null>(
    null
  );
  const [feedback, setFeedback] = useState<{
    variant: "success" | "error";
    message: string;
  } | null>(null);

  const reportSnapshot = useMemo(() => {
    if (!dataset) {
      return null;
    }

    return createAnalyticsReportSnapshot({
      dataset,
      generatedAt: referenceDate,
      semesterId: semesterScope === "all" ? null : semesterScope,
      range: resolvedRange.range,
      referenceDate,
    });
  }, [dataset, referenceDate, resolvedRange.range, semesterScope]);

  const exportsBlocked =
    disabled ||
    !dataset ||
    !reportSnapshot ||
    !resolvedRange.validation.isValid ||
    activeExport !== null;

  function handlePdfDownload() {
    if (exportsBlocked || !reportSnapshot) {
      return;
    }

    setFeedback(null);
    setActiveExport("pdf");

    try {
      const pdfResult = buildAnalyticsPdfReport(reportSnapshot);
      pdfResult.document.save(pdfResult.filename);
      setFeedback({
        variant: "success",
        message: `Downloaded ${pdfResult.filename} (${pdfResult.pageCount} page${pdfResult.pageCount === 1 ? "" : "s"}).`,
      });
    } catch (caughtError) {
      const errorMessage =
        caughtError instanceof Error && caughtError.message
          ? caughtError.message
          : "Unable to generate or download the PDF report.";
      setFeedback({
        variant: "error",
        message: errorMessage,
      });
    } finally {
      setActiveExport(null);
    }
  }

  function handleCourseCsvDownload() {
    if (exportsBlocked || !reportSnapshot) {
      return;
    }

    setFeedback(null);
    setActiveExport("courses_csv");

    try {
      const csvResult = buildCourseSummaryCsv(reportSnapshot);
      triggerCsvBrowserDownload(csvResult.content, csvResult.filename);
      setFeedback({
        variant: "success",
        message: `Downloaded ${csvResult.filename} (${csvResult.rowCount} course row${csvResult.rowCount === 1 ? "" : "s"}).`,
      });
    } catch (caughtError) {
      const errorMessage =
        caughtError instanceof Error && caughtError.message
          ? caughtError.message
          : "Unable to generate or download the Course Summary CSV.";
      setFeedback({
        variant: "error",
        message: errorMessage,
      });
    } finally {
      setActiveExport(null);
    }
  }

  function handleAbsenceCsvDownload() {
    if (exportsBlocked || !reportSnapshot) {
      return;
    }

    setFeedback(null);
    setActiveExport("absences_csv");

    try {
      const csvResult = buildAbsenceLogCsv(reportSnapshot);
      triggerCsvBrowserDownload(csvResult.content, csvResult.filename);
      setFeedback({
        variant: "success",
        message: `Downloaded ${csvResult.filename} (${csvResult.rowCount} absence record${csvResult.rowCount === 1 ? "" : "s"}).`,
      });
    } catch (caughtError) {
      const errorMessage =
        caughtError instanceof Error && caughtError.message
          ? caughtError.message
          : "Unable to generate or download the Filtered Absence Log CSV.";
      setFeedback({
        variant: "error",
        message: errorMessage,
      });
    } finally {
      setActiveExport(null);
    }
  }

  return (
    <section aria-labelledby="academic-reports-heading">
      <Card padding="md">
        <CardHeader className="gap-3">
          <div>
            <CardTitle id="academic-reports-heading">
              Academic Reports
            </CardTitle>
            <CardDescription className="mt-1">
              Export formatted PDF analytics summaries and spreadsheet-safe UTF-8
              CSV files built from the current Analytics snapshot and filters.
            </CardDescription>
          </div>

          <StatusBadge variant="neutral" label={scopeLabel} size="sm" />
        </CardHeader>

        <CardContent className="mt-4 space-y-4">
          {!resolvedRange.validation.isValid && (
            <AlertBanner variant="warning" title="Exports paused">
              Fix the invalid date range filter above before generating PDF or
              CSV exports.
            </AlertBanner>
          )}

          {disabled && resolvedRange.validation.isValid && (
            <AlertBanner variant="info" title="Exports temporarily unavailable">
              Wait for the analytics dataset to finish refreshing before
              downloading reports.
            </AlertBanner>
          )}

          {reportSnapshot && (
            <div className="grid gap-3 rounded-xl border border-border bg-surface-muted/40 p-4 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-muted">Semester scope</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {reportSnapshot.scope.semesterLabel}
                </p>
              </div>
              <div>
                <p className="text-muted">Absence log date range</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {dateRangeLabel}
                </p>
              </div>
              <div>
                <p className="text-muted">Courses in export</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {reportSnapshot.courseEntries.length}
                </p>
              </div>
              <div>
                <p className="text-muted">Filtered absences &amp; warnings</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {reportSnapshot.absenceEntries.length} logged •{" "}
                  {reportSnapshot.warnings.length} warning
                  {reportSnapshot.warnings.length === 1 ? "" : "s"}
                </p>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <button
              type="button"
              onClick={handlePdfDownload}
              disabled={exportsBlocked}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <DownloadIcon className="h-4 w-4" />
              <span>
                {activeExport === "pdf"
                  ? "Generating PDF..."
                  : "Download PDF Report"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleCourseCsvDownload}
              disabled={exportsBlocked}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              <DownloadIcon className="h-4 w-4 text-accent" />
              <span>
                {activeExport === "courses_csv"
                  ? "Generating CSV..."
                  : "Download Course Summary CSV"}
              </span>
            </button>

            <button
              type="button"
              onClick={handleAbsenceCsvDownload}
              disabled={exportsBlocked}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border-strong bg-surface px-4 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              <DownloadIcon className="h-4 w-4 text-accent" />
              <span>
                {activeExport === "absences_csv"
                  ? "Generating CSV..."
                  : "Download Filtered Absence Log CSV"}
              </span>
            </button>
          </div>

          {feedback && (
            <AlertBanner
              variant={feedback.variant}
              onDismiss={() => setFeedback(null)}
            >
              {feedback.message}
            </AlertBanner>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
