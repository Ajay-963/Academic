import type { TimetableCourse, TimetableEntry } from "./timetable-types";

export type CandidateDaySchedule = {
  day: number;
  startTime: string;
  endTime: string;
};

export type TimetableConflictItem = {
  day: number;
  dayLabel: string;
  proposedStartTime: string;
  proposedEndTime: string;
  conflictingEntry: TimetableEntry;
  courseCode: string;
  courseName: string;
  startTime: string;
  endTime: string;
};

export type ExistingTimetableConflictSummary = {
  conflictingEntryIds: Set<string>;
  conflictsByEntryId: Map<string, TimetableEntry[]>;
  pairs: {
    day: number;
    dayLabel: string;
    firstEntry: TimetableEntry;
    secondEntry: TimetableEntry;
    firstCourseLabel: string;
    secondCourseLabel: string;
  }[];
};

const DAY_LABELS: Record<number, string> = {
  1: "Monday",
  2: "Tuesday",
  3: "Wednesday",
  4: "Thursday",
  5: "Friday",
  6: "Saturday",
  7: "Sunday",
};

export function getDayLabel(day: number): string {
  return DAY_LABELS[day] ?? "Selected day";
}

/**
 * Strictly parses a "HH:MM" or "HH:MM:SS" string into minutes since midnight.
 * Returns null when the input is incomplete or invalid.
 */
export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time || typeof time !== "string") {
    return null;
  }

  const trimmed = time.trim();
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = match[3] ? Number(match[3]) : 0;

  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    !Number.isInteger(seconds) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59 ||
    seconds < 0 ||
    seconds > 59
  ) {
    return null;
  }

  return hours * 60 + minutes;
}

/**
 * Checks whether two half-open intervals [startA, endA) and [startB, endB) overlap.
 * Boundary equality (e.g. 9:00-10:00 and 10:00-11:00) does NOT conflict.
 */
export function doTimeIntervalsOverlap(
  startA: number,
  endA: number,
  startB: number,
  endB: number
): boolean {
  if (endA <= startA || endB <= startB) {
    return false;
  }

  return startA < endB && startB < endA;
}

export function formatScheduleTime(time: string): string {
  const minutes = parseTimeToMinutes(time);
  if (minutes === null) {
    return time;
  }

  const hours24 = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const period = hours24 >= 12 ? "PM" : "AM";
  const hours12 = hours24 % 12 || 12;

  return `${hours12}:${String(mins).padStart(2, "0")} ${period}`;
}

export function formatScheduleTimeRange(
  startTime: string,
  endTime: string
): string {
  return `${formatScheduleTime(startTime)} – ${formatScheduleTime(endTime)}`;
}

function getCourseSummary(
  courses: Pick<TimetableCourse, "id" | "name" | "code">[],
  courseId: string
): { code: string; name: string } {
  const match = courses.find((course) => course.id === courseId);
  return {
    code: match?.code ?? "Course",
    name: match?.name ?? "Unknown Course",
  };
}

/**
 * Finds all existing semester classes that overlap any proposed day schedule,
 * excluding the entry currently being edited so it never conflicts with itself.
 */
