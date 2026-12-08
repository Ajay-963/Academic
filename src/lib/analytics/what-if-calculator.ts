export type WhatIfCalculatorInput = {
  classesConducted: string;
  classesAttended: string;
  targetPercentage: string;
};

export type WhatIfFieldErrors = {
  classesConducted: string | null;
  classesAttended: string | null;
  targetPercentage: string | null;
  general: string | null;
};

export type WhatIfCalculationMetrics = {
  classesConducted: number;
  classesAttended: number;
  targetPercentage: number;
  hypotheticalAttendancePercentage: number;
  percentageDifferenceFromTarget: number;
  targetAchieved: boolean;
  /**
   * Additional attended classes needed to reach `targetPercentage`.
   * Zero if already achieved; null if `targetPercentage === 100` and attendance < 100%.
   */
  additionalClassesNeeded: number | null;
  targetUnreachable: boolean;
  /**
   * Maximum additional consecutive absences tolerable without dropping below target.
   * Zero if target is not currently achieved.
   */
  skippableClassesWithoutDropping: number;
};

export type WhatIfCalculationResult =
  | {
      status: "incomplete";
      isReady: false;
      errors: WhatIfFieldErrors;
      metrics: null;
    }
  | {
      status: "invalid";
      isReady: false;
      errors: WhatIfFieldErrors;
      metrics: null;
    }
  | {
      status: "valid";
      isReady: true;
      errors: WhatIfFieldErrors;
      metrics: WhatIfCalculationMetrics;
    };

const STRICT_NON_NEGATIVE_INTEGER_PATTERN = /^\d+$/;
const STRICT_DECIMAL_PATTERN = /^(?:\d+(?:\.\d+)?|\.\d+)$/;

type ParsedScaledDecimal = {
  value: number;
  scaledInt: bigint;
  scale: bigint;
};

function parsePositiveIntegerField(
  raw: string,
  fieldLabel: string
): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { value: null, error: null };
  }

  if (!STRICT_NON_NEGATIVE_INTEGER_PATTERN.test(trimmed)) {
    return {
      value: null,
      error: `${fieldLabel} must be a whole non-negative integer.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed)) {
    return {
      value: null,
      error: `${fieldLabel} exceeds JavaScript's safe integer range.`,
    };
  }

  if (parsed < 1) {
    return {
      value: null,
      error: `${fieldLabel} must be at least 1.`,
    };
  }

  return { value: parsed, error: null };
}

function parseNonNegativeIntegerField(
  raw: string,
  fieldLabel: string
): { value: number | null; error: string | null } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { value: null, error: null };
  }

  if (!STRICT_NON_NEGATIVE_INTEGER_PATTERN.test(trimmed)) {
    return {
      value: null,
      error: `${fieldLabel} must be a whole non-negative integer.`,
    };
  }

  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) {
    return {
      value: null,
      error: `${fieldLabel} must be a valid safe non-negative integer.`,
    };
  }

  return { value: parsed, error: null };
}

function parseTargetPercentage(raw: string): {
  parsed: ParsedScaledDecimal | null;
  error: string | null;
} {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return { parsed: null, error: null };
  }

  if (!STRICT_DECIMAL_PATTERN.test(trimmed)) {
    return {
      parsed: null,
      error: "Target percentage must be a valid number between 0 and 100.",
    };
  }

  const value = Number(trimmed);
  if (!Number.isFinite(value) || value <= 0 || value > 100) {
    return {
      parsed: null,
      error:
        "Target percentage must be strictly greater than 0 and at most 100.",
    };
  }

  const [wholePartRaw, fracPartRaw = ""] = trimmed.split(".");
  const wholePart = wholePartRaw.length > 0 ? wholePartRaw : "0";
  const trimmedFrac = fracPartRaw.replace(/0+$/, "");
  const digits = `${wholePart}${trimmedFrac}`.replace(/^0+/, "") || "0";

  if (trimmedFrac.length > 12) {
    return {
      parsed: null,
      error: "Target percentage supports up to 12 decimal places.",
    };
  }

  const scale = BigInt(10) ** BigInt(trimmedFrac.length);
  const scaledInt = BigInt(digits);

  if (scaledInt <= BigInt(0) || scaledInt > BigInt(100) * scale) {
    return {
      parsed: null,
      error:
        "Target percentage must be strictly greater than 0 and at most 100.",
    };
  }

  return {
    parsed: { value, scaledInt, scale },
    error: null,
  };
}

