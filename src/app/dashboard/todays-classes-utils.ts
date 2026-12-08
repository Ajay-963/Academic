import {
  getWeekdayLabel,
  normalizeJsWeekdayToIso,
} from "@/lib/analytics/date-utils";
import type { TimetableEntry } from "../semester/timetable-types";

function timeToMinutes(time: string): number {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * Normalizes a JavaScript `Date.getDay()` value (0 = Sunday .. 6 = Saturday) to ISO
 * weekday numbering (1 = Monday .. 7 = Sunday) and returns matching timetable entries
 * sorted chronologically by `start_time`.
 */
export function selectEntriesForJsWeekday(
  entries: readonly TimetableEntry[],
  jsWeekday: number
): TimetableEntry[] {
  const isoWeekday = normalizeJsWeekdayToIso(jsWeekday);

  return entries
    .filter((entry) => entry.day_of_week === isoWeekday)
    .sort((a, b) => timeToMinutes(a.start_time) - timeToMinutes(b.start_time));
}

/**
 * Returns the human-readable English weekday label for a JavaScript `Date.getDay()`.
 */
export function getWeekdayNameForJsDay(jsWeekday: number): string {
  const isoWeekday = normalizeJsWeekdayToIso(jsWeekday);
  return getWeekdayLabel(isoWeekday, "long");
}
