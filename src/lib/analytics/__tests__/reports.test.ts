import { describe, expect, it } from "vitest";
import {
  ABSENCE_LOG_CSV_HEADERS,
  buildAbsenceLogCsv,
  buildAnalyticsPdfReport,
  buildCourseSummaryCsv,
  COURSE_SUMMARY_CSV_HEADERS,
  createAnalyticsReportSnapshot,
  sanitizeCsvCellValue,
  type ReportAbsenceInput,
} from "@/lib/reports/analytics-report";
import {
  createAnalyticsPdfDocument,
  drawPdfSectionHeading,
  formatReportDate,
  formatReportDateRange,
  formatReportPercentage,
  REPORT_PDF_LAYOUT,
} from "@/lib/reports/pdf-helpers";
import type {
  AnalyticsCourseInput,
  AnalyticsReasonInput,
  AnalyticsSemesterInput,
} from "../types";

function parseCsvRows(csvContent: string): string[][] {
  const withoutBom = csvContent.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = "";
  let inQuotes = false;

  for (let i = 0; i < withoutBom.length; i += 1) {
    const ch = withoutBom[i]!;
    const next = withoutBom[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        currentCell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentCell);
      currentCell = "";
    } else if (ch === "\r" && next === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
      i += 1;
    } else if (ch === "\n") {
      currentRow.push(currentCell);
      rows.push(currentRow);
      currentRow = [];
      currentCell = "";
    } else {
      currentCell += ch;
    }
  }

  currentRow.push(currentCell);
  rows.push(currentRow);
  return rows;
}

function makeSampleDataset() {
  const semesters: AnalyticsSemesterInput[] = [
    {
      id: "sem-1",
      name: "Fall 2026",
      start_date: "2026-08-01",
      end_date: "2026-12-15",
      is_active: true,
    },
    {
      id: "sem-2",
      name: "Spring 2026",
      start_date: null,
      end_date: null,
      is_active: false,
    },
  ];

  const courses: AnalyticsCourseInput[] = [
    {
      id: "c-1",
      semester_id: "sem-1",
      name: "Algorithms & Data Structures",
      code: "CS201",
      max_absences: 5,
    },
    {
      id: "c-2",
      semester_id: "sem-1",
      name: "Ethics Seminar",
      code: "",
      max_absences: 0,
    },
    {
      id: "c-3",
      semester_id: "sem-2",
      name: "Linear Algebra",
      code: "MATH102",
      max_absences: 4,
    },
  ];

  const reasons: AnalyticsReasonInput[] = [
    { id: "r-1", name: "Medical" },
    { id: "r-2", name: "Family, Travel & Events" },
  ];

  const absences: ReportAbsenceInput[] = [
    {
      id: "a-1",
      course_id: "c-1",
      reason_id: "r-1",
      date: "2026-09-10",
      note: 'Doctor visit, "follow-up"\nLine 2 note',
    },
    {
      id: "a-2",
      course_id: "c-1",
      reason_id: null,
      date: "2026-10-02",
      note: null,
    },
    {
      id: "a-3",
      course_id: "c-3",
      reason_id: "r-2",
      date: "2026-03-14",
      note: "Conference trip",
    },
  ];

  return { semesters, courses, reasons, absences };
}

