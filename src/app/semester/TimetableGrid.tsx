"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import {
  AlertTriangleIcon,
  BookOpenIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
  PencilIcon,
  TrashIcon,
  UserIcon,
  XIcon,
} from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import { findExistingTimetableConflicts } from "./timetable-conflicts";
import type { TimetableCourse, TimetableEntry } from "./timetable-types";

type TimetableGridProps = {
  entries: TimetableEntry[];
  courses: TimetableCourse[];
  onEdit: (entry: TimetableEntry) => void;
  onDelete: (entry: TimetableEntry) => void;
};

type PositionedEntry = {
  entry: TimetableEntry;
  column: number;
  totalColumns: number;
};

type MobileDayFilter = "all" | 1 | 2 | 3 | 4 | 5 | 6;

const DAYS = [
  { value: 1 as const, label: "Monday", short: "Mon" },
  { value: 2 as const, label: "Tuesday", short: "Tue" },
  { value: 3 as const, label: "Wednesday", short: "Wed" },
  { value: 4 as const, label: "Thursday", short: "Thu" },
  { value: 5 as const, label: "Friday", short: "Fri" },
  { value: 6 as const, label: "Saturday", short: "Sat" },
];

const DEFAULT_START_MINUTES = 8 * 60;
const DEFAULT_END_MINUTES = 18 * 60;

const HALF_HOUR_HEIGHT = 64;

const TIME_COLUMN_WIDTH = 88;
const DAY_COLUMN_MIN_WIDTH = 158;

const FOCUSABLE_SELECTOR = [
  'a[href]:not([tabindex="-1"])',
  'button:not([disabled]):not([tabindex="-1"])',
  'input:not([disabled]):not([tabindex="-1"])',
  'select:not([disabled]):not([tabindex="-1"])',
  'textarea:not([disabled]):not([tabindex="-1"])',
  '[tabindex]:not([tabindex="-1"]):not([disabled])',
].join(", ");

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
  ).filter((element) => {
    if (element.closest("[aria-hidden='true']")) {
      return false;
    }

    return element.getClientRects().length > 0;
  });
}

function timeToMinutes(time: string) {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
}

