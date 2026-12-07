export type YearOption = {
  value: number;
  label: string;
};

export const CURRENT_YEAR_OPTIONS: readonly YearOption[] = [
  { value: 1, label: "First Year" },
  { value: 2, label: "Second Year" },
  { value: 3, label: "Third Year" },
  { value: 4, label: "Fourth Year" },
  { value: 5, label: "Fifth Year" },
  { value: 6, label: "Sixth Year" },
  { value: 7, label: "Seventh Year" },
  { value: 8, label: "Eighth Year" },
  { value: 9, label: "Ninth Year" },
  { value: 10, label: "Tenth Year" },
];

export const MIN_ACADEMIC_YEAR = 1900;
export const MAX_ACADEMIC_YEAR = 2100;
export const MIN_STUDY_YEAR = 1;
export const MAX_STUDY_YEAR = 10;

export function formatStudyYear(value: number | null | undefined): string {
  if (value === null || value === undefined) {
    return "Not set";
  }

  const match = CURRENT_YEAR_OPTIONS.find((option) => option.value === value);
  if (match) {
    return match.label;
  }

  return `Year ${value}`;
}

export function getProgramDurationYears(
  admissionYear: number | null | undefined,
  expectedGraduationYear: number | null | undefined
): number | null {
  if (
    admissionYear === null ||
    admissionYear === undefined ||
    expectedGraduationYear === null ||
    expectedGraduationYear === undefined
  ) {
    return null;
  }

  if (
    !Number.isInteger(admissionYear) ||
    !Number.isInteger(expectedGraduationYear) ||
    expectedGraduationYear <= admissionYear
  ) {
    return null;
  }

  return expectedGraduationYear - admissionYear;
}

export function parseStrictYearInteger(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) {
    return null;
  }

  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : null;
}

export function getDynamicGraduationMinYear(admissionYearRaw: string): number {
  const parsedAdmission = parseStrictYearInteger(admissionYearRaw);
  if (
    parsedAdmission !== null &&
    parsedAdmission >= MIN_ACADEMIC_YEAR &&
    parsedAdmission <= MAX_ACADEMIC_YEAR
  ) {
    return parsedAdmission;
  }

  return MIN_ACADEMIC_YEAR;
}

export type AcademicTimelineInput = {
  currentYear: string;
  admissionYear: string;
  expectedGraduationYear: string;
};

type TimelineValidationResult =
  | {
      ok: true;
      data: {
        current_year: number;
        admission_year: number;
        expected_graduation_year: number;
        program_duration: number;
      };
    }
  | { ok: false; error: string };

export function validateAcademicTimeline(
  input: AcademicTimelineInput
): TimelineValidationResult {
  const admissionTrimmed = input.admissionYear.trim();
  const graduationTrimmed = input.expectedGraduationYear.trim();
  const currentTrimmed = input.currentYear.trim();

  if (!currentTrimmed) {
    return {
      ok: false,
      error:
        "Please select your current year of study (First through Tenth Year).",
    };
  }

  const currentYear = parseStrictYearInteger(currentTrimmed);
  if (
    currentYear === null ||
    currentYear < MIN_STUDY_YEAR ||
    currentYear > MAX_STUDY_YEAR
  ) {
    return {
      ok: false,
      error:
        "Please select a valid current year of study (First through Tenth Year).",
    };
  }

  if (!admissionTrimmed) {
    return {
      ok: false,
      error: `Admission year is required (${MIN_ACADEMIC_YEAR}–${MAX_ACADEMIC_YEAR}).`,
    };
  }

  const admissionYear = parseStrictYearInteger(admissionTrimmed);
  if (
    admissionYear === null ||
    admissionYear < MIN_ACADEMIC_YEAR ||
    admissionYear > MAX_ACADEMIC_YEAR
  ) {
    return {
      ok: false,
      error: `Admission year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`,
    };
  }

  if (!graduationTrimmed) {
    return {
      ok: false,
      error: `Expected graduation year is required (${MIN_ACADEMIC_YEAR}–${MAX_ACADEMIC_YEAR}).`,
    };
  }

  const expectedGraduationYear = parseStrictYearInteger(graduationTrimmed);
  if (
    expectedGraduationYear === null ||
    expectedGraduationYear < MIN_ACADEMIC_YEAR ||
    expectedGraduationYear > MAX_ACADEMIC_YEAR
  ) {
    return {
      ok: false,
      error: `Expected graduation year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`,
    };
  }

  if (expectedGraduationYear <= admissionYear) {
    return {
      ok: false,
      error: "Expected graduation year must be later than admission year.",
    };
  }

  const programDuration = expectedGraduationYear - admissionYear;
  if (currentYear < 1 || currentYear > programDuration) {
    return {
      ok: false,
      error: `Your selected current year (${formatStudyYear(
        currentYear
      )}) exceeds the ${programDuration}-year duration of your program (${admissionYear}–${expectedGraduationYear}). Please check your admission year, graduation year, or current year of study.`,
    };
  }

  return {
    ok: true,
    data: {
      current_year: currentYear,
      admission_year: admissionYear,
      expected_graduation_year: expectedGraduationYear,
      program_duration: programDuration,
    },
  };
}

