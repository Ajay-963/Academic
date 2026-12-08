import { jsPDF } from "jspdf";
import { parseIsoDateParts } from "@/lib/analytics/date-utils";

export type RgbColor = readonly [number, number, number];

export const REPORT_PDF_LAYOUT = {
  pageWidth: 210,
  pageHeight: 297,
  marginX: 14,
  marginTop: 14,
  contentWidth: 182,
  footerY: 287,
  bottomLimitY: 277,
  lineHeight: 4.3,
} as const;

export const REPORT_PDF_COLORS = {
  ink: [15, 23, 42] as RgbColor,
  muted: [100, 116, 139] as RgbColor,
  accent: [79, 70, 229] as RgbColor,
  border: [226, 232, 240] as RgbColor,
  surfaceMuted: [248, 250, 252] as RgbColor,
  headerFill: [241, 245, 249] as RgbColor,
  warningFill: [254, 243, 199] as RgbColor,
  warningText: [146, 64, 14] as RgbColor,
  white: [255, 255, 255] as RgbColor,
} as const;

export type PdfTableColumn = {
  key: string;
  header: string;
  width: number;
  align?: "left" | "right";
};

export type PdfTableConfig = {
  columns: readonly PdfTableColumn[];
  rows: readonly Record<string, string>[];
  emptyMessage: string;
  fontSize?: number;
  headerFontSize?: number;
  cellPaddingX?: number;
  cellPaddingY?: number;
};

/**
 * Formats a strict ISO "YYYY-MM-DD" date for report display without mutating
 * or fabricating calendar bounds. Invalid non-empty strings are flagged explicitly.
 */
export function formatReportDate(
  dateStr: string | null | undefined,
  fallback = "Not set"
): string {
  if (typeof dateStr !== "string" || dateStr.trim().length === 0) {
    return fallback;
  }

  if (parseIsoDateParts(dateStr) === null) {
    return `Invalid date (${dateStr.trim()})`;
  }

  return dateStr;
}

/**
 * Formats an optional date range tuple into a clear scope label.
 */
export function formatReportDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  isValid = true
): string {
  if (!startDate && !endDate) {
    return "All available dates";
  }

  const startLabel = startDate
    ? formatReportDate(startDate, "Beginning")
    : "Beginning";
  const endLabel = endDate ? formatReportDate(endDate, "Latest") : "Latest";
  const baseLabel = `${startLabel} to ${endLabel}`;

  return isValid ? baseLabel : `${baseLabel} (Invalid range)`;
}

/**
 * Formats finite integers or numeric values cleanly for PDF tables/cards.
 */
export function formatReportNumber(
  value: number | null | undefined,
  fallback = "N/A"
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * Formats nullable percentages cleanly for report rendering.
 */
export function formatReportPercentage(
  value: number | null | undefined,
  decimals = 1,
  fallback = "N/A"
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return fallback;
  }

  return `${value.toFixed(decimals)}%`;
}

/**
 * Wraps text into lines fitting within `maxWidth` mm using jsPDF's font metrics.
 */
export function wrapPdfText(
  pdf: jsPDF,
  text: string,
  maxWidth: number
): string[] {
  const normalized = text.replace(/\r\n/g, "\n").trim();
  if (normalized.length === 0) {
    return [""];
  }

  const safeWidth = Math.max(maxWidth, 8);
  const paragraphs = normalized.split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    if (paragraph.length === 0) {
      lines.push("");
      continue;
    }

    const wrapped = pdf.splitTextToSize(paragraph, safeWidth) as string[];
    if (wrapped.length === 0) {
      lines.push("");
    } else {
      lines.push(...wrapped);
    }
  }

  return lines;
}

/**
 * Creates a standard A4 portrait jsPDF document for Academic analytics reports.
 */
export function createAnalyticsPdfDocument(): jsPDF {
  return new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });
}

/**
 * Ensures enough vertical space remains before drawing; otherwise inserts a new page.
 */
