import type { jsPDF } from "jspdf";
import { filterAbsencesByDateRange } from "@/lib/analytics/absence-trends";
import {
  calculateOverallAllowanceSummary,
  calculateSemesterAllowanceSummaries,
} from "@/lib/analytics/allowance-metrics";
import { compareIsoDates } from "@/lib/analytics/date-utils";
import {
  predictCourseAllowancePace,
  type CoursePacePrediction,
} from "@/lib/analytics/pace-predictor";
import type {
  AnalyticsAbsenceInput,
  AnalyticsDataWarning,
  AnalyticsDataset,
  AppliedDateRange,
  CourseAllowanceMetric,
  DateRangeFilter,
  OverallAllowanceSummary,
  SemesterAllowanceSummary,
} from "@/lib/analytics/types";
import {
  createAnalyticsPdfDocument,
  drawPdfFooters,
  drawPdfKeyValueGrid,
  drawPdfReportHeader,
  drawPdfSectionHeading,
  drawPdfTable,
  formatReportDate,
  formatReportDateRange,
  formatReportNumber,
  formatReportPercentage,
  REPORT_PDF_LAYOUT,
} from "./pdf-helpers";

const UTF8_BOM = "\uFEFF";
const FORMULA_INJECTION_PATTERN = /^[\u0000-\u0020\s]*[=+\-@]|^[\t\r]/;

export type ReportAbsenceInput = AnalyticsAbsenceInput & {
  note?: string | null;
};

export type AnalyticsReportCourseEntry = {
  metric: CourseAllowanceMetric;
  semesterName: string;
  pacePrediction?: CoursePacePrediction | null;
};

export type AnalyticsReportAbsenceEntry = {
  id: string;
  courseId: string;
  date: string;
  semesterName: string;
  courseName: string;
  courseCode: string;
  reasonName: string;
  note: string | null;
};

export type AnalyticsReportScope = {
  semesterId: string | null;
  semesterLabel: string;
  appliedRange: AppliedDateRange;
};

export type AnalyticsReportSnapshot = {
  generatedAt: string;
  scope: AnalyticsReportScope;
  overview: OverallAllowanceSummary;
  semesterSummaries: readonly SemesterAllowanceSummary[];
  courseEntries: readonly AnalyticsReportCourseEntry[];
  absenceEntries: readonly AnalyticsReportAbsenceEntry[];
  warnings: readonly AnalyticsDataWarning[];
};

export type CreateAnalyticsReportSnapshotInput = {
  dataset: Omit<AnalyticsDataset, "absences"> & {
    absences: readonly ReportAbsenceInput[];
  };
  generatedAt: string;
  semesterId?: string | null;
  range?: DateRangeFilter;
  /** Optional explicit YYYY-MM-DD reference date to include pace estimates. */
  referenceDate?: string | null;
};

export type AnalyticsPdfReportResult = {
  document: jsPDF;
  filename: string;
  pageCount: number;
  includesProjections: boolean;
};

export type AnalyticsCsvExportResult = {
  content: string;
  filename: string;
  rowCount: number;
  headers: readonly string[];
};

export const COURSE_SUMMARY_CSV_HEADERS = [
  "Semester",
  "Course Name",
  "Course Code",
  "Absences Taken",
  "Maximum Absences",
  "Remaining Allowance",
  "Allowance Utilization",
  "Allowance Status",
] as const;

export const ABSENCE_LOG_CSV_HEADERS = [
  "Date",
  "Semester",
  "Course Name",
  "Course Code",
  "Reason",
  "Note",
] as const;

function sanitizeSlug(value: string): string {
  const slug = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return slug.length > 0 ? slug : "report";
}