/**
 * Returns a live inline error message for academic year inputs without
 * prematurely failing while the user is still typing a 4-digit year, unless
 * form submission has already been attempted.
 */
export function getInlineAcademicTimelineError(
  input: AcademicTimelineInput,
  showEmptyErrors = false
): string | null {
  if (showEmptyErrors) {
    const strict = validateAcademicTimeline(input);
    return strict.ok ? null : strict.error;
  }

  const admissionTrimmed = input.admissionYear.trim();
  const graduationTrimmed = input.expectedGraduationYear.trim();
  const currentTrimmed = input.currentYear.trim();

  if (admissionTrimmed) {
    if (!/^\d+$/.test(admissionTrimmed)) {
      return `Admission year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`;
    }
    if (admissionTrimmed.length >= 4) {
      const parsedAdmission = parseStrictYearInteger(admissionTrimmed);
      if (
        parsedAdmission === null ||
        parsedAdmission < MIN_ACADEMIC_YEAR ||
        parsedAdmission > MAX_ACADEMIC_YEAR
      ) {
        return `Admission year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`;
      }
    }
  }

  if (graduationTrimmed) {
    if (!/^\d+$/.test(graduationTrimmed)) {
      return `Expected graduation year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`;
    }
    if (graduationTrimmed.length >= 4) {
      const parsedGraduation = parseStrictYearInteger(graduationTrimmed);
      if (
        parsedGraduation === null ||
        parsedGraduation < MIN_ACADEMIC_YEAR ||
        parsedGraduation > MAX_ACADEMIC_YEAR
      ) {
        return `Expected graduation year must be a whole number between ${MIN_ACADEMIC_YEAR} and ${MAX_ACADEMIC_YEAR}.`;
      }
    }
  }

  if (admissionTrimmed.length >= 4 && graduationTrimmed.length >= 4) {
    const admissionYear = parseStrictYearInteger(admissionTrimmed);
    const expectedGraduationYear = parseStrictYearInteger(graduationTrimmed);

    if (
      admissionYear !== null &&
      expectedGraduationYear !== null &&
      admissionYear >= MIN_ACADEMIC_YEAR &&
      admissionYear <= MAX_ACADEMIC_YEAR &&
      expectedGraduationYear >= MIN_ACADEMIC_YEAR &&
      expectedGraduationYear <= MAX_ACADEMIC_YEAR
    ) {
      if (expectedGraduationYear <= admissionYear) {
        return "Expected graduation year must be later than admission year.";
      }

      if (currentTrimmed) {
        const currentYear = parseStrictYearInteger(currentTrimmed);
        const programDuration = expectedGraduationYear - admissionYear;
        if (currentYear !== null && currentYear > programDuration) {
          return `Your selected current year (${formatStudyYear(
            currentYear
          )}) exceeds the ${programDuration}-year duration of your program (${admissionYear}–${expectedGraduationYear}). Please check your admission year, graduation year, or current year of study.`;
        }
      }
    }
  }

  return null;
}

export type StudentProfileFormInput = {
  fullName: string;
  collegeName: string;
  program: string;
  department: string;
  currentYear: string;
  admissionYear: string;
  expectedGraduationYear: string;
};

export type ValidatedStudentProfile = {
  full_name: string;
  college_name: string | null;
  program: string;
  department: string;
  current_year: number;
  admission_year: number;
  expected_graduation_year: number;
};

type ValidationResult =
  | { ok: true; data: ValidatedStudentProfile }
  | { ok: false; error: string };

export function validateStudentProfileInput(
  input: StudentProfileFormInput
): ValidationResult {
  const fullName = input.fullName.trim();
  const collegeName = input.collegeName.trim();
  const program = input.program.trim();
  const department = input.department.trim();

  if (!fullName) {
    return { ok: false, error: "Full name is required." };
  }

  if (fullName.length > 100) {
    return { ok: false, error: "Full name must be 100 characters or fewer." };
  }

  if (collegeName.length > 150) {
    return {
      ok: false,
      error: "College or university name must be 150 characters or fewer.",
    };
  }

  if (!program) {
    return { ok: false, error: "Program / degree is required." };
  }

  if (program.length > 100) {
    return {
      ok: false,
      error: "Program / degree must be 100 characters or fewer.",
    };
  }

  if (!department) {
    return { ok: false, error: "Department / branch is required." };
  }

  if (department.length > 150) {
    return {
      ok: false,
      error: "Department / branch must be 150 characters or fewer.",
    };
  }

  const timeline = validateAcademicTimeline({
    currentYear: input.currentYear,
    admissionYear: input.admissionYear,
    expectedGraduationYear: input.expectedGraduationYear,
  });

  if (!timeline.ok) {
    return timeline;
  }

  return {
    ok: true,
    data: {
      full_name: fullName,
      college_name: collegeName || null,
      program,
      department,
      current_year: timeline.data.current_year,
      admission_year: timeline.data.admission_year,
      expected_graduation_year: timeline.data.expected_graduation_year,
    },
  };
}