export function ensurePdfSpace(
  pdf: jsPDF,
  cursorY: number,
  requiredHeight: number,
  onNewPage?: () => number
): number {
  if (cursorY + requiredHeight <= REPORT_PDF_LAYOUT.bottomLimitY) {
    return cursorY;
  }

  pdf.addPage();
  return onNewPage ? onNewPage() : REPORT_PDF_LAYOUT.marginTop;
}

/**
 * Draws the top Academic Analytics Report title & scope metadata block.
 */
export function drawPdfReportHeader(
  pdf: jsPDF,
  options: {
    title: string;
    generatedAtLabel: string;
    semesterLabel: string;
    dateRangeLabel: string;
  }
): number {
  const { marginX, marginTop, contentWidth } = REPORT_PDF_LAYOUT;
  let y = marginTop;

  // Accent bar
  pdf.setFillColor(...REPORT_PDF_COLORS.accent);
  pdf.rect(marginX, y, 3, 14, "F");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(16);
  pdf.setTextColor(...REPORT_PDF_COLORS.ink);
  pdf.text(options.title, marginX + 6, y + 6);

  pdf.setFont("helvetica", "normal");
  pdf.setFontSize(9);
  pdf.setTextColor(...REPORT_PDF_COLORS.muted);
  pdf.text(
    `Generated: ${options.generatedAtLabel}`,
    marginX + 6,
    y + 12
  );

  y += 18;

  // Scope summary strip
  pdf.setFillColor(...REPORT_PDF_COLORS.surfaceMuted);
  pdf.setDrawColor(...REPORT_PDF_COLORS.border);
  pdf.rect(marginX, y, contentWidth, 14, "FD");

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(8.5);
  pdf.setTextColor(...REPORT_PDF_COLORS.ink);
  pdf.text("Semester Scope:", marginX + 3, y + 5.5);
  pdf.text("Date Range:", marginX + 3, y + 10.5);

  pdf.setFont("helvetica", "normal");
  pdf.setTextColor(...REPORT_PDF_COLORS.muted);
  const semesterLines = wrapPdfText(
    pdf,
    options.semesterLabel,
    contentWidth - 36
  );
  const rangeLines = wrapPdfText(
    pdf,
    options.dateRangeLabel,
    contentWidth - 36
  );
  pdf.text(semesterLines[0] ?? options.semesterLabel, marginX + 32, y + 5.5);
  pdf.text(rangeLines[0] ?? options.dateRangeLabel, marginX + 32, y + 10.5);

  return y + 20;
}

/**
 * Draws a section heading with an underline rule, reserving enough vertical space
 * for both the heading and the start of its following content so headings are not orphaned.
 */
export function drawPdfSectionHeading(
  pdf: jsPDF,
  cursorY: number,
  title: string,
  subtitle?: string,
  minFollowingSpace = 16
): number {
  const { marginX, contentWidth } = REPORT_PDF_LAYOUT;
  const headingHeight = subtitle ? 14.5 : 10;
  const needed = Math.max(28, headingHeight + Math.max(0, minFollowingSpace));
  let y = ensurePdfSpace(pdf, cursorY, needed);

  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(11.5);
  pdf.setTextColor(...REPORT_PDF_COLORS.ink);
  pdf.text(title, marginX, y + 4);

  if (subtitle) {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    pdf.setTextColor(...REPORT_PDF_COLORS.muted);
    pdf.text(subtitle, marginX, y + 8.5);
    y += 10.5;
  } else {
    y += 6;
  }

  pdf.setDrawColor(...REPORT_PDF_COLORS.border);
  pdf.line(marginX, y, marginX + contentWidth, y);

  return y + 4;
}

/**
 * Draws a responsive multi-column key-value metric grid.
 */
