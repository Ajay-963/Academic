"use client";

import AlertBanner from "@/app/components/ui/AlertBanner";
import { Card, CardHeader, CardTitle } from "@/app/components/ui/Card";
import {
  AlertTriangleIcon,
  CalendarIcon,
  ClockIcon,
  MapPinIcon,
  TrashIcon,
} from "@/app/components/ui/Icons";
import StatusBadge from "@/app/components/ui/StatusBadge";
import { useMemo, useState } from "react";

import {
  findScheduleConflicts,
  formatScheduleTimeRange,
  type TimetableConflictItem,
} from "./timetable-conflicts";
import type { TimetableEntry } from "./timetable-types";

type Course = {
  id: string;
  name: string;
  code: string;
};

export type TimetableDaySchedule = {
  clientId?: string;
  day: number;
  startTime: string;
  endTime: string;
  venue: string;
};

type TimetableFormProps = {
  courses: Course[];
  existingEntries?: TimetableEntry[];
  onSubmit: (
    courseId: string,
    schedules: TimetableDaySchedule[],
    notes: string
  ) => Promise<boolean>;
  onCancel: () => void;
  initialEntry?: TimetableEntry | null;
  unresolvedSaveLocked?: boolean;
};

const DAYS = [
  { value: 1, label: "Monday" },
  { value: 2, label: "Tuesday" },
  { value: 3, label: "Wednesday" },
  { value: 4, label: "Thursday" },
  { value: 5, label: "Friday" },
  { value: 6, label: "Saturday" },
];

const DEFAULT_START_TIME = "09:00";
const DEFAULT_END_TIME = "10:00";

function createScheduleClientId(): string {
  const webCrypto = globalThis.crypto;
  if (webCrypto && typeof webCrypto.randomUUID === "function") {
    return webCrypto.randomUUID();
  }

  if (webCrypto && typeof webCrypto.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    webCrypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }

  throw new Error("Secure random UUID generation is unavailable.");
}

function getTimeValue(value: string | null | undefined) {
  return value ? value.slice(0, 5) : "";
}

function getInitialSchedule(
  entry: TimetableEntry | null
): TimetableDaySchedule[] {
  if (!entry) {
    return [];
  }

  return [
    {
      clientId: entry.id,
      day: entry.day_of_week,
      startTime: getTimeValue(entry.start_time),
      endTime: getTimeValue(entry.end_time),
      venue: entry.venue ?? "",
    },
  ];
}