function deduplicateWarnings(
  warnings: readonly AnalyticsDataWarning[]
): AnalyticsDataWarning[] {
  const seen = new Set<string>();
  const result: AnalyticsDataWarning[] = [];

  for (const warning of warnings) {
    const key = `${warning.code}::${warning.entityId ?? ""}::${warning.message}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(warning);
    }
  }

  return result;
}

/**
 * Builds an explicit filename-safe report identifier using the active scope and date.
 */
export function buildAnalyticsReportFilename(
  kind: "report" | "courses" | "absences",
  semesterLabel: string,
  generatedAt: string,
  extension: "pdf" | "csv"
): string {
  const datePart = generatedAt.slice(0, 10);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(datePart)
    ? datePart
    : "export";
  const scopeSlug = sanitizeSlug(semesterLabel);

  return `academic-analytics-${kind}-${scopeSlug}-${safeDate}.${extension}`;
}

/**
 * Composes a single consistent report snapshot from Phase 1 analytics helpers
 * so PDF and CSV exports reflect identical semester and date-range filters.
 */
export function createAnalyticsReportSnapshot(
  input: CreateAnalyticsReportSnapshotInput
): AnalyticsReportSnapshot {
  const semesterId =
    typeof input.semesterId === "string" && input.semesterId.trim().length > 0
      ? input.semesterId
      : null;

  const selectedSemester =
    semesterId !== null
      ? input.dataset.semesters.find((sem) => sem.id === semesterId) ?? null
      : null;

  const scopedSemesters =
    semesterId !== null
      ? selectedSemester
        ? [selectedSemester]
        : []
      : input.dataset.semesters;

  const scopedSemesterIds = new Set(scopedSemesters.map((sem) => sem.id));
  const scopedCourses =
    semesterId !== null
      ? input.dataset.courses.filter(
          (course) => course.semester_id === semesterId
        )
      : input.dataset.courses;

  const courseById = new Map(
    scopedCourses.map((course) => [course.id, course] as const)
  );
  const semesterById = new Map(
    input.dataset.semesters.map((sem) => [sem.id, sem] as const)
  );
  const reasonNameById = new Map(
    input.dataset.reasons.map((reason) => [reason.id, reason.name] as const)
  );

  // For single-semester scope, scope absences strictly to that semester's courses
  // so absences from other semesters are not misclassified as orphan records.
  const scopedAbsencesForOverview: ReportAbsenceInput[] =
    semesterId !== null
      ? input.dataset.absences.filter((absence) =>
          courseById.has(absence.course_id)
        )
      : [...input.dataset.absences];

  const overview = calculateOverallAllowanceSummary(
    scopedCourses,
    scopedAbsencesForOverview,
    selectedSemester
  );

  const semesterSummaries = calculateSemesterAllowanceSummaries(
    scopedSemesters,
    scopedCourses,
    scopedAbsencesForOverview
  );

  // Only date-filter absences belonging to courses in the active semester scope
  const absencesForDateFilter: ReportAbsenceInput[] =
    semesterId !== null
      ? scopedAbsencesForOverview
      : input.dataset.absences.filter(
          (absence) =>
            courseById.has(absence.course_id) ||
            scopedSemesterIds.size === 0
        );

  const filtered = filterAbsencesByDateRange(
    absencesForDateFilter,
    input.range
  );

  const rawById = new Map(
    absencesForDateFilter.map((absence) => [absence.id, absence] as const)
  );

  const refDate =
    typeof input.referenceDate === "string" &&
    input.referenceDate.trim().length > 0
      ? input.referenceDate
      : null;

  const courseEntries: AnalyticsReportCourseEntry[] = overview.courses.map(
    (metric) => {
      const parentSemester = semesterById.get(metric.semesterId) ?? null;
      const sourceCourse = courseById.get(metric.courseId);
      const pacePrediction =
        refDate && sourceCourse
          ? predictCourseAllowancePace(
              sourceCourse,
              scopedAbsencesForOverview,
              parentSemester,
              refDate
            )
          : null;

      return {
        metric,
        semesterName: parentSemester?.name ?? "Unknown semester",
        pacePrediction,
      };
    }
  );

  const extraReasonWarnings: AnalyticsDataWarning[] = [];

  const absenceEntries: AnalyticsReportAbsenceEntry[] = [...filtered.matched]
    .sort((a, b) => {
      const dateOrder = compareIsoDates(b.date, a.date);
      if (dateOrder !== null && dateOrder !== 0) {
        return dateOrder;
      }
      const courseA = courseById.get(a.course_id)?.code ?? "";
      const courseB = courseById.get(b.course_id)?.code ?? "";
      if (courseA !== courseB) {
        return courseA < courseB ? -1 : 1;
      }
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .map((absence) => {
      const course = courseById.get(absence.course_id);
      const semester = course ? semesterById.get(course.semester_id) : null;
      const rawRecord = rawById.get(absence.id);
      const reasonId = absence.reason_id ?? null;

      let reasonName: string;
      if (reasonId === null) {
        reasonName = "Unspecified";
      } else {
        const knownName = reasonNameById.get(reasonId);
        if (knownName !== undefined) {
          reasonName = knownName;
        } else {
          reasonName = "Unknown reason";
          extraReasonWarnings.push({
            code: "UNKNOWN_REASON_REFERENCE",
            message: `Absence "${absence.id}" references unknown reason_id "${reasonId}".`,
            entityId: absence.id,
          });
        }
      }

      return {
        id: absence.id,
        courseId: absence.course_id,
        date: absence.date,
        semesterName: semester?.name ?? "Unknown semester",
        courseName: course?.name ?? "Unknown course",
        courseCode: course?.code ?? "",
        reasonName,
        note: rawRecord?.note ?? null,
      };
    });

  const semesterWarnings = semesterSummaries.flatMap(
    (entry) => entry.summary.warnings
  );
  const paceWarnings = courseEntries.flatMap(
    (entry) => entry.pacePrediction?.warnings ?? []
  );

  const warnings = deduplicateWarnings([
    ...overview.warnings,
    ...semesterWarnings,
    ...filtered.warnings,
    ...extraReasonWarnings,
    ...paceWarnings,
  ]);

  const semesterLabel =
    semesterId === null
      ? "All Semesters"
      : selectedSemester?.name ?? "Unknown semester";

  return {
    generatedAt: input.generatedAt,
    scope: {
      semesterId,
      semesterLabel,
      appliedRange: filtered.appliedRange,
    },
    overview,
    semesterSummaries,
    courseEntries,
    absenceEntries,
    warnings,
  };
}

/**
 * Neutralizes spreadsheet formula-injection triggers (leading `=`, `+`, `-`, `@`,
 * tab, CR, or control/whitespace padding preceding them) without modifying input objects.
 */
export function sanitizeCsvCellValue(
  value: string | number | null | undefined
): string {
  if (value === null || value === undefined) {
    return "";
  }

  const rawString =
    typeof value === "number"
      ? Number.isFinite(value)
        ? String(value)
        : ""
      : value;

  const neutralized = FORMULA_INJECTION_PATTERN.test(rawString)
    ? `'${rawString}`
    : rawString;

  const needsQuoting =
    neutralized.includes(",") ||
    neutralized.includes('"') ||
    neutralized.includes("\n") ||
    neutralized.includes("\r") ||
    neutralized !== neutralized.trim();

  if (!needsQuoting) {
    return neutralized;
  }

  return `"${neutralized.replace(/"/g, '""')}"`;
}

function encodeCsvDocument(
  headers: readonly string[],
  rows: readonly (readonly (string | number | null | undefined)[])[]
): string {
  const headerLine = headers.map((h) => sanitizeCsvCellValue(h)).join(",");
  const rowLines = rows.map((row) =>
    row.map((cell) => sanitizeCsvCellValue(cell)).join(",")
  );

  return `${UTF8_BOM}${[headerLine, ...rowLines].join("\r\n")}`;
}

/**
 * Generates Export 1: Course Summary CSV from a single consistent report snapshot.
 * Null numeric/text fields are formatted consistently as empty CSV cells.
 */
export function buildCourseSummaryCsv(
  snapshot: AnalyticsReportSnapshot
): AnalyticsCsvExportResult {
  const rows = snapshot.courseEntries.map(({ metric, semesterName }) => {
    const formattedUtilization =
      metric.utilizationPercentage !== null
        ? formatReportPercentage(metric.utilizationPercentage, 1, "")
        : null;

    return [
      semesterName,
      metric.courseName,
      metric.courseCode || null,
      metric.absencesTaken,
      Number.isFinite(metric.maxAbsences) ? metric.maxAbsences : null,
      metric.remainingAllowance,
      formattedUtilization,
      metric.status.label,
    ] as const;
  });

  return {
    content: encodeCsvDocument(COURSE_SUMMARY_CSV_HEADERS, rows),
    filename: buildAnalyticsReportFilename(
      "courses",
      snapshot.scope.semesterLabel,
      snapshot.generatedAt,
      "csv"
    ),
    rowCount: rows.length,
    headers: COURSE_SUMMARY_CSV_HEADERS,
  };
}

/**
 * Generates Export 2: Filtered Absence Log CSV from a single consistent report snapshot.
 * Null values (such as missing notes or codes) are formatted consistently as empty cells.
 */
export function buildAbsenceLogCsv(
  snapshot: AnalyticsReportSnapshot
): AnalyticsCsvExportResult {
  const rows = snapshot.absenceEntries.map((entry) => [
    entry.date,
    entry.semesterName,
    entry.courseName,
    entry.courseCode || null,
    entry.reasonName,
    entry.note ?? null,
  ]);

  return {
    content: encodeCsvDocument(ABSENCE_LOG_CSV_HEADERS, rows),
    filename: buildAnalyticsReportFilename(
      "absences",
      snapshot.scope.semesterLabel,
      snapshot.generatedAt,
      "csv"
    ),
    rowCount: rows.length,
    headers: ABSENCE_LOG_CSV_HEADERS,
  };
}

/**
 * Generates a formatted multi-page PDF Analytics Report using jsPDF from one snapshot.
 */
export function buildAnalyticsPdfReport(
  snapshot: AnalyticsReportSnapshot
): AnalyticsPdfReportResult {
  const pdf = createAnalyticsPdfDocument();
  const { overview, scope, semesterSummaries, courseEntries, absenceEntries, warnings } =
    snapshot;

  const dateRangeLabel = formatReportDateRange(
    scope.appliedRange.startDate,
    scope.appliedRange.endDate,
    scope.appliedRange.isValid
  );

  const includesProjections = courseEntries.some(
    (entry) =>
      entry.pacePrediction !== undefined && entry.pacePrediction !== null
  );

  // 1. Report Header
  let cursorY = drawPdfReportHeader(pdf, {
    title: "Academic — Analytics Report",
    generatedAtLabel: snapshot.generatedAt,
    semesterLabel: scope.semesterLabel,
    dateRangeLabel,
  });

  // 2. Academic Overview
  cursorY = drawPdfSectionHeading(
    pdf,
    cursorY,
    "Academic Overview",
    "Absence-allowance metrics across scoped courses (allowance utilization is not attendance %)."
  );

  cursorY = drawPdfKeyValueGrid(
    pdf,
    cursorY,
    [
      {
        label: "Total Absences Logged",
        value: formatReportNumber(overview.totalAbsences, "0"),
      },
      {
        label: "Maximum Allowed Absences",
        value: formatReportNumber(overview.totalAllowedAbsences, "0"),
      },
      {
        label: "Remaining Allowance",
        value: formatReportNumber(overview.totalRemainingAllowance, "0"),
      },
      {
        label: "Allowance Utilization",
        value: formatReportPercentage(
          overview.overallUtilizationPercentage,
          1,
          "N/A"
        ),
      },
      {
        label: "Overall Allowance Health",
        value: overview.overallHealth.label,
      },
      {
        label: "Courses (Valid / Total)",
        value: `${overview.validCourseCount} / ${overview.courseCount}`,
      },
    ],
    3
  );

  cursorY = drawPdfTable(pdf, cursorY, {
    columns: [
      { key: "category", header: "Allowance Category", width: 132 },
      {
        key: "count",
        header: "Course Count",
        width: 50,
        align: "right",
      },
    ],
    rows: [
      { category: "Safe", count: String(overview.countsByTier.safe) },
      {
        category: "Getting Close",
        count: String(overview.countsByTier.gettingClose),
      },
      {
        category: "Limit Reached",
        count: String(overview.countsByTier.limitReached),
      },
      {
        category: "No absences allowed",
        count: String(overview.countsByTier.noAllowance),
      },
      {
        category: "Allowance exceeded",
        count: String(overview.countsByTier.exceeded),
      },
      {
        category: "Invalid data",
        count: String(overview.countsByTier.invalid),
      },
    ],
    emptyMessage: "No courses in scope.",
    fontSize: 8,
  });

  // 3. Semester Summary
  cursorY = drawPdfSectionHeading(
    pdf,
    cursorY,
    "Semester Summary",
    "Semester-level absence-allowance overview and date completeness."
  );

  const semesterRows = semesterSummaries.map((item) => {
    const dateNote = item.hasCompleteDates
      ? `${formatReportDate(item.startDate)} - ${formatReportDate(item.endDate)}`
      : "Missing dates";
    const warningNote =
      item.summary.warnings.length > 0
        ? `${item.summary.warnings.length} warning(s); ${dateNote}`
        : dateNote;

    return {
      name: item.isActive ? `${item.semesterName} (Active)` : item.semesterName,
      logged: formatReportNumber(item.summary.totalAbsences, "0"),
      max: formatReportNumber(item.summary.totalAllowedAbsences, "0"),
      remaining: formatReportNumber(item.summary.totalRemainingAllowance, "0"),
      utilization: formatReportPercentage(
        item.summary.overallUtilizationPercentage,
        1,
        "N/A"
      ),
      info: warningNote,
    };
  });

  cursorY = drawPdfTable(pdf, cursorY, {
    columns: [
      { key: "name", header: "Semester", width: 52 },
      { key: "logged", header: "Logged", width: 18, align: "right" },
      { key: "max", header: "Max Allow.", width: 20, align: "right" },
      { key: "remaining", header: "Remaining", width: 20, align: "right" },
      { key: "utilization", header: "Utilization", width: 22, align: "right" },
      { key: "info", header: "Dates / Warnings", width: 50 },
    ],
    rows: semesterRows,
    emptyMessage: "No semesters available in the selected scope.",
  });

  // 4. Course Breakdown
  cursorY = drawPdfSectionHeading(
    pdf,
    cursorY,
    "Course Breakdown",
    includesProjections
      ? "Course allowance usage and optional calendar-based pace status."
      : "Course-by-course absence allowance usage and classification."
  );

  const courseRows = courseEntries.map(({ metric, semesterName, pacePrediction }) => {
    const statusText = pacePrediction
      ? `${metric.status.label} (${pacePrediction.statusLabel})`
      : metric.status.label;

    return {
      course: metric.courseName,
      code: metric.courseCode || "—",
      semester: semesterName,
      taken: formatReportNumber(metric.absencesTaken, "0"),
      max: Number.isFinite(metric.maxAbsences)
        ? String(metric.maxAbsences)
        : "Invalid",
      remaining: formatReportNumber(metric.remainingAllowance, "N/A"),
      status: statusText,
    };
  });

  cursorY = drawPdfTable(pdf, cursorY, {
    columns: [
      { key: "course", header: "Course", width: 44 },
      { key: "code", header: "Code", width: 20 },
      { key: "semester", header: "Semester", width: 28 },
      { key: "taken", header: "Taken", width: 15, align: "right" },
      { key: "max", header: "Max", width: 15, align: "right" },
      { key: "remaining", header: "Rem.", width: 16, align: "right" },
      { key: "status", header: "Allowance Status", width: 44 },
    ],
    rows: courseRows,
    emptyMessage: "No courses found in the selected scope.",
  });

  // 5. Absence Log (Respects Semester & Date Range)
  cursorY = drawPdfSectionHeading(
    pdf,
    cursorY,
    "Absence Log",
    `Filtered recorded absences (${absenceEntries.length} entry/entries matching scope).`
  );

  const absenceRows = absenceEntries.map((entry) => ({
    date: formatReportDate(entry.date, "—"),
    course: entry.courseCode
      ? `${entry.courseCode} — ${entry.courseName}`
      : entry.courseName,
    reason: entry.reasonName,
    note:
      typeof entry.note === "string" && entry.note.trim().length > 0
        ? entry.note.trim()
        : "—",
  }));

  cursorY = drawPdfTable(pdf, cursorY, {
    columns: [
      { key: "date", header: "Date", width: 24 },
      { key: "course", header: "Course", width: 56 },
      { key: "reason", header: "Reason", width: 34 },
      { key: "note", header: "Note", width: 68 },
    ],
    rows: absenceRows,
    emptyMessage:
      "No recorded absences match the selected semester and date range.",
  });

  // 6. Data Warnings
  cursorY = drawPdfSectionHeading(
    pdf,
    cursorY,
    "Data Warnings",
    "Integrity notices, invalid records, and boundary alerts preserved from analytics checks."
  );

  const warningRows = warnings.map((warning) => ({
    code: warning.code,
    message: warning.message,
  }));

  drawPdfTable(pdf, cursorY, {
    columns: [
      { key: "code", header: "Warning Code", width: 48 },
      { key: "message", header: "Details", width: 134 },
    ],
    rows: warningRows,
    emptyMessage: "No data warnings detected for the selected scope.",
  });

  // Guard unused constant warning on REPORT_PDF_LAYOUT reference checks
  void REPORT_PDF_LAYOUT.contentWidth;

  // 7. Footers (page numbering, generation date, optional projection disclaimer)
  drawPdfFooters(
    pdf,
    snapshot.generatedAt,
    includesProjections
      ? "Allowance projections are estimates based on recorded pace, not guarantees."
      : undefined
  );

  return {
    document: pdf,
    filename: buildAnalyticsReportFilename(
      "report",
      scope.semesterLabel,
      snapshot.generatedAt,
      "pdf"
    ),
    pageCount: pdf.getNumberOfPages(),
    includesProjections,
  };
}