/**
 * Computes pure hypothetical attendance metrics using exact rational/BigInt
 * cross-products so IEEE-754 float quirks (e.g. `(29 / 100) * 100 === 28.999999999999996`)
 * never misclassify exact boundaries.
 */
export function calculateWhatIfAttendance(
  input: WhatIfCalculatorInput
): WhatIfCalculationResult {
  const conductedParsed = parsePositiveIntegerField(
    input.classesConducted,
    "Classes conducted"
  );
  const attendedParsed = parseNonNegativeIntegerField(
    input.classesAttended,
    "Classes attended"
  );
  const targetParsed = parseTargetPercentage(input.targetPercentage);

  const errors: WhatIfFieldErrors = {
    classesConducted: conductedParsed.error,
    classesAttended: attendedParsed.error,
    targetPercentage: targetParsed.error,
    general: null,
  };

  if (
    conductedParsed.value !== null &&
    attendedParsed.value !== null &&
    attendedParsed.value > conductedParsed.value
  ) {
    errors.classesAttended =
      "Classes attended cannot exceed classes conducted.";
  }

  const hasErrors =
    errors.classesConducted !== null ||
    errors.classesAttended !== null ||
    errors.targetPercentage !== null ||
    errors.general !== null;

  if (hasErrors) {
    return {
      status: "invalid",
      isReady: false,
      errors,
      metrics: null,
    };
  }

  if (
    conductedParsed.value === null ||
    attendedParsed.value === null ||
    targetParsed.parsed === null
  ) {
    return {
      status: "incomplete",
      isReady: false,
      errors,
      metrics: null,
    };
  }

  const C = conductedParsed.value;
  const A = attendedParsed.value;
  const { value: T, scaledInt: tScaled, scale: tScale } = targetParsed.parsed;

  const bigC = BigInt(C);
  const bigA = BigInt(A);
  const big100 = BigInt(100);
  const scaled100 = big100 * tScale;

  // Exact integer comparison for (A / C) * 100 >= T  <=>  100 * A * tScale >= tScaled * C
  const attendedNumerator = big100 * bigA * tScale;
  const targetNumerator = tScaled * bigC;
  const surplusNumerator = attendedNumerator - targetNumerator;
  const targetAchieved = surplusNumerator >= BigInt(0);

  // Avoid IEEE-754 (29/100)*100 = 28.999999999999996 when 100*A is evenly divisible by C.
  const exactIntPct = (big100 * bigA) % bigC === BigInt(0);
  const hypotheticalAttendancePercentage = exactIntPct
    ? Number((big100 * bigA) / bigC)
    : (A / C) * 100;

  const percentageDifferenceFromTarget =
    surplusNumerator === BigInt(0)
      ? 0
      : hypotheticalAttendancePercentage - T;

  let additionalClassesNeeded: number | null = 0;
  let targetUnreachable = false;
  let skippableClassesWithoutDropping = 0;

  if (!targetAchieved) {
    if (tScaled === scaled100) {
      // Target is 100% and A < C: cannot reach 100% strictly from additional future classes.
      additionalClassesNeeded = null;
      targetUnreachable = true;
    } else {
      const deficitNumerator = -surplusNumerator;
      const denom = scaled100 - tScaled;
      const neededBig = (deficitNumerator + denom - BigInt(1)) / denom;
      const neededNum = Number(neededBig);

      if (!Number.isSafeInteger(neededNum)) {
        return {
          status: "invalid",
          isReady: false,
          errors: {
            ...errors,
            general:
              "Required additional classes exceed JavaScript safe integer precision.",
          },
          metrics: null,
        };
      }
      additionalClassesNeeded = neededNum;
    }
  } else {
    const skippableBig = surplusNumerator / tScaled;
    const skippableNum = Number(skippableBig);

    if (!Number.isSafeInteger(skippableNum)) {
      return {
        status: "invalid",
        isReady: false,
        errors: {
          ...errors,
          general:
            "Calculated skippable classes exceed JavaScript safe integer precision.",
        },
        metrics: null,
      };
    }
    skippableClassesWithoutDropping = skippableNum;
  }

  return {
    status: "valid",
    isReady: true,
    errors,
    metrics: {
      classesConducted: C,
      classesAttended: A,
      targetPercentage: T,
      hypotheticalAttendancePercentage,
      percentageDifferenceFromTarget,
      targetAchieved,
      additionalClassesNeeded,
      targetUnreachable,
      skippableClassesWithoutDropping,
    },
  };
}
