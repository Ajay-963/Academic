import type {
  IsoDateParts,
  IsoWeekday,
  IsoWeekInfo,
  MonthInfo,
} from "./types";

const MIN_YEAR = 1;
const MAX_YEAR = 9999;
const MS_PER_DAY = 86_400_000;
const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_SHORT_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const WEEKDAY_LONG_LABELS: Record<IsoWeekday, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

const WEEKDAY_SHORT_LABELS: Record<IsoWeekday, string> = {
  1: "Mon",
  2: "Tue",
  3: "Wed",
  4: "Thu",
  5: "Fri",
  6: "Sat",
  7: "Sun",
};

function isValidSupportedYear(year: number): boolean {
  return Number.isInteger(year) && year >= MIN_YEAR && year <= MAX_YEAR;
}

/**
 * Constructs a UTC Date at 00:00:00.000Z using setUTCFullYear() so years
 * 0001–0099 are never mapped to 1901–1999 (unlike Date.UTC).
 */
function createUtcDate(year: number, month: number, day: number): Date {
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  date.setUTCHours(0, 0, 0, 0);
  return date;
}

/**
 * Returns true if `year` is a Gregorian leap year within 0001..9999.
 */
export function isLeapYear(year: number): boolean {
  if (!isValidSupportedYear(year)) {
    return false;
  }

  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/**
 * Returns the exact number of calendar days in `month` (1..12) for `year` (1..9999).
 */
export function getDaysInMonth(year: number, month: number): number {
  if (!isValidSupportedYear(year)) {
    throw new RangeError(
      `Year must be an integer between ${MIN_YEAR} and ${MAX_YEAR}.`
    );
  }

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("Month must be an integer between 1 and 12.");
  }

  if (month === 2) {
    return isLeapYear(year) ? 29 : 28;
  }

  if (month === 4 || month === 6 || month === 9 || month === 11) {
    return 30;
  }

  return 31;
}

/**
 * Strictly parses a "YYYY-MM-DD" string in the range 0001-01-01 through 9999-12-31.
 * Rejects malformed strings, invalid calendar dates (e.g. 2025-02-29), and years outside 0001..9999.
 */
export function parseIsoDateParts(
  value: string | null | undefined
): IsoDateParts | null {
  if (typeof value !== "string") {
    return null;
  }

  const match = ISO_DATE_PATTERN.exec(value);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (!isValidSupportedYear(year)) {
    return null;
  }

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    return null;
  }

  const maxDay = getDaysInMonth(year, month);
  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    return null;
  }

  // Round-trip UTC validation to ensure calendar consistency
  const utcDate = createUtcDate(year, month, day);
  if (
    utcDate.getUTCFullYear() !== year ||
    utcDate.getUTCMonth() !== month - 1 ||
    utcDate.getUTCDate() !== day
  ) {
    return null;
  }

  return { year, month, day };
}

/**
 * Formats validated IsoDateParts into a zero-padded "YYYY-MM-DD" string.
 */
export function formatIsoDateParts(parts: IsoDateParts): string {
  const maxDay = getDaysInMonth(parts.year, parts.month);
  if (!Number.isInteger(parts.day) || parts.day < 1 || parts.day > maxDay) {
    throw new RangeError(
      `Day must be an integer between 1 and ${maxDay} for ${parts.year}-${parts.month}.`
    );
  }

  const yearStr = String(parts.year).padStart(4, "0");
  const monthStr = String(parts.month).padStart(2, "0");
  const dayStr = String(parts.day).padStart(2, "0");

  return `${yearStr}-${monthStr}-${dayStr}`;
}

/**
 * Adds `deltaDays` (positive, zero, or negative integer) to a valid "YYYY-MM-DD" date.
 * Returns null if `dateStr` is invalid, `deltaDays` is not an integer, or the shifted
 * date falls outside 0001-01-01..9999-12-31.
 */
export function addDaysToIsoDate(
  dateStr: string,
  deltaDays: number
): string | null {
  if (!Number.isInteger(deltaDays)) {
    return null;
  }

  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    return null;
  }

  const utcDate = createUtcDate(parts.year, parts.month, parts.day);
  utcDate.setUTCDate(utcDate.getUTCDate() + deltaDays);

  const shiftedYear = utcDate.getUTCFullYear();
  if (!isValidSupportedYear(shiftedYear)) {
    return null;
  }

  return formatIsoDateParts({
    year: shiftedYear,
    month: utcDate.getUTCMonth() + 1,
    day: utcDate.getUTCDate(),
  });
}

/**
 * Compares two valid "YYYY-MM-DD" dates chronologically.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b, or null if either date is invalid.
 */
export function compareIsoDates(a: string, b: string): -1 | 0 | 1 | null {
  const partsA = parseIsoDateParts(a);
  const partsB = parseIsoDateParts(b);

  if (!partsA || !partsB) {
    return null;
  }

  if (partsA.year !== partsB.year) {
    return partsA.year < partsB.year ? -1 : 1;
  }

  if (partsA.month !== partsB.month) {
    return partsA.month < partsB.month ? -1 : 1;
  }

  if (partsA.day !== partsB.day) {
    return partsA.day < partsB.day ? -1 : 1;
  }

  return 0;
}

/**
 * Converts JavaScript's Date.getDay()/getUTCDay() (0 = Sunday .. 6 = Saturday)
 * to ISO weekday numbering (1 = Monday .. 7 = Sunday).
 */
export function normalizeJsWeekdayToIso(jsDay: number): IsoWeekday {
  if (!Number.isInteger(jsDay) || jsDay < 0 || jsDay > 6) {
    throw new RangeError(
      "JavaScript weekday must be an integer between 0 (Sunday) and 6 (Saturday)."
    );
  }

  return (jsDay === 0 ? 7 : jsDay) as IsoWeekday;
}

