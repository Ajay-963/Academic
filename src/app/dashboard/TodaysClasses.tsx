"use client";

import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import {
  ArrowRightIcon,
  BookOpenIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
} from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import type {
  TimetableCourse,
  TimetableEntry,
} from "../semester/timetable-types";

type TodaysClassesProps = {
  entries: TimetableEntry[];
  courses: TimetableCourse[];
};

type ClassStatus = "completed" | "ongoing" | "upcoming";

const DAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function timeToMinutes(time: string) {
  const [hours, minutes] = time.slice(0, 5).split(":").map(Number);
  return hours * 60 + minutes;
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

function getStatus(
  entry: TimetableEntry,
  currentMinutes: number
): ClassStatus {
  const start = timeToMinutes(entry.start_time);
  const end = timeToMinutes(entry.end_time);

  if (currentMinutes >= end) {
    return "completed";
  }

  if (currentMinutes >= start && currentMinutes < end) {
    return "ongoing";
  }

  return "upcoming";
}

export default function TodaysClasses({
  entries,
  courses,
}: TodaysClassesProps) {
  const [currentTime, setCurrentTime] = useState(() => new Date());

  useEffect(() => {
    const interval = window.setInterval(() => {
      setCurrentTime(new Date());
    }, 30_000);

    return () => {
      window.clearInterval(interval);
    };
  }, []);

  const today = currentTime.getDay();

  const currentMinutes =
    currentTime.getHours() * 60 + currentTime.getMinutes();

  const todaysEntries = useMemo(() => {
    return entries
      .filter((entry) => entry.day_of_week === today)
      .sort((a, b) => {
        return timeToMinutes(a.start_time) - timeToMinutes(b.start_time);
      });
  }, [entries, today]);

  const dayName = DAY_NAMES[today] ?? "Today";

  return (
    <Card padding="none" className="overflow-hidden">
      <CardHeader className="border-b border-border px-5 py-4 sm:items-center sm:px-6">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border bg-surface-muted text-foreground">
            <BookOpenIcon className="h-4 w-4" />
          </div>

          <div>
            <CardTitle>Today&apos;s Classes</CardTitle>
            <p className="text-xs font-medium text-muted">{dayName}</p>
          </div>
        </div>

        <Link
          href="/semester"
          className="inline-flex min-h-9 w-fit items-center justify-center gap-1.5 rounded-xl border border-border-strong bg-surface px-3.5 py-2 text-xs font-medium text-foreground transition hover:bg-surface-muted"
        >
          <span>View full timetable</span>
          <ArrowRightIcon className="h-3.5 w-3.5" />
        </Link>
      </CardHeader>

      <div className="p-5 sm:p-6">
        {todaysEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-surface-muted/50 px-5 py-8 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-surface text-muted-strong">
              <CalendarIcon className="h-5 w-5" />
            </div>

            <h3 className="mt-3 text-sm font-semibold text-foreground">
              No classes today
            </h3>

            <p className="mt-1 text-sm text-muted">
              You have no classes scheduled for {dayName}.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {todaysEntries.map((entry) => {
              const course = courses.find(
                (item) => item.id === entry.course_id
              );

              const status = getStatus(entry, currentMinutes);

              return (
                <div
                  key={entry.id}
                  className={`relative overflow-hidden rounded-xl border p-4 transition ${
                    status === "ongoing"
                      ? "border-indigo-500/30 bg-indigo-500/5"
                      : status === "completed"
                        ? "border-border bg-surface-muted/40 opacity-75"
                        : "border-border bg-surface hover:border-border-strong"
                  }`}
                >
                  {status === "ongoing" && (
                    <div
                      className="absolute inset-y-0 left-0 w-1 bg-accent"
                      aria-hidden="true"
                    />
                  )}

                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
                    {/* TIME */}
                    <div className="shrink-0 sm:w-28">
                      <div className="text-sm font-semibold text-foreground">
                        {formatTime(entry.start_time)}
                      </div>

                      <div className="mt-0.5 text-xs text-muted">
                        {formatTime(entry.end_time)}
                      </div>
                    </div>

                    {/* COURSE */}
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3
                          className={`text-sm font-semibold sm:text-base ${
                            status === "completed"
                              ? "text-muted-strong"
                              : "text-foreground"
                          }`}
                        >
                          {course?.name ?? "Unknown Course"}
                        </h3>

                        <StatusBadge
                          variant={status}
                          label={
                            status === "ongoing"
                              ? "Ongoing"
                              : status === "completed"
                                ? "Completed"
                                : "Upcoming"
                          }
                          size="sm"
                        />
                      </div>

                      {course?.code && (
                        <p className="mt-1 text-xs font-medium text-muted">
                          <span className="font-mono text-muted-strong">
                            {course.code}
                          </span>
                          {course.instructor ? ` · ${course.instructor}` : ""}
                        </p>
                      )}

                      {entry.venue && (
                        <p className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-muted-strong">
                          <MapPinIcon className="h-3.5 w-3.5 shrink-0 text-muted" />
                          <span className="break-words">{entry.venue}</span>
                        </p>
                      )}

                      {entry.notes && (
                        <p className="mt-1.5 break-words text-xs leading-5 text-muted">
                          {entry.notes}
                        </p>
                      )}
                    </div>

                    {/* RANGE */}
                    <div className="hidden shrink-0 items-center gap-1.5 text-right text-xs font-medium text-muted-strong sm:flex">
                      <ClockIcon className="h-3.5 w-3.5 text-muted" />
                      <span>
                        {formatTimeRange(entry.start_time, entry.end_time)}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