describe("analytics-report (CSV & PDF)", () => {
  describe("CSV formula-injection & escaping", () => {
    it("neutralizes dangerous leading characters including whitespace/control prefixes", () => {
      expect(sanitizeCsvCellValue("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
      expect(sanitizeCsvCellValue("+1+1")).toBe("'+1+1");
      expect(sanitizeCsvCellValue("-cmd|'/C calc'!A0")).toBe(
        "'-cmd|'/C calc'!A0"
      );
      expect(sanitizeCsvCellValue("@SUM(1,2)")).toBe(`"'@SUM(1,2)"`);
      expect(sanitizeCsvCellValue("   =1+1")).toBe("'   =1+1");
      expect(sanitizeCsvCellValue("\t=1+1")).toBe("'\t=1+1");
      expect(sanitizeCsvCellValue("\r+1")).toBe(`"'\r+1"`);
      expect(sanitizeCsvCellValue("\u0001@IMPORTXML()")).toBe(
        "'\u0001@IMPORTXML()"
      );
    });

    it("handles null, commas, quotes, and newlines without mutating source objects", () => {
      const dataset = makeSampleDataset();
      dataset.courses[0] = {
        ...dataset.courses[0]!,
        name: '=HYPERLINK("https://evil.example","Click")',
      };
      const originalCourseName = dataset.courses[0]!.name;

      const snapshot = createAnalyticsReportSnapshot({
        dataset,
        generatedAt: "2026-10-15",
      });

      const courseCsv = buildCourseSummaryCsv(snapshot);
      const parsed = parseCsvRows(courseCsv.content);

      expect(courseCsv.content.startsWith("\uFEFF")).toBe(true);
      expect(parsed[0]).toEqual([...COURSE_SUMMARY_CSV_HEADERS]);
      expect(parsed[1]?.[1]).toBe(`'=HYPERLINK("https://evil.example","Click")`);
      // Original stored object stays completely untouched
      expect(dataset.courses[0]!.name).toBe(originalCourseName);
    });
  });

  describe("Course Summary CSV & Absence Log CSV", () => {
    it("produces exact Course Summary headers, row values, and consistent null handling", () => {
      const snapshot = createAnalyticsReportSnapshot({
        dataset: makeSampleDataset(),
        generatedAt: "2026-10-15",
      });

      const csv = buildCourseSummaryCsv(snapshot);
      const rows = parseCsvRows(csv.content);

      expect(rows[0]).toEqual([
        "Semester",
        "Course Name",
        "Course Code",
        "Absences Taken",
        "Maximum Absences",
        "Remaining Allowance",
        "Allowance Utilization",
        "Allowance Status",
      ]);

      expect(csv.rowCount).toBe(3);
      expect(rows[1]).toEqual([
        "Fall 2026",
        "Algorithms & Data Structures",
        "CS201",
        "2",
        "5",
        "3",
        "40.0%",
        "Safe",
      ]);

      // Zero-allowance course with empty code: null utilization & empty code formatted consistently as ""
      expect(rows[2]).toEqual([
        "Fall 2026",
        "Ethics Seminar",
        "",
        "0",
        "0",
        "0",
        "",
        "No absences allowed",
      ]);
    });

    it("escapes commas, quotes, newlines, and null notes in Filtered Absence Log CSV", () => {
      const snapshot = createAnalyticsReportSnapshot({
        dataset: makeSampleDataset(),
        generatedAt: "2026-10-15",
      });

      const csv = buildAbsenceLogCsv(snapshot);
      const rows = parseCsvRows(csv.content);

      expect(rows[0]).toEqual([...ABSENCE_LOG_CSV_HEADERS]);
      expect(csv.rowCount).toBe(3);

      // Sorted descending by date: 2026-10-02, 2026-09-10, 2026-03-14
      expect(rows[1]).toEqual([
        "2026-10-02",
        "Fall 2026",
        "Algorithms & Data Structures",
        "CS201",
        "Unspecified",
        "",
      ]);
      expect(rows[2]).toEqual([
        "2026-09-10",
        "Fall 2026",
        "Algorithms & Data Structures",
        "CS201",
        "Medical",
        'Doctor visit, "follow-up"\nLine 2 note',
      ]);
    });

    it("applies semester filtering and date-range filtering consistently across PDF and CSV", () => {
      const dataset = makeSampleDataset();

      const semesterFiltered = createAnalyticsReportSnapshot({
        dataset,
        generatedAt: "2026-10-15",
        semesterId: "sem-1",
        range: { startDate: "2026-09-01", endDate: "2026-09-30" },
      });

      expect(semesterFiltered.scope.semesterLabel).toBe("Fall 2026");
      expect(semesterFiltered.courseEntries).toHaveLength(2);
      expect(semesterFiltered.absenceEntries).toHaveLength(1);
      expect(semesterFiltered.absenceEntries[0]?.id).toBe("a-1");

      const absentCsv = buildAbsenceLogCsv(semesterFiltered);
      const courseCsv = buildCourseSummaryCsv(semesterFiltered);
      expect(absentCsv.rowCount).toBe(1);
      expect(courseCsv.rowCount).toBe(2);
      expect(absentCsv.filename).toBe(
        "academic-analytics-absences-fall-2026-2026-10-15.csv"
      );
      expect(courseCsv.filename).toBe(
        "academic-analytics-courses-fall-2026-2026-10-15.csv"
      );

      // Lifetime Course Summary CSV remains invariant when only date range changes
      const unfilteredDateCourseCsv = buildCourseSummaryCsv(
        createAnalyticsReportSnapshot({
          dataset,
          generatedAt: "2026-10-15",
          semesterId: "sem-1",
        })
      );
      expect(courseCsv.content).toBe(unfilteredDateCourseCsv.content);
    });

    it("preserves invalid filter range warnings cleanly in snapshot without throwing", () => {
      const dataset = makeSampleDataset();
      const snapshot = createAnalyticsReportSnapshot({
        dataset,
        generatedAt: "2026-10-15",
        semesterId: "sem-1",
        range: { startDate: "2026-10-10", endDate: "2026-09-01" },
      });

      expect(snapshot.scope.appliedRange.isValid).toBe(false);
      expect(snapshot.absenceEntries).toHaveLength(0);
      expect(
        snapshot.warnings.some((w) => w.code === "INVALID_DATE_RANGE")
      ).toBe(true);
    });

    it("handles empty report datasets without errors", () => {
      const snapshot = createAnalyticsReportSnapshot({
        dataset: { semesters: [], courses: [], absences: [], reasons: [] },
        generatedAt: "2026-10-15",
      });

      const courseCsv = buildCourseSummaryCsv(snapshot);
      const absenceCsv = buildAbsenceLogCsv(snapshot);

      expect(courseCsv.rowCount).toBe(0);
      expect(absenceCsv.rowCount).toBe(0);
      expect(parseCsvRows(courseCsv.content)).toHaveLength(1);
      expect(parseCsvRows(absenceCsv.content)).toHaveLength(1);
    });
  });

  describe("PDF generation", () => {
    it("generates a valid jsPDF document for normal multi-semester data", () => {
      const snapshot = createAnalyticsReportSnapshot({
        dataset: makeSampleDataset(),
        generatedAt: "2026-10-15",
        referenceDate: "2026-10-15",
      });

      const pdfResult = buildAnalyticsPdfReport(snapshot);

      expect(typeof pdfResult.document.output).toBe("function");
      expect(pdfResult.document.getNumberOfPages()).toBe(pdfResult.pageCount);
      expect(pdfResult.pageCount).toBeGreaterThanOrEqual(1);
      expect(pdfResult.includesProjections).toBe(true);
      expect(pdfResult.filename).toBe(
        "academic-analytics-report-all-semesters-2026-10-15.pdf"
      );

      const bytes = new Uint8Array(pdfResult.document.output("arraybuffer"));
      const header = new TextDecoder().decode(bytes.slice(0, 5));
      expect(header).toBe("%PDF-");
    });

    it("generates a valid PDF document cleanly when dataset is empty", () => {
      const snapshot = createAnalyticsReportSnapshot({
        dataset: { semesters: [], courses: [], absences: [], reasons: [] },
        generatedAt: "2026-10-15",
      });

      const pdfResult = buildAnalyticsPdfReport(snapshot);

      expect(typeof pdfResult.document.output).toBe("function");
      expect(pdfResult.document.getNumberOfPages()).toBe(pdfResult.pageCount);
      expect(pdfResult.pageCount).toBeGreaterThanOrEqual(1);
      expect(pdfResult.includesProjections).toBe(false);
      const bytes = new Uint8Array(pdfResult.document.output("arraybuffer"));
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    });

    it("wraps long course names/notes and paginates multi-semester records cleanly", () => {
      const semesters: AnalyticsSemesterInput[] = [
        {
          id: "s-1",
          name: "Fall 2026 Comprehensive Engineering Term",
          start_date: "2026-08-01",
          end_date: "2026-12-15",
          is_active: true,
        },
        {
          id: "s-2",
          name: "Spring 2026 Undated Historical Term",
          start_date: null,
          end_date: null,
          is_active: false,
        },
      ];

      const courses: AnalyticsCourseInput[] = [
        {
          id: "c-long",
          semester_id: "s-1",
          name: "Advanced Topics in Distributed Computing, Consensus Protocols, and Fault-Tolerant Architecture",
          code: "CS-9900-HONORS",
          max_absences: 60,
        },
        {
          id: "c-hist",
          semester_id: "s-2",
          name: "Historical Humanities Colloquium",
          code: "HUM110",
          max_absences: 3,
        },
      ];

      const absences: ReportAbsenceInput[] = Array.from(
        { length: 45 },
        (_, idx) => {
          const day = String((idx % 28) + 1).padStart(2, "0");
          const month = idx < 28 ? "09" : "10";
          return {
            id: `abs-${idx + 1}`,
            course_id: idx % 5 === 0 ? "c-hist" : "c-long",
            reason_id: null,
            date: `2026-${month}-${day}`,
            note: `Extended documentation note #${idx + 1}: Attended external academic symposium requiring multi-line wrapping verification in the report table.`,
          };
        }
      );

      const snapshot = createAnalyticsReportSnapshot({
        dataset: { semesters, courses, absences, reasons: [] },
        generatedAt: "2026-11-01",
      });

      const pdfResult = buildAnalyticsPdfReport(snapshot);
      expect(typeof pdfResult.document.output).toBe("function");
      expect(pdfResult.pageCount).toBeGreaterThan(1);
      const bytes = new Uint8Array(pdfResult.document.output("arraybuffer"));
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    });
  });

  describe("pdf-helpers formatting", () => {
    it("formats report dates, ranges, and percentages strictly", () => {
      expect(formatReportDate("2026-09-10")).toBe("2026-09-10");
      expect(formatReportDate(null)).toBe("Not set");
      expect(formatReportDate("2025-02-29")).toBe("Invalid date (2025-02-29)");
      expect(formatReportDateRange(null, null)).toBe("All available dates");
      expect(
        formatReportDateRange("2026-10-01", "2026-09-01", false)
      ).toContain("(Invalid range)");
      expect(formatReportPercentage(null)).toBe("N/A");
      expect(formatReportPercentage(42.36)).toBe("42.4%");
    });

    it("prevents orphan section headings near the bottom of a page without breaking unnecessarily", () => {
      const pdf = createAnalyticsPdfDocument();

      // Sufficient room on page 1 -> stays on page 1
      const yAfterTopHeading = drawPdfSectionHeading(
        pdf,
        REPORT_PDF_LAYOUT.marginTop,
        "Top Section",
        "Has plenty of space below"
      );
      expect(pdf.getNumberOfPages()).toBe(1);
      expect(yAfterTopHeading).toBe(REPORT_PDF_LAYOUT.marginTop + 14.5);

      // Near bottomLimitY (only 20mm left, < ~30.5mm needed for heading + following content) -> breaks to page 2
      const yNearBottom = REPORT_PDF_LAYOUT.bottomLimitY - 20;
      const yAfterBottomHeading = drawPdfSectionHeading(
        pdf,
        yNearBottom,
        "Next Section",
        "Must not be orphaned at page bottom"
      );
      expect(pdf.getNumberOfPages()).toBe(2);
      expect(yAfterBottomHeading).toBe(REPORT_PDF_LAYOUT.marginTop + 14.5);
    });
  });
});
