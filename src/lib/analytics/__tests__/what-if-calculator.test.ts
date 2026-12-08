import { describe, expect, it } from "vitest";
import { calculateWhatIfAttendance } from "../what-if-calculator";

describe("what-if-calculator", () => {
  it("treats empty inputs as incomplete without errors", () => {
    const emptyAll = calculateWhatIfAttendance({
      classesConducted: "",
      classesAttended: "",
      targetPercentage: "",
    });
    expect(emptyAll.status).toBe("incomplete");
    expect(emptyAll.isReady).toBe(false);
    expect(emptyAll.metrics).toBeNull();

    const partial = calculateWhatIfAttendance({
      classesConducted: "20",
      classesAttended: "",
      targetPercentage: "75",
    });
    expect(partial.status).toBe("incomplete");
  });

  it("rejects zero, negative, fractional, and non-numeric class counts without silent coercion", () => {
    const zeroConducted = calculateWhatIfAttendance({
      classesConducted: "0",
      classesAttended: "0",
      targetPercentage: "75",
    });
    expect(zeroConducted.status).toBe("invalid");
    expect(zeroConducted.errors.classesConducted).toContain("at least 1");

    const negativeAttended = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "-1",
      targetPercentage: "75",
    });
    expect(negativeAttended.status).toBe("invalid");
    expect(negativeAttended.errors.classesAttended).not.toBeNull();

    const fractionalConducted = calculateWhatIfAttendance({
      classesConducted: "10.5",
      classesAttended: "8",
      targetPercentage: "75",
    });
    expect(fractionalConducted.status).toBe("invalid");
    expect(fractionalConducted.errors.classesConducted).not.toBeNull();

    const nonNumericGarbage = calculateWhatIfAttendance({
      classesConducted: "10abc",
      classesAttended: "5",
      targetPercentage: "75",
    });
    expect(nonNumericGarbage.status).toBe("invalid");
  });

  it("rejects classesAttended exceeding classesConducted", () => {
    const result = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "11",
      targetPercentage: "75",
    });

    expect(result.status).toBe("invalid");
    expect(result.errors.classesAttended).toContain("cannot exceed");
  });

  it("rejects zero target percentage and targets above 100%", () => {
    const zeroTarget = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "8",
      targetPercentage: "0",
    });
    expect(zeroTarget.status).toBe("invalid");
    expect(zeroTarget.errors.targetPercentage).toContain("greater than 0");

    const over100 = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "8",
      targetPercentage: "100.5",
    });
    expect(over100.status).toBe("invalid");
    expect(over100.errors.targetPercentage).toContain("at most 100");
  });

  it("handles target exactly 100% when achieved vs unreachable", () => {
    const perfect = calculateWhatIfAttendance({
      classesConducted: "15",
      classesAttended: "15",
      targetPercentage: "100",
    });
    expect(perfect.status).toBe("valid");
    if (perfect.status === "valid") {
      expect(perfect.metrics.targetAchieved).toBe(true);
      expect(perfect.metrics.hypotheticalAttendancePercentage).toBe(100);
      expect(perfect.metrics.additionalClassesNeeded).toBe(0);
      expect(perfect.metrics.skippableClassesWithoutDropping).toBe(0);
      expect(perfect.metrics.targetUnreachable).toBe(false);
    }

    const missedOne = calculateWhatIfAttendance({
      classesConducted: "15",
      classesAttended: "14",
      targetPercentage: "100",
    });
    expect(missedOne.status).toBe("valid");
    if (missedOne.status === "valid") {
      expect(missedOne.metrics.targetAchieved).toBe(false);
      expect(missedOne.metrics.additionalClassesNeeded).toBeNull();
      expect(missedOne.metrics.targetUnreachable).toBe(true);
      expect(missedOne.metrics.skippableClassesWithoutDropping).toBe(0);
    }
  });

  it("calculates target already achieved and skippable classes accurately", () => {
    // A = 9, C = 10, T = 75 -> 90%, +15 pp, skippable = floor((900/75) - 10) = 2
    const result = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "9",
      targetPercentage: "75",
    });

    expect(result.status).toBe("valid");
    if (result.status === "valid") {
      expect(result.metrics.hypotheticalAttendancePercentage).toBe(90);
      expect(result.metrics.percentageDifferenceFromTarget).toBe(15);
      expect(result.metrics.targetAchieved).toBe(true);
      expect(result.metrics.additionalClassesNeeded).toBe(0);
      expect(result.metrics.skippableClassesWithoutDropping).toBe(2);
    }
  });

  it("calculates target not achieved and additional classes needed accurately", () => {
    // A = 6, C = 10, T = 75 -> 60%, -15 pp, needed = ceil((750 - 600)/(100 - 75)) = 6
    const result = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "6",
      targetPercentage: "75",
    });

    expect(result.status).toBe("valid");
    if (result.status === "valid") {
      expect(result.metrics.hypotheticalAttendancePercentage).toBe(60);
      expect(result.metrics.percentageDifferenceFromTarget).toBe(-15);
      expect(result.metrics.targetAchieved).toBe(false);
      expect(result.metrics.additionalClassesNeeded).toBe(6);
      expect(result.metrics.skippableClassesWithoutDropping).toBe(0);
      expect(result.metrics.targetUnreachable).toBe(false);
    }
  });

  it("avoids IEEE-754 floating-point boundary errors such as 29/100 at 29% and fractional targets", () => {
    // In binary64, (29 / 100) * 100 === 28.999999999999996 < 29.
    const floatTrap = calculateWhatIfAttendance({
      classesConducted: "100",
      classesAttended: "29",
      targetPercentage: "29",
    });

    expect(floatTrap.status).toBe("valid");
    if (floatTrap.status === "valid") {
      expect(floatTrap.metrics.targetAchieved).toBe(true);
      expect(floatTrap.metrics.hypotheticalAttendancePercentage).toBe(29);
      expect(floatTrap.metrics.percentageDifferenceFromTarget).toBe(0);
      expect(floatTrap.metrics.additionalClassesNeeded).toBe(0);
      expect(floatTrap.metrics.skippableClassesWithoutDropping).toBe(0);
    }

    // Fractional target 75.5% with A = 5, C = 10 -> needed = ceil((755*10 - 5000)/245) = 11
    const fractionalTarget = calculateWhatIfAttendance({
      classesConducted: "10",
      classesAttended: "5",
      targetPercentage: "75.5",
    });
    expect(fractionalTarget.status).toBe("valid");
    if (fractionalTarget.status === "valid") {
      expect(fractionalTarget.metrics.targetAchieved).toBe(false);
      expect(fractionalTarget.metrics.additionalClassesNeeded).toBe(11);
    }
  });

  it("handles large valid integer inputs cleanly without overflow", () => {
    const large = calculateWhatIfAttendance({
      classesConducted: "100000000000",
      classesAttended: "75000000000",
      targetPercentage: "75",
    });

    expect(large.status).toBe("valid");
    if (large.status === "valid") {
      expect(large.metrics.targetAchieved).toBe(true);
      expect(large.metrics.hypotheticalAttendancePercentage).toBe(75);
      expect(large.metrics.skippableClassesWithoutDropping).toBe(0);
    }
  });
});