/**
 * Returns the ISO weekday (1 = Monday .. 7 = Sunday) for a valid "YYYY-MM-DD" date.
 */
export function getIsoWeekdayFromDate(dateStr: string): IsoWeekday | null {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    return null;
  }

  const utcDate = createUtcDate(parts.year, parts.month, parts.day);
  return normalizeJsWeekdayToIso(utcDate.getUTCDay());
}

/**
 * Returns the English weekday label for an ISO weekday (1 = Monday .. 7 = Sunday).
 */
export function getWeekdayLabel(
  day: IsoWeekday,
  format: "long" | "short" = "long"
): string {
  const map = format === "short" ? WEEKDAY_SHORT_LABELS : WEEKDAY_LONG_LABELS;
  const label = map[day];
  if (!label) {
    throw new RangeError("ISO weekday must be an integer between 1 and 7.");
  }

  return label;
}

/**
 * Computes ISO-8601 week metadata for a valid "YYYY-MM-DD" date.
 * Weeks run Monday through Sunday. If the week's Monday or Sunday falls outside
 * 0001-01-01..9999-12-31 (e.g. 9999-12-31 in 9999-W52), that bound is null and
 * `isPartialBoundary` is true.
 */
export function getIsoWeekInfo(dateStr: string): IsoWeekInfo | null {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    return null;
  }

  const utcDate = createUtcDate(parts.year, parts.month, parts.day);
  const isoWeekday = normalizeJsWeekdayToIso(utcDate.getUTCDay());

  // Shift to the Thursday of the same ISO week to determine the ISO week-numbering year.
  const thursday = createUtcDate(parts.year, parts.month, parts.day);
  thursday.setUTCDate(thursday.getUTCDate() + (4 - isoWeekday));

  const isoYear = thursday.getUTCFullYear();
  if (!isValidSupportedYear(isoYear)) {
    return null;
  }

  // ISO week 1 is the week containing January 4 of `isoYear`.
  const jan4 = createUtcDate(isoYear, 1, 4);
  const jan4Weekday = normalizeJsWeekdayToIso(jan4.getUTCDay());
  const week1Monday = createUtcDate(isoYear, 1, 4);
  week1Monday.setUTCDate(week1Monday.getUTCDate() + (1 - jan4Weekday));

  const thisMonday = createUtcDate(parts.year, parts.month, parts.day);
  thisMonday.setUTCDate(thisMonday.getUTCDate() + (1 - isoWeekday));

  const diffDays = Math.round(
    (thisMonday.getTime() - week1Monday.getTime()) / MS_PER_DAY
  );
  const isoWeek = Math.floor(diffDays / 7) + 1;

  const weekStart = addDaysToIsoDate(dateStr, 1 - isoWeekday);
  const weekEnd = addDaysToIsoDate(dateStr, 7 - isoWeekday);

  return {
    key: `${String(isoYear).padStart(4, "0")}-W${String(isoWeek).padStart(2, "0")}`,
    isoYear,
    isoWeek,
    weekStart,
    weekEnd,
    isPartialBoundary: weekStart === null || weekEnd === null,
  };
}

/**
 * Extracts calendar month metadata for a valid "YYYY-MM-DD" date.
 */
export function getMonthInfo(dateStr: string): MonthInfo | null {
  const parts = parseIsoDateParts(dateStr);
  if (!parts) {
    return null;
  }

  const yearStr = String(parts.year).padStart(4, "0");
  const monthStr = String(parts.month).padStart(2, "0");

  return {
    key: `${yearStr}-${monthStr}`,
    year: parts.year,
    month: parts.month,
    label: `${MONTH_SHORT_NAMES[parts.month - 1]} ${yearStr}`,
  };
}

/**
 * Enumerates all ISO weeks overlapping the inclusive range [startDate, endDate]
 * in chronological order. Returns [] if either date is invalid or endDate < startDate.
 */
export function enumerateIsoWeeksInRange(
  startDate: string,
  endDate: string
): IsoWeekInfo[] {
  const ordering = compareIsoDates(startDate, endDate);
  if (ordering === null || ordering > 0) {
    return [];
  }

  const weeks: IsoWeekInfo[] = [];
  let cursor: string | null = startDate;

  while (cursor !== null) {
    const info = getIsoWeekInfo(cursor);
    if (!info) {
      break;
    }

    weeks.push(info);

    if (info.weekEnd === null) {
      break;
    }

    const endComparison = compareIsoDates(info.weekEnd, endDate);
    if (endComparison === null || endComparison >= 0) {
      break;
    }

    cursor = addDaysToIsoDate(info.weekEnd, 1);
  }

  return weeks;
}

/**
 * Enumerates all calendar months overlapping the inclusive range [startDate, endDate]
 * in chronological order. Returns [] if either date is invalid or endDate < startDate.
 */
export function enumerateMonthsInRange(
  startDate: string,
  endDate: string
): MonthInfo[] {
  const startParts = parseIsoDateParts(startDate);
  const endParts = parseIsoDateParts(endDate);

  if (!startParts || !endParts) {
    return [];
  }

  const ordering = compareIsoDates(startDate, endDate);
  if (ordering === null || ordering > 0) {
    return [];
  }

  const months: MonthInfo[] = [];
  let year = startParts.year;
  let month = startParts.month;

  while (
    year < endParts.year ||
    (year === endParts.year && month <= endParts.month)
  ) {
    const monthInfo = getMonthInfo(
      formatIsoDateParts({ year, month, day: 1 })
    );
    if (monthInfo) {
      months.push(monthInfo);
    }

    if (month === 12) {
      year += 1;
      month = 1;
    } else {
      month += 1;
    }
  }

  return months;
}