export function drawPdfKeyValueGrid(
  pdf: jsPDF,
  cursorY: number,
  items: readonly { label: string; value: string }[],
  columns = 3
): number {
  if (items.length === 0) {
    return cursorY;
  }

  const { marginX, contentWidth } = REPORT_PDF_LAYOUT;
  const gap = 3;
  const safeCols = Math.max(1, columns);
  const cardWidth = (contentWidth - gap * (safeCols - 1)) / safeCols;
  const cardHeight = 14.5;

  let y = cursorY;

  for (let i = 0; i < items.length; i += safeCols) {
    y = ensurePdfSpace(pdf, y, cardHeight + 2);
    const rowItems = items.slice(i, i + safeCols);

    rowItems.forEach((item, colIndex) => {
      const x = marginX + colIndex * (cardWidth + gap);
      pdf.setFillColor(...REPORT_PDF_COLORS.surfaceMuted);
      pdf.setDrawColor(...REPORT_PDF_COLORS.border);
      pdf.rect(x, y, cardWidth, cardHeight, "FD");

      pdf.setFont("helvetica", "normal");
      pdf.setFontSize(7.5);
      pdf.setTextColor(...REPORT_PDF_COLORS.muted);
      const labelLine = wrapPdfText(pdf, item.label, cardWidth - 5)[0] ?? "";
      pdf.text(labelLine, x + 2.5, y + 5);

      pdf.setFont("helvetica", "bold");
      pdf.setFontSize(10);
      pdf.setTextColor(...REPORT_PDF_COLORS.ink);
      const valueLine = wrapPdfText(pdf, item.value, cardWidth - 5)[0] ?? "";
      pdf.text(valueLine, x + 2.5, y + 11.2);
    });

    y += cardHeight + gap;
  }

  return y + 2;
}

function drawTableHeaderRow(
  pdf: jsPDF,
  startY: number,
  columns: readonly PdfTableColumn[],
  headerFontSize: number,
  cellPaddingX: number,
  cellPaddingY: number
): number {
  const { marginX, contentWidth } = REPORT_PDF_LAYOUT;
  pdf.setFont("helvetica", "bold");
  pdf.setFontSize(headerFontSize);

  const lineHeight = headerFontSize * 0.42;
  let maxLines = 1;
  const wrappedHeaders = columns.map((col) => {
    const lines = wrapPdfText(
      pdf,
      col.header,
      Math.max(col.width - cellPaddingX * 2, 4)
    );
    maxLines = Math.max(maxLines, lines.length);
    return lines;
  });

  const rowHeight = Math.max(7, maxLines * lineHeight + cellPaddingY * 2);

  pdf.setFillColor(...REPORT_PDF_COLORS.headerFill);
  pdf.setDrawColor(...REPORT_PDF_COLORS.border);
  pdf.rect(marginX, startY, contentWidth, rowHeight, "FD");

  pdf.setTextColor(...REPORT_PDF_COLORS.ink);
  let x = marginX;
  columns.forEach((col, index) => {
    const lines = wrappedHeaders[index] ?? [""];
    lines.forEach((line, lineIdx) => {
      const textY = startY + cellPaddingY + lineHeight * (lineIdx + 0.85);
      if (col.align === "right") {
        pdf.text(line, x + col.width - cellPaddingX, textY, { align: "right" });
      } else {
        pdf.text(line, x + cellPaddingX, textY);
      }
    });
    x += col.width;
  });

  return startY + rowHeight;
}

/**
 * Draws a multi-page table with automatic text wrapping and repeated headers.
 */