export function findScheduleConflicts({
  candidateSchedules,
  existingEntries,
  courses,
  excludeEntryId = null,
}: {
  candidateSchedules: CandidateDaySchedule[];
  existingEntries: TimetableEntry[];
  courses: Pick<TimetableCourse, "id" | "name" | "code">[];
  excludeEntryId?: string | null;
}): TimetableConflictItem[] {
  const conflicts: TimetableConflictItem[] = [];

  for (const candidate of candidateSchedules) {
    const newStart = parseTimeToMinutes(candidate.startTime);
    const newEnd = parseTimeToMinutes(candidate.endTime);

    if (newStart === null || newEnd === null || newEnd <= newStart) {
      continue;
    }

    for (const existing of existingEntries) {
      if (excludeEntryId && existing.id === excludeEntryId) {
        continue;
      }

      if (existing.day_of_week !== candidate.day) {
        continue;
      }

      const existingStart = parseTimeToMinutes(existing.start_time);
      const existingEnd = parseTimeToMinutes(existing.end_time);

      if (
        existingStart === null ||
        existingEnd === null ||
        existingEnd <= existingStart
      ) {
        continue;
      }

      if (doTimeIntervalsOverlap(existingStart, existingEnd, newStart, newEnd)) {
        const courseInfo = getCourseSummary(courses, existing.course_id);
        conflicts.push({
          day: candidate.day,
          dayLabel: getDayLabel(candidate.day),
          proposedStartTime: candidate.startTime,
          proposedEndTime: candidate.endTime,
          conflictingEntry: existing,
          courseCode: courseInfo.code,
          courseName: courseInfo.name,
          startTime: existing.start_time,
          endTime: existing.end_time,
        });
      }
    }
  }

  return conflicts.sort(
    (a, b) =>
      a.day - b.day ||
      (parseTimeToMinutes(a.startTime) ?? 0) -
        (parseTimeToMinutes(b.startTime) ?? 0)
  );
}

/**
 * Analyzes already-saved timetable entries to identify all overlapping pairs
 * and entries involved in conflicts.
 */
export function findExistingTimetableConflicts(
  entries: TimetableEntry[],
  courses: Pick<TimetableCourse, "id" | "name" | "code">[]
): ExistingTimetableConflictSummary {
  const conflictingEntryIds = new Set<string>();
  const conflictsByEntryId = new Map<string, TimetableEntry[]>();
  const pairs: ExistingTimetableConflictSummary["pairs"] = [];

  const sorted = [...entries].sort(
    (a, b) =>
      a.day_of_week - b.day_of_week ||
      (parseTimeToMinutes(a.start_time) ?? 0) -
        (parseTimeToMinutes(b.start_time) ?? 0)
  );

  for (let i = 0; i < sorted.length; i += 1) {
    const first = sorted[i];
    const firstStart = parseTimeToMinutes(first.start_time);
    const firstEnd = parseTimeToMinutes(first.end_time);

    if (firstStart === null || firstEnd === null || firstEnd <= firstStart) {
      continue;
    }

    for (let j = i + 1; j < sorted.length; j += 1) {
      const second = sorted[j];
      if (second.day_of_week !== first.day_of_week) {
        break;
      }

      const secondStart = parseTimeToMinutes(second.start_time);
      const secondEnd = parseTimeToMinutes(second.end_time);

      if (
        secondStart === null ||
        secondEnd === null ||
        secondEnd <= secondStart
      ) {
        continue;
      }

      if (
        doTimeIntervalsOverlap(firstStart, firstEnd, secondStart, secondEnd)
      ) {
        conflictingEntryIds.add(first.id);
        conflictingEntryIds.add(second.id);

        const firstList = conflictsByEntryId.get(first.id) ?? [];
        firstList.push(second);
        conflictsByEntryId.set(first.id, firstList);

        const secondList = conflictsByEntryId.get(second.id) ?? [];
        secondList.push(first);
        conflictsByEntryId.set(second.id, secondList);

        const firstCourse = getCourseSummary(courses, first.course_id);
        const secondCourse = getCourseSummary(courses, second.course_id);

        pairs.push({
          day: first.day_of_week,
          dayLabel: getDayLabel(first.day_of_week),
          firstEntry: first,
          secondEntry: second,
          firstCourseLabel: `${firstCourse.code} (${formatScheduleTimeRange(
            first.start_time,
            first.end_time
          )})`,
          secondCourseLabel: `${secondCourse.code} (${formatScheduleTimeRange(
            second.start_time,
            second.end_time
          )})`,
        });
      }
    }
  }

  return {
    conflictingEntryIds,
    conflictsByEntryId,
    pairs,
  };
}