export default function TimetableForm({
  courses,
  existingEntries = [],
  onSubmit,
  onCancel,
  initialEntry = null,
  unresolvedSaveLocked = false,
}: TimetableFormProps) {
  const isEditing = Boolean(initialEntry);

  const [courseId, setCourseId] = useState(initialEntry?.course_id ?? "");

  const [schedules, setSchedules] = useState<TimetableDaySchedule[]>(() =>
    getInitialSchedule(initialEntry)
  );

  const [notes, setNotes] = useState(initialEntry?.notes ?? "");

  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [pendingConflicts, setPendingConflicts] = useState<
    TimetableConflictItem[]
  >([]);

  const selectedDays = useMemo(
    () => schedules.map((schedule) => schedule.day),
    [schedules]
  );

  function addDay(day: number) {
    setSchedules((current) => [
      ...current,
      {
        clientId: createScheduleClientId(),
        day,
        startTime: DEFAULT_START_TIME,
        endTime: DEFAULT_END_TIME,
        venue: "",
      },
    ]);
  }

  function removeDay(day: number) {
    if (saving || unresolvedSaveLocked) {
      return;
    }

    setFormError("");
    setPendingConflicts([]);
    setSchedules((current) =>
      current.filter((schedule) => schedule.day !== day)
    );
  }

  function toggleDay(day: number) {
    if (saving || unresolvedSaveLocked) {
      return;
    }

    setFormError("");
    setPendingConflicts([]);
    if (selectedDays.includes(day)) {
      removeDay(day);
    } else {
      addDay(day);
    }
  }

  function updateSchedule(
    day: number,
    field: "startTime" | "endTime" | "venue",
    value: string
  ) {
    if (saving || unresolvedSaveLocked) {
      return;
    }

    setFormError("");
    setPendingConflicts([]);
    setSchedules((current) =>
      current.map((schedule) =>
        schedule.day === day
          ? {
              ...schedule,
              [field]: value,
            }
          : schedule
      )
    );
  }

  function copyTimeToAllDays() {
    if (saving || unresolvedSaveLocked || schedules.length < 2) {
      return;
    }

    setFormError("");
    setPendingConflicts([]);
    const first = schedules[0];

    setSchedules((current) =>
      current.map((schedule) => ({
        ...schedule,
        startTime: first.startTime,
        endTime: first.endTime,
      }))
    );
  }

  async function executeSave() {
    if (saving) {
      return;
    }

    setSaving(true);

    try {
      const success = await onSubmit(courseId, schedules, notes);

      if (success) {
        setPendingConflicts([]);
        if (!isEditing) {
          setCourseId("");
          setSchedules([]);
          setNotes("");
        }

        onCancel();
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (saving) {
      return;
    }

    if (unresolvedSaveLocked) {
      await executeSave();
      return;
    }

    setFormError("");

    if (!courseId) {
      setFormError("Please select a course.");
      return;
    }

    if (schedules.length === 0) {
      setFormError("Please select at least one day.");
      return;
    }

    for (const schedule of schedules) {
      const dayLabel =
        DAYS.find((item) => item.value === schedule.day)?.label ??
        "the selected day";

      if (!schedule.startTime || !schedule.endTime) {
        setFormError(`Please enter start and end times for ${dayLabel}.`);
        return;
      }

      if (schedule.endTime <= schedule.startTime) {
        setFormError(
          `End time must be later than start time for ${dayLabel}.`
        );
        return;
      }
    }

    const detectedConflicts = findScheduleConflicts({
      candidateSchedules: schedules,
      existingEntries,
      courses,
      excludeEntryId: initialEntry?.id ?? null,
    });

    if (detectedConflicts.length > 0) {
      setPendingConflicts(detectedConflicts);
      return;
    }

    setPendingConflicts([]);
    await executeSave();
  }

  return (
    <Card variant="muted" padding="md" className="mt-6">
      <CardHeader className="mb-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-foreground">
            <CalendarIcon className="h-5 w-5" />
          </div>

          <div>
            <CardTitle>
              {isEditing ? "Edit Timetable Class" : "Add Class to Timetable"}
            </CardTitle>
            <p className="mt-1 text-sm text-muted">
              {isEditing
                ? "Update this timetable entry."
                : "Select one or more days. Each selected day can have its own time and venue."}
            </p>
          </div>
        </div>

        {isEditing && (
          <StatusBadge variant="ongoing" label="Editing" size="sm" />
        )}
      </CardHeader>

      <form onSubmit={handleSubmit} className="space-y-5">
        {/* COURSE */}
        <div>
          <label
            htmlFor="timetable-course"
            className="mb-1.5 block text-sm font-medium text-foreground"
          >
            Course
          </label>

          <select
            id="timetable-course"
            value={courseId}
            onChange={(event) => {
              setCourseId(event.target.value);
              setFormError("");
              setPendingConflicts([]);
            }}
            disabled={saving || unresolvedSaveLocked}
            required
            className="min-h-11 w-full rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground transition focus:border-accent"
          >
            <option value="">Select a course</option>

            {courses.map((course) => (
              <option key={course.id} value={course.id}>
                {course.code} — {course.name}
              </option>
            ))}
          </select>
        </div>

        {/* DAYS */}
        <div>
          <span className="mb-2 block text-sm font-medium text-foreground">
            Day(s)
          </span>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {DAYS.map((day) => {
              const selected = selectedDays.includes(day.value);

              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={selected}
                  disabled={saving || unresolvedSaveLocked}
                  onClick={() => toggleDay(day.value)}
                  className={`min-h-10 rounded-xl border px-3 py-2 text-sm font-medium transition ${
                    selected
                      ? "border-brand bg-brand text-brand-foreground shadow-xs"
                      : "border-border-strong bg-surface text-foreground hover:bg-surface-muted"
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>

          <p className="mt-2 text-xs text-muted">
            You can use the same time on every day or set a different time for
            each day.
          </p>
        </div>

        {/* PER-DAY SCHEDULES */}
        {schedules.length > 0 && (
          <div className="rounded-2xl border border-border bg-surface p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
                  <ClockIcon className="h-4 w-4 text-muted" />
                  <span>Class Times</span>
                </h4>

                <p className="mt-1 text-xs text-muted">
                  Set the time independently for each selected day.
                </p>
              </div>

              {schedules.length > 1 && (
                <button
                  type="button"
                  disabled={saving || unresolvedSaveLocked}
                  onClick={copyTimeToAllDays}
                  className="inline-flex min-h-9 w-fit items-center justify-center rounded-xl border border-border-strong bg-surface px-3 py-1.5 text-xs font-medium text-foreground transition hover:bg-surface-muted"
                >
                  Copy first time to all
                </button>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {schedules.map((schedule) => {
                const day = DAYS.find((item) => item.value === schedule.day);

                return (
                  <div
                    key={schedule.day}
                    className="rounded-xl border border-border bg-surface-muted/50 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <h5 className="text-sm font-semibold text-foreground">
                        {day?.label ?? "Selected day"}
                      </h5>

                      <button
                        type="button"
                        onClick={() => removeDay(schedule.day)}
                        disabled={saving || unresolvedSaveLocked || schedules.length === 1}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-red-600 transition hover:bg-red-500/10 disabled:cursor-not-allowed disabled:opacity-40 dark:text-red-400"
                      >
                        <TrashIcon className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`start-${schedule.day}`}
                          className="mb-1.5 block text-xs font-medium text-muted-strong"
                        >
                          Start time
                        </label>

                        <input
                          id={`start-${schedule.day}`}
                          type="time"
                          value={schedule.startTime}
                          onChange={(event) =>
                            updateSchedule(
                              schedule.day,
                              "startTime",
                              event.target.value
                            )
                          }
                          disabled={saving || unresolvedSaveLocked}
                          required
                          className="min-h-10 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-foreground transition focus:border-accent"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor={`end-${schedule.day}`}
                          className="mb-1.5 block text-xs font-medium text-muted-strong"
                        >
                          End time
                        </label>

                        <input
                          id={`end-${schedule.day}`}
                          type="time"
                          value={schedule.endTime}
                          onChange={(event) =>
                            updateSchedule(
                              schedule.day,
                              "endTime",
                              event.target.value
                            )
                          }
                          disabled={saving || unresolvedSaveLocked}
                          required
                          className="min-h-10 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-foreground transition focus:border-accent"
                        />
                      </div>
                    </div>

                    <div className="mt-3">
                      <label
                        htmlFor={`venue-${schedule.day}`}
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-muted-strong"
                      >
                        <MapPinIcon className="h-3.5 w-3.5 text-muted" />
                        <span>Venue / Classroom</span>
                      </label>

                      <input
                        id={`venue-${schedule.day}`}
                        type="text"
                        value={schedule.venue}
                        onChange={(event) =>
                          updateSchedule(
                            schedule.day,
                            "venue",
                            event.target.value
                          )
                        }
                        disabled={saving || unresolvedSaveLocked}
                        placeholder="e.g. LHC-204"
                        className="min-h-10 w-full rounded-xl border border-border-strong bg-surface px-3 py-2 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* NOTES */}
        <div>
          <label
            htmlFor="timetable-notes"
            className="mb-1.5 block text-sm font-medium text-foreground"
          >
            Additional information{" "}
            <span className="font-normal text-muted">(optional)</span>
          </label>

          <textarea
            id="timetable-notes"
            value={notes}
            onChange={(event) => {
              if (!unresolvedSaveLocked) {
                setNotes(event.target.value);
              }
            }}
            disabled={saving || unresolvedSaveLocked}
            rows={3}
            placeholder="Optional notes"
            className="w-full resize-none rounded-xl border border-border-strong bg-surface px-3.5 py-2.5 text-sm text-foreground placeholder:text-muted transition focus:border-accent"
          />
        </div>

        {unresolvedSaveLocked && (
          <AlertBanner variant="warning" title="Unresolved save pending">
            Your previous save could not be confirmed by the server. Schedule
            edits, day removal, and closing are locked so your recovery IDs are
            preserved until reconciled.
          </AlertBanner>
        )}

        {formError && <AlertBanner variant="error">{formError}</AlertBanner>}

        {pendingConflicts.length > 0 && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 sm:p-5"
          >
            <div className="flex items-start gap-3">
              <AlertTriangleIcon className="mt-0.5 h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div className="min-w-0 flex-1">
                <h4 className="text-sm font-semibold text-foreground">
                  Schedule conflict detected
                </h4>
                <p className="mt-1 text-sm text-muted-strong">
                  This class overlaps with the following scheduled class(es):
                </p>

                <ul className="mt-3 space-y-2">
                  {pendingConflicts.map((conflict) => (
                    <li
                      key={`${conflict.day}-${conflict.conflictingEntry.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-surface px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-mono font-semibold text-foreground">
                          {conflict.courseCode}
                        </span>{" "}
                        <span className="font-medium text-muted-strong">
                          ({conflict.courseName})
                        </span>
                      </div>
                      <div className="shrink-0 font-medium text-amber-700 dark:text-amber-300">
                        {conflict.dayLabel} ·{" "}
                        {formatScheduleTimeRange(
                          conflict.startTime,
                          conflict.endTime
                        )}
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => setPendingConflicts([])}
                    disabled={saving || unresolvedSaveLocked}
                    className="inline-flex min-h-10 items-center justify-center rounded-xl border border-border-strong bg-surface px-4 py-2 text-xs font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm"
                  >
                    Go back / Review schedule
                  </button>

                  <button
                    type="button"
                    onClick={() => void executeSave()}
                    disabled={saving}
                    className="inline-flex min-h-10 items-center justify-center rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50 sm:text-sm dark:bg-amber-500 dark:text-slate-950 dark:hover:bg-amber-400"
                  >
                    {saving
                      ? unresolvedSaveLocked
                        ? "Reconciling..."
                        : "Saving..."
                      : unresolvedSaveLocked
                        ? "Retry / Reconcile save"
                        : "Save anyway"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ACTIONS */}
        <div className="flex flex-col-reverse gap-2.5 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => {
              if (!unresolvedSaveLocked) {
                onCancel();
              }
            }}
            disabled={saving || unresolvedSaveLocked}
            className="inline-flex min-h-11 items-center justify-center rounded-xl border border-border-strong bg-surface px-5 py-2.5 text-sm font-medium text-foreground transition hover:bg-surface-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            Cancel
          </button>

          {pendingConflicts.length === 0 && (
            <button
              type="submit"
              disabled={saving || schedules.length === 0}
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-brand px-5 py-2.5 text-sm font-semibold text-brand-foreground shadow-xs transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {saving
                ? unresolvedSaveLocked
                  ? "Reconciling..."
                  : isEditing
                    ? "Saving..."
                    : "Adding..."
                : unresolvedSaveLocked
                  ? "Retry / Reconcile save"
                  : isEditing
                    ? "Save changes"
                    : "Add to timetable"}
            </button>
          )}
        </div>
      </form>
    </Card>
  );
}