export function drawPdfTable(
  pdf: jsPDF,
  cursorY: number,
  config: PdfTableConfig
): number {
  const { marginX, contentWidth, marginTop } = REPORT_PDF_LAYOUT;
  const fontSize = config.fontSize ?? 8;
  const headerFontSize = config.headerFontSize ?? 8;
  const cellPaddingX = config.cellPaddingX ?? 2;
  const cellPaddingY = config.cellPaddingY ?? 2;
  const lineHeight = fontSize * 0.45;

  let y = ensurePdfSpace(pdf, cursorY, 16);
  y = drawTableHeaderRow(
    pdf,
    y,
    config.columns,
    headerFontSize,
    cellPaddingX,
    cellPaddingY
  );

  if (config.rows.length === 0) {
    y = ensurePdfSpace(pdf, y, 9, () =>
      drawTableHeaderRow(
        pdf,
        marginTop,
        config.columns,
        headerFontSize,
        cellPaddingX,
        cellPaddingY
      )
    );
    pdf.setFillColor(...REPORT_PDF_COLORS.white);
    pdf.setDrawColor(...REPORT_PDF_COLORS.border);
    pdf.rect(marginX, y, contentWidth, 8.5, "FD");
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(fontSize);
    pdf.setTextColor(...REPORT_PDF_COLORS.muted);
    pdf.text(config.emptyMessage, marginX + cellPaddingX, y + 5.5);
    return y + 12;
  }

  config.rows.forEach((row, rowIndex) => {
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(fontSize);

    let maxLines = 1;
    const wrappedCells = config.columns.map((col) => {
      const cellValue = row[col.key] ?? "";
      const lines = wrapPdfText(
        pdf,
        cellValue,
        Math.max(col.width - cellPaddingX * 2, 4)
      );
      maxLines = Math.max(maxLines, lines.length);
      return lines;
    });

    const rowHeight = Math.max(6.8, maxLines * lineHeight + cellPaddingY * 2);

    // If a single extraordinarily tall row exceeds a blank page's printable area,
    // break first so it starts cleanly at the top, and clip lines if needed.
    y = ensurePdfSpace(pdf, y, Math.min(rowHeight, 120), () =>
      drawTableHeaderRow(
        pdf,
        marginTop,
        config.columns,
        headerFontSize,
        cellPaddingX,
        cellPaddingY
      )
    );

    const fillColor =
      rowIndex % 2 === 1
        ? REPORT_PDF_COLORS.surfaceMuted
        : REPORT_PDF_COLORS.white;
    pdf.setFillColor(...fillColor);
    pdf.setDrawColor(...REPORT_PDF_COLORS.border);
    pdf.rect(marginX, y, contentWidth, rowHeight, "FD");

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(fontSize);
    pdf.setTextColor(...REPORT_PDF_COLORS.ink);

    let x = marginX;
    config.columns.forEach((col, colIndex) => {
      const lines = wrappedCells[colIndex] ?? [""];
      lines.forEach((line, lineIdx) => {
        const textY = y + cellPaddingY + lineHeight * (lineIdx + 0.85);
        if (textY <= REPORT_PDF_LAYOUT.bottomLimitY) {
          if (col.align === "right") {
            pdf.text(line, x + col.width - cellPaddingX, textY, {
              align: "right",
            });
          } else {
            pdf.text(line, x + cellPaddingX, textY);
          }
        }
      });
      x += col.width;
    });

    y += rowHeight;
  });

  return y + 4;
}

/**
 * Draws consistent page numbering, generation date, and optional estimate note
 * across every generated page.
 */
export function drawPdfFooters(
  pdf: jsPDF,
  generatedAtLabel: string,
  projectionNote?: string
): void {
  const totalPages = pdf.getNumberOfPages();
  const { marginX, contentWidth, footerY } = REPORT_PDF_LAYOUT;

  for (let page = 1; page <= totalPages; page += 1) {
    pdf.setPage(page);
    pdf.setDrawColor(...REPORT_PDF_COLORS.border);
    pdf.line(marginX, footerY - 4, marginX + contentWidth, footerY - 4);

    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(7.5);
    pdf.setTextColor(...REPORT_PDF_COLORS.muted);

    const leftText = projectionNote
      ? `Generated ${generatedAtLabel} | ${projectionNote}`
      : `Generated ${generatedAtLabel} | Academic Analytics`;

    pdf.text(leftText, marginX, footerY);
    pdf.text(
      `Page ${page} of ${totalPages}`,
      marginX + contentWidth,
      footerY,
      { align: "right" }
    );
  }
}