function minutesToTimeString(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;

  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(
    2,
    "0"
  )}:00`;
}

function getVisibleTimeRange(entries: TimetableEntry[]) {
  let startMinutes = DEFAULT_START_MINUTES;
  let endMinutes = DEFAULT_END_MINUTES;

  for (const entry of entries) {
    const start = timeToMinutes(entry.start_time);
    const end = timeToMinutes(entry.end_time);

    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) {
      continue;
    }

    startMinutes = Math.min(startMinutes, Math.floor(start / 60) * 60);
    endMinutes = Math.max(endMinutes, Math.ceil(end / 60) * 60);
  }

  return {
    startMinutes,
    endMinutes,
    totalMinutes: Math.max(endMinutes - startMinutes, 60),
  };
}

function formatTime(time: string) {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  const date = new Date();
  date.setHours(hours, minutes, 0, 0);

  return date.toLocaleTimeString([], {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatTimeRange(startTime: string, endTime: string) {
  return `${formatTime(startTime)} – ${formatTime(endTime)}`;
}

function getCourse(courses: TimetableCourse[], courseId: string) {
  return courses.find((course) => course.id === courseId);
}

function getDayLabel(day: number) {
  return DAYS.find((item) => item.value === day)?.label ?? "Unknown Day";
}

function getEntryStyle(
  entry: TimetableEntry,
  dayStartMinutes: number,
  dayEndMinutes: number,
  totalMinutes: number
) {
  const start = timeToMinutes(entry.start_time);
  const end = timeToMinutes(entry.end_time);

  const clampedStart = Math.max(start, dayStartMinutes);
  const clampedEnd = Math.min(Math.max(end, clampedStart + 15), dayEndMinutes);

  const top = ((clampedStart - dayStartMinutes) / totalMinutes) * 100;
  const height = ((clampedEnd - clampedStart) / totalMinutes) * 100;

  return {
    top: `${top}%`,
    height: `${height}%`,
  };
}

function getDayEntries(entries: TimetableEntry[], day: number) {
  return entries
    .filter((entry) => entry.day_of_week === day)
    .sort((a, b) => {
      const startDifference =
        timeToMinutes(a.start_time) - timeToMinutes(b.start_time);

      if (startDifference !== 0) {
        return startDifference;
      }

      return timeToMinutes(b.end_time) - timeToMinutes(a.end_time);
    });
}

/**
 * Detect overlapping classes and assign each class
 * to a horizontal column.
 */
function positionOverlappingEntries(
  entries: TimetableEntry[]
): PositionedEntry[] {
  if (entries.length === 0) {
    return [];
  }

  const sortedEntries = [...entries].sort((a, b) => {
    const startDifference =
      timeToMinutes(a.start_time) - timeToMinutes(b.start_time);

    if (startDifference !== 0) {
      return startDifference;
    }

    return timeToMinutes(b.end_time) - timeToMinutes(a.end_time);
  });

  const groups: TimetableEntry[][] = [];
  let currentGroup: TimetableEntry[] = [];
  let currentGroupEnd = -1;

  for (const entry of sortedEntries) {
    const start = timeToMinutes(entry.start_time);
    const end = timeToMinutes(entry.end_time);

    if (currentGroup.length === 0 || start < currentGroupEnd) {
      currentGroup.push(entry);
      currentGroupEnd = Math.max(currentGroupEnd, end);
    } else {
      groups.push(currentGroup);
      currentGroup = [entry];
      currentGroupEnd = end;
    }
  }

  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }

  const positioned: PositionedEntry[] = [];

  for (const group of groups) {
    if (group.length === 1) {
      positioned.push({
        entry: group[0],
        column: 0,
        totalColumns: 1,
      });
      continue;
    }

    const columnEndTimes: number[] = [];
    const temporaryPositions: {
      entry: TimetableEntry;
      column: number;
    }[] = [];

    for (const entry of group) {
      const start = timeToMinutes(entry.start_time);
      const end = timeToMinutes(entry.end_time);

      let availableColumn = -1;

      for (let column = 0; column < columnEndTimes.length; column++) {
        if (columnEndTimes[column] <= start) {
          availableColumn = column;
          break;
        }
      }

      if (availableColumn === -1) {
        availableColumn = columnEndTimes.length;
        columnEndTimes.push(end);
      } else {
        columnEndTimes[availableColumn] = end;
      }

      temporaryPositions.push({
        entry,
        column: availableColumn,
      });
    }

    const totalColumns = columnEndTimes.length;

    for (const item of temporaryPositions) {
      positioned.push({
        entry: item.entry,
        column: item.column,
        totalColumns,
      });
    }
  }

  return positioned;
}

function getGridTemplateColumns(maxColumnsByDay: Record<number, number>) {
  const columns = DAYS.map((day) => {
    const dayColumns = Math.max(1, maxColumnsByDay[day.value] ?? 1);
    const minWidth =
      dayColumns > 1
        ? Math.max(DAY_COLUMN_MIN_WIDTH, dayColumns * 114)
        : DAY_COLUMN_MIN_WIDTH;
    const weight = dayColumns > 1 ? (1 + (dayColumns - 1) * 0.7).toFixed(2) : "1";
    return `minmax(${minWidth}px, ${weight}fr)`;
  });

  return `${TIME_COLUMN_WIDTH}px ${columns.join(" ")}`;
}

export default function TimetableGrid({
  entries,
  courses,
  onEdit,
  onDelete,
}: TimetableGridProps) {
  const [selectedEntry, setSelectedEntry] = useState<TimetableEntry | null>(
    null
  );
  const [mobileDayFilter, setMobileDayFilter] =
    useState<MobileDayFilter>("all");

  const detailsTitleId = useId();
  const detailsDialogRef = useRef<HTMLDivElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const selectedCourse = selectedEntry
    ? getCourse(courses, selectedEntry.course_id)
    : null;

  const conflictSummary = useMemo(
    () => findExistingTimetableConflicts(entries, courses),
    [entries, courses]
  );

  const selectedEntryConflicts = selectedEntry
    ? (conflictSummary.conflictsByEntryId.get(selectedEntry.id) ?? [])
    : [];

  useEffect(() => {
    if (!selectedEntry) {
      return;
    }

    const previousFocusedElement =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        setSelectedEntry(null);
        return;
      }

      if (event.key !== "Tab") {
        return;
      }

      const dialog = detailsDialogRef.current;
      if (!dialog) {
        return;
      }

      const focusable = getFocusableElements(dialog);
      if (focusable.length === 0) {
        event.preventDefault();
        dialog.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const activeElement = document.activeElement;
      const isInsideDialog =
        activeElement instanceof HTMLElement && dialog.contains(activeElement);

      if (event.shiftKey) {
        if (
          !isInsideDialog ||
          activeElement === dialog ||
          activeElement === first
        ) {
          event.preventDefault();
          last.focus();
        }
        return;
      }

      if (
        !isInsideDialog ||
        activeElement === dialog ||
        activeElement === last
      ) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);

      if (previousFocusedElement && previousFocusedElement.isConnected) {
        previousFocusedElement.focus();
      }
    };
  }, [selectedEntry]);

  function closeDetails() {
    setSelectedEntry(null);
  }

  function handleEdit() {
    if (!selectedEntry) {
      return;
    }

    const entry = selectedEntry;
    setSelectedEntry(null);
    onEdit(entry);
  }

  function handleDelete() {
    if (!selectedEntry) {
      return;
    }

    const entry = selectedEntry;
    setSelectedEntry(null);
    onDelete(entry);
  }

  if (entries.length === 0) {
    return (
      <div className="mt-6 rounded-2xl border border-dashed border-border bg-surface-muted/50 px-6 py-12 text-center">
        <div className="mx-auto max-w-md">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-surface text-muted-strong">
            <CalendarIcon className="h-6 w-6" />
          </div>

          <h4 className="text-base font-semibold text-foreground sm:text-lg">
            Your timetable is empty
          </h4>

          <p className="mt-2 text-sm leading-6 text-muted">
            Add your weekly classes to see your complete semester schedule here.
          </p>
        </div>
      </div>
    );
  }

  const { startMinutes, endMinutes, totalMinutes } =
    getVisibleTimeRange(entries);

  const totalHeight = (totalMinutes / 30) * HALF_HOUR_HEIGHT;

  const dayPositionedMap = new Map<number, PositionedEntry[]>();
  const maxColumnsByDay: Record<number, number> = {};
  let minTableWidthPx = TIME_COLUMN_WIDTH + DAYS.length * DAY_COLUMN_MIN_WIDTH;

  for (const day of DAYS) {
    const positioned = positionOverlappingEntries(
      getDayEntries(entries, day.value)
    );
    dayPositionedMap.set(day.value, positioned);
    const maxCols = Math.max(1, ...positioned.map((item) => item.totalColumns));
    maxColumnsByDay[day.value] = maxCols;
    if (maxCols > 1) {
      minTableWidthPx += Math.max(DAY_COLUMN_MIN_WIDTH, maxCols * 114) - DAY_COLUMN_MIN_WIDTH;
    }
  }

  const gridTemplateColumns = getGridTemplateColumns(maxColumnsByDay);

  const mobileDaysToShow =
    mobileDayFilter === "all"
      ? DAYS.filter((day) => getDayEntries(entries, day.value).length > 0)
      : DAYS.filter((day) => day.value === mobileDayFilter);

  return (
    <>
      {conflictSummary.pairs.length > 0 && (
        <AlertBanner
          variant="warning"
          title="Schedule conflict detected"
          className="mt-6"
        >
          <p>
            {conflictSummary.pairs.length}{" "}
            {conflictSummary.pairs.length === 1
              ? "overlapping time slot"
              : "overlapping time slots"}{" "}
            found in your weekly timetable. Existing classes remain visible so
            you can review or adjust them anytime.
          </p>
          <ul className="mt-2 space-y-1 text-xs">
            {conflictSummary.pairs.slice(0, 4).map((pair) => (
              <li key={`${pair.firstEntry.id}-${pair.secondEntry.id}`}>
                <span className="font-semibold">{pair.dayLabel}:</span>{" "}
                {pair.firstCourseLabel} overlaps {pair.secondCourseLabel}
              </li>
            ))}
            {conflictSummary.pairs.length > 4 && (
              <li className="font-medium">
                +{conflictSummary.pairs.length - 4} more conflicting{" "}
                {conflictSummary.pairs.length - 4 === 1 ? "pair" : "pairs"}
              </li>
            )}
          </ul>
        </AlertBanner>
      )}

      <Card padding="none" className="mt-6 overflow-hidden">
        {/* HEADER */}
        <CardHeader className="border-b border-border bg-surface-muted/50 px-4 py-3.5 sm:items-center sm:px-5">
          <div>
            <CardTitle className="text-sm sm:text-base">
              Weekly Schedule
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted">
              Your classes from Monday to Saturday
            </p>
          </div>

          <StatusBadge
            variant="neutral"
            label={`${entries.length} ${
              entries.length === 1 ? "class" : "classes"
            }`}
            showDot={false}
            size="sm"
          />
        </CardHeader>

        {/* MOBILE AGENDA VIEW */}
        <div className="p-4 md:hidden">
          {/* DAY FILTER PILLS */}
          <div
            role="group"
            aria-label="Filter schedule by day"
            className="flex flex-wrap gap-1.5"
          >
            <button
              type="button"
              aria-pressed={mobileDayFilter === "all"}
              onClick={() => setMobileDayFilter("all")}
              className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                mobileDayFilter === "all"
                  ? "border-brand bg-brand text-brand-foreground"
                  : "border-border-strong bg-surface text-muted-strong hover:bg-surface-muted hover:text-foreground"
              }`}
            >
              All ({entries.length})
            </button>

            {DAYS.map((day) => {
              const count = getDayEntries(entries, day.value).length;
              const active = mobileDayFilter === day.value;

              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setMobileDayFilter(day.value)}
                  className={`min-h-8 rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                    active
                      ? "border-brand bg-brand text-brand-foreground"
                      : "border-border-strong bg-surface text-muted-strong hover:bg-surface-muted hover:text-foreground"
                  }`}
                >
                  {day.short}
                  {count > 0 ? ` (${count})` : ""}
                </button>
              );
            })}
          </div>

          {/* DAY-BY-DAY LIST */}
          <div className="mt-4 space-y-5">
            {mobileDaysToShow.map((day) => {
              const dayEntries = getDayEntries(entries, day.value);

              return (
                <section key={day.value} aria-label={day.label}>
                  <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                    <h5 className="text-xs font-semibold uppercase tracking-wider text-muted-strong">
                      {day.label}
                    </h5>
                    <span className="text-xs text-muted">
                      {dayEntries.length}{" "}
                      {dayEntries.length === 1 ? "class" : "classes"}
                    </span>
                  </div>

                  {dayEntries.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-border bg-surface-muted/40 px-4 py-6 text-center">
                      <p className="text-sm text-muted">
                        No classes scheduled for {day.label}.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {dayEntries.map((entry) => {
                        const course = getCourse(courses, entry.course_id);
                        const isConflicting =
                          conflictSummary.conflictingEntryIds.has(entry.id);

                        return (
                          <div
                            key={entry.id}
                            className={`rounded-xl border border-l-[3px] p-3.5 ${
                              isConflicting
                                ? "border-amber-500/50 border-l-amber-500 bg-amber-500/5"
                                : "border-border border-l-accent bg-surface"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => setSelectedEntry(entry)}
                              className="w-full text-left"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-sm font-semibold text-foreground">
                                  {course?.name ?? "Unknown Course"}
                                </p>

                                <div className="flex flex-wrap items-center gap-1.5">
                                  {isConflicting && (
                                    <StatusBadge
                                      variant="warning"
                                      label="Conflict"
                                      size="sm"
                                    />
                                  )}

                                  {course?.code && (
                                    <span className="rounded-md border border-border bg-surface-muted px-2 py-0.5 font-mono text-[11px] font-medium text-muted-strong">
                                      {course.code}
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-strong">
                                <span className="inline-flex items-center gap-1">
                                  <ClockIcon className="h-3.5 w-3.5 text-muted" />
                                  <span>
                                    {formatTimeRange(
                                      entry.start_time,
                                      entry.end_time
                                    )}
                                  </span>
                                </span>

                                {entry.venue && (
                                  <span className="inline-flex items-center gap-1">
                                    <MapPinIcon className="h-3.5 w-3.5 text-muted" />
                                    <span>{entry.venue}</span>
                                  </span>
                                )}
                              </div>

                              {entry.notes && (
                                <p className="mt-2 line-clamp-2 text-xs text-muted">
                                  {entry.notes}
                                </p>
                              )}
                            </button>

                            <div className="mt-3 flex items-center gap-2 border-t border-border pt-2.5">
                              <button
                                type="button"
                                onClick={() => onEdit(entry)}
                                className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-border-strong bg-surface px-2.5 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-muted"
                              >
                                <PencilIcon className="h-3.5 w-3.5 text-muted" />
                                <span>Edit</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => onDelete(entry)}
                                className="inline-flex min-h-8 flex-1 items-center justify-center gap-1.5 rounded-lg border border-red-500/25 bg-surface px-2.5 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
                              >
                                <TrashIcon className="h-3.5 w-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        {/* DESKTOP / TABLET WEEKLY GRID */}
        <div className="hidden overflow-x-auto md:block">
          <div style={{ minWidth: `${minTableWidthPx}px` }}>
            {/* DAY HEADER */}
            <div
              className="grid border-b border-border bg-surface-muted/60"
              style={{
                gridTemplateColumns,
              }}
            >
              {/* TIME HEADER */}
              <div className="flex h-14 items-center justify-center border-r border-border px-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Time
                </span>
              </div>

              {/* DAYS */}
              {DAYS.map((day) => (
                <div
                  key={day.value}
                  className="flex h-14 items-center justify-center border-r border-border px-2 last:border-r-0"
                >
                  <div className="text-center text-xs font-semibold uppercase tracking-wider text-foreground">
                    {day.label}
                  </div>
                </div>
              ))}
            </div>

            {/* TIMETABLE BODY */}
            <div
              className="grid"
              style={{
                gridTemplateColumns,
              }}
            >
              {/* TIME COLUMN */}
              <div
                className="relative border-r border-border bg-surface-muted/30"
                style={{
                  height: `${totalHeight}px`,
                }}
              >
                {Array.from(
                  {
                    length: totalMinutes / 60 + 1,
                  },
                  (_, index) => {
                    const minutes = startMinutes + index * 60;
                    const top =
                      ((minutes - startMinutes) / totalMinutes) * 100;

                    const label = formatTime(minutesToTimeString(minutes));

                    return (
                      <div
                        key={minutes}
                        className="absolute left-0 right-0"
                        style={{
                          top: `${top}%`,
                        }}
                      >
                        <span className="-translate-y-1/2 block px-2.5 text-right text-[11px] font-medium text-muted">
                          {label}
                        </span>
                      </div>
                    );
                  }
                )}
              </div>

              {/* DAY COLUMNS */}
              {DAYS.map((day) => {
                const positionedEntries = dayPositionedMap.get(day.value) ?? [];

                return (
                  <div
                    key={day.value}
                    className="relative border-r border-border last:border-r-0"
                    style={{
                      height: `${totalHeight}px`,
                    }}
                  >
                    {/* 30-MINUTE GRID */}
                    {Array.from(
                      {
                        length: totalMinutes / 30 + 1,
                      },
                      (_, index) => {
                        const top = (index / (totalMinutes / 30)) * 100;
                        const isHour = index % 2 === 0;

                        return (
                          <div
                            key={index}
                            className={`absolute left-0 right-0 border-t ${
                              isHour
                                ? "border-border"
                                : "border-border/40"
                            }`}
                            style={{
                              top: `${top}%`,
                            }}
                          />
                        );
                      }
                    )}

                    {/* CLASSES */}
                    {positionedEntries.map(
                      ({ entry, column, totalColumns }) => {
                        const course = getCourse(courses, entry.course_id);
                        const width = 100 / totalColumns;
                        const left = column * width;
                        const isCompactLane = totalColumns > 1;
                        const isConflicting =
                          conflictSummary.conflictingEntryIds.has(entry.id);

                        return (
                          <button
                            key={entry.id}
                            type="button"
                            onClick={() => setSelectedEntry(entry)}
                            className={`absolute overflow-hidden rounded-xl border border-l-[3px] text-left shadow-xs transition duration-150 hover:z-20 hover:-translate-y-px hover:shadow-md focus-visible:z-20 ${
                              isCompactLane ? "p-2" : "p-2.5"
                            } ${
                              isConflicting
                                ? "border-amber-500/60 border-l-amber-500 bg-amber-500/5 hover:border-amber-500"
                                : "border-border-strong border-l-accent bg-surface hover:border-accent"
                            }`}
                            style={{
                              ...getEntryStyle(
                                entry,
                                startMinutes,
                                endMinutes,
                                totalMinutes
                              ),
                              left: `calc(${left}% + 4px)`,
                              width: `calc(${width}% - 8px)`,
                            }}
                            title={`${course?.code ?? ""} ${course?.name ?? "Unknown Course"} (${formatTimeRange(
                              entry.start_time,
                              entry.end_time
                            )}) — Click for full details`}
                          >
                            {isCompactLane ? (
                              <div className="flex h-full min-h-0 flex-col justify-between gap-0.5">
                                <div className="min-w-0">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="truncate font-mono text-xs font-semibold uppercase tracking-wide text-accent">
                                      {course?.code ?? "Course"}
                                    </span>

                                    {isConflicting && (
                                      <AlertTriangleIcon
                                        className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                        aria-label="Schedule conflict"
                                      />
                                    )}
                                  </div>

                                  {course?.name && (
                                    <div className="mt-0.5 truncate text-xs font-medium leading-4 text-foreground">
                                      {course.name}
                                    </div>
                                  )}
                                </div>

                                <div className="truncate text-[11px] font-medium text-muted-strong">
                                  {formatTimeRange(
                                    entry.start_time,
                                    entry.end_time
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="flex h-full min-h-0 flex-col">
                                <div className="flex items-start justify-between gap-1.5">
                                  <div className="min-w-0 truncate text-xs font-semibold leading-5 text-foreground sm:text-sm">
                                    {course?.name ?? "Unknown Course"}
                                  </div>

                                  {isConflicting && (
                                    <AlertTriangleIcon
                                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
                                      aria-label="Schedule conflict"
                                    />
                                  )}
                                </div>

                                {course?.code && (
                                  <div className="mt-0.5 truncate font-mono text-[11px] font-medium uppercase tracking-wide text-accent">
                                    {course.code}
                                  </div>
                                )}

                                <div className="mt-1 truncate text-[11px] font-medium text-muted-strong">
                                  {formatTimeRange(
                                    entry.start_time,
                                    entry.end_time
                                  )}
                                </div>

                                {entry.venue && (
                                  <div className="mt-0.5 truncate text-[11px] text-muted">
                                    {entry.venue}
                                  </div>
                                )}

                                {entry.notes && (
                                  <div className="mt-1 truncate text-[10px] text-muted">
                                    {entry.notes}
                                  </div>
                                )}
                              </div>
                            )}
                          </button>
                        );
                      }
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* FOOTER */}
        <div className="flex items-center justify-between gap-3 border-t border-border bg-surface-muted/40 px-4 py-3 sm:px-5">
          <p className="text-xs text-muted">
            Select a class to inspect full details, edit, or delete it.
          </p>

          <p className="hidden text-xs font-medium text-muted sm:block">
            {formatTimeRange(
              minutesToTimeString(startMinutes),
              minutesToTimeString(endMinutes)
            )}
          </p>
        </div>
      </Card>

      {/* CLASS DETAILS MODAL */}
      {selectedEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeDetails();
            }
          }}
        >
          <div
            ref={detailsDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-labelledby={detailsTitleId}
            className="flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-xl outline-none"
          >
            {/* MODAL HEADER */}
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-border px-6 py-4">
              <div className="flex min-w-0 items-start gap-3.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-accent">
                  <BookOpenIcon className="h-5 w-5" />
                </div>

                <div className="min-w-0">
                  <h3
                    id={detailsTitleId}
                    className="break-words text-base font-semibold leading-snug text-foreground sm:text-lg"
                  >
                    {selectedCourse?.name ?? "Unknown Course"}
                  </h3>

                  {selectedCourse?.code && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      <StatusBadge
                        variant="ongoing"
                        label={selectedCourse.code}
                        size="sm"
                        showDot={false}
                      />
                    </div>
                  )}
                </div>
              </div>

              <button
                ref={closeButtonRef}
                type="button"
                onClick={closeDetails}
                aria-label="Close class details"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted transition hover:bg-surface-muted hover:text-foreground"
              >
                <XIcon className="h-4 w-4" />
              </button>
            </div>

            {/* MODAL CONTENT */}
            <div className="flex-1 space-y-3 overflow-y-auto px-6 py-5">
              {selectedEntryConflicts.length > 0 && (
                <AlertBanner variant="warning" title="Schedule conflict">
                  <p className="text-xs leading-5">
                    This class overlaps with{" "}
                    {selectedEntryConflicts
                      .map((other) => {
                        const otherCourse = getCourse(courses, other.course_id);
                        return `${otherCourse?.code ?? "Class"} (${formatTimeRange(
                          other.start_time,
                          other.end_time
                        )})`;
                      })
                      .join(", ")}
                    .
                  </p>
                </AlertBanner>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
                  <CalendarIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Day
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {getDayLabel(selectedEntry.day_of_week)}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
                  <ClockIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Time
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-foreground">
                      {formatTimeRange(
                        selectedEntry.start_time,
                        selectedEntry.end_time
                      )}
                    </p>
                  </div>
                </div>
              </div>

              {selectedEntry.venue && (
                <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
                  <MapPinIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Venue / Classroom
                    </p>
                    <p className="mt-0.5 break-words text-sm font-semibold text-foreground">
                      {selectedEntry.venue}
                    </p>
                  </div>
                </div>
              )}

              {selectedCourse?.instructor && (
                <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-muted/50 p-3.5">
                  <UserIcon className="mt-0.5 h-4 w-4 shrink-0 text-muted" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                      Faculty / Instructor
                    </p>
                    <p className="mt-0.5 break-words text-sm font-semibold text-foreground">
                      {selectedCourse.instructor}
                    </p>
                  </div>
                </div>
              )}

              {selectedEntry.notes && (
                <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-muted">
                    Additional Information
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-sm leading-6 text-muted-strong">
                    {selectedEntry.notes}
                  </p>
                </div>
              )}
            </div>

            {/* MODAL ACTIONS */}
            <div className="flex shrink-0 flex-col-reverse gap-2.5 border-t border-border bg-surface-muted/50 px-6 py-4 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={handleDelete}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-red-500/25 bg-surface px-4 py-2 text-sm font-medium text-red-600 transition hover:bg-red-500/10 dark:text-red-400"
              >
                <TrashIcon className="h-4 w-4" />
                <span>Delete</span>
              </button>

              <button
                type="button"
                onClick={handleEdit}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90"
              >
                <PencilIcon className="h-4 w-4" />
                <span>Edit</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
