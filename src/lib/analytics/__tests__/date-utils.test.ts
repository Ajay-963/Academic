import { describe, expect, it } from "vitest";
import {
  addDaysToIsoDate,
  compareIsoDates,
  enumerateIsoWeeksInRange,
  enumerateMonthsInRange,
  formatIsoDateParts,
  getDaysInMonth,
  getIsoWeekdayFromDate,
  getIsoWeekInfo,
  getMonthInfo,
  getWeekdayLabel,
  isLeapYear,
  normalizeJsWeekdayToIso,
  parseIsoDateParts,
} from "../date-utils";
import type { IsoWeekday } from "../types";

describe("date-utils", () => {
  describe("isLeapYear", () => {
    it("identifies standard and century leap years correctly", () => {
      expect(isLeapYear(2024)).toBe(true);
      expect(isLeapYear(2000)).toBe(true);
      expect(isLeapYear(1600)).toBe(true);
      expect(isLeapYear(4)).toBe(true);

      expect(isLeapYear(2023)).toBe(false);
      expect(isLeapYear(2025)).toBe(false);
      expect(isLeapYear(1900)).toBe(false);
      expect(isLeapYear(2100)).toBe(false);
      expect(isLeapYear(1)).toBe(false);
    });

    it("rejects out-of-range and non-integer years", () => {
      expect(isLeapYear(0)).toBe(false);
      expect(isLeapYear(-4)).toBe(false);
      expect(isLeapYear(10000)).toBe(false);
      expect(isLeapYear(2024.5)).toBe(false);
      expect(isLeapYear(Number.NaN)).toBe(false);
    });
  });

  describe("getDaysInMonth", () => {
    it("returns exact month lengths for leap and non-leap years", () => {
      const leap2024 = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      const nonLeap2025 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

      for (let month = 1; month <= 12; month += 1) {
        expect(getDaysInMonth(2024, month)).toBe(leap2024[month - 1]);
        expect(getDaysInMonth(2025, month)).toBe(nonLeap2025[month - 1]);
      }

      expect(getDaysInMonth(1900, 2)).toBe(28);
      expect(getDaysInMonth(2000, 2)).toBe(29);
    });

    it("throws RangeError for invalid years or months", () => {
      expect(() => getDaysInMonth(0, 1)).toThrow(RangeError);
      expect(() => getDaysInMonth(10000, 1)).toThrow(RangeError);
      expect(() => getDaysInMonth(2024, 0)).toThrow(RangeError);
      expect(() => getDaysInMonth(2024, 13)).toThrow(RangeError);
      expect(() => getDaysInMonth(2024, 2.5)).toThrow(RangeError);
    });
  });

  describe("parseIsoDateParts & formatIsoDateParts", () => {
    it("parses and formats valid dates across 0001-01-01 through 9999-12-31", () => {
      expect(parseIsoDateParts("2026-12-08")).toEqual({
        year: 2026,
        month: 12,
        day: 8,
      });
      expect(parseIsoDateParts("0001-01-01")).toEqual({
        year: 1,
        month: 1,
        day: 1,
      });
      expect(parseIsoDateParts("0042-02-28")).toEqual({
        year: 42,
        month: 2,
        day: 28,
      });
      expect(parseIsoDateParts("2024-02-29")).toEqual({
        year: 2024,
        month: 2,
        day: 29,
      });
      expect(parseIsoDateParts("9999-12-31")).toEqual({
        year: 9999,
        month: 12,
        day: 31,
      });

      expect(formatIsoDateParts({ year: 1, month: 1, day: 1 })).toBe(
        "0001-01-01"
      );
      expect(formatIsoDateParts({ year: 42, month: 2, day: 28 })).toBe(
        "0042-02-28"
      );
      expect(formatIsoDateParts({ year: 9999, month: 12, day: 31 })).toBe(
        "9999-12-31"
      );
    });

    it("rejects malformed strings, out-of-range years, and invalid calendar dates", () => {
      const invalidInputs = [
        null,
        undefined,
        "",
        "   ",
        " 2024-01-01",
        "2024-01-01 ",
        "2024-2-9",
        "2024/02/09",
        "2024-02-09T00:00:00Z",
        "0000-01-01",
        "10000-01-01",
        "2024-00-10",
        "2024-13-01",
        "2024-01-00",
        "2024-01-32",
        "2024-04-31",
        "2025-02-29",
        "1900-02-29",
        "not-a-date",
      ];

      for (const input of invalidInputs) {
        expect(parseIsoDateParts(input)).toBeNull();
      }
    });

    it("throws RangeError when formatting invalid date parts", () => {
      expect(() =>
        formatIsoDateParts({ year: 0, month: 1, day: 1 })
      ).toThrow(RangeError);
      expect(() =>
        formatIsoDateParts({ year: 10000, month: 1, day: 1 })
      ).toThrow(RangeError);
      expect(() =>
        formatIsoDateParts({ year: 2025, month: 2, day: 29 })
      ).toThrow(RangeError);
      expect(() =>
        formatIsoDateParts({ year: 2024, month: 4, day: 31 })
      ).toThrow(RangeError);
    });
  });

  describe("addDaysToIsoDate", () => {
    it("adds and subtracts days across month, year, and leap-day boundaries", () => {
      expect(addDaysToIsoDate("2024-02-28", 1)).toBe("2024-02-29");
      expect(addDaysToIsoDate("2024-02-28", 2)).toBe("2024-03-01");
      expect(addDaysToIsoDate("2025-02-28", 1)).toBe("2025-03-01");
      expect(addDaysToIsoDate("2024-12-31", 1)).toBe("2025-01-01");
      expect(addDaysToIsoDate("2025-01-01", -1)).toBe("2024-12-31");
      expect(addDaysToIsoDate("0042-02-28", 1)).toBe("0042-03-01");
      expect(addDaysToIsoDate("0001-01-01", 0)).toBe("0001-01-01");
    });

    it("returns null at supported year boundaries or on invalid inputs", () => {
      expect(addDaysToIsoDate("0001-01-01", -1)).toBeNull();
      expect(addDaysToIsoDate("9999-12-31", 1)).toBeNull();
      expect(addDaysToIsoDate("9999-12-27", 6)).toBeNull();
      expect(addDaysToIsoDate("2025-02-29", 1)).toBeNull();
      expect(addDaysToIsoDate("2024-01-01", 1.5)).toBeNull();
      expect(addDaysToIsoDate("2024-01-01", Number.NaN)).toBeNull();
      expect(addDaysToIsoDate("2024-01-01", Number.POSITIVE_INFINITY)).toBeNull();
    });
  });

  describe("compareIsoDates", () => {
    it("orders valid dates chronologically and handles equality", () => {
      expect(compareIsoDates("2024-01-01", "2024-01-02")).toBe(-1);
      expect(compareIsoDates("2024-01-02", "2024-01-01")).toBe(1);
      expect(compareIsoDates("2024-02-29", "2024-02-29")).toBe(0);
      expect(compareIsoDates("0099-12-31", "0100-01-01")).toBe(-1);
      expect(compareIsoDates("0001-01-01", "9999-12-31")).toBe(-1);
    });

    it("returns null if either date is invalid", () => {
      expect(compareIsoDates("2025-02-29", "2025-03-01")).toBeNull();
      expect(compareIsoDates("2024-01-01", "invalid")).toBeNull();
    });
  });

  describe("weekday normalization and labels", () => {
    it("converts JavaScript weekdays (0..6) to ISO weekdays (1..7)", () => {
      expect(normalizeJsWeekdayToIso(1)).toBe(1);
      expect(normalizeJsWeekdayToIso(2)).toBe(2);
      expect(normalizeJsWeekdayToIso(3)).toBe(3);
      expect(normalizeJsWeekdayToIso(4)).toBe(4);
      expect(normalizeJsWeekdayToIso(5)).toBe(5);
      expect(normalizeJsWeekdayToIso(6)).toBe(6);
      expect(normalizeJsWeekdayToIso(0)).toBe(7);

      expect(() => normalizeJsWeekdayToIso(-1)).toThrow(RangeError);
      expect(() => normalizeJsWeekdayToIso(7)).toThrow(RangeError);
      expect(() => normalizeJsWeekdayToIso(1.5)).toThrow(RangeError);
    });

    it("computes ISO weekday accurately without Date.UTC two-digit year shift", () => {
      // 0001-01-01 is Monday (1); 1901-01-01 was Tuesday (2)
      expect(getIsoWeekdayFromDate("0001-01-01")).toBe(1);
      // 0042-02-28 is Friday (5); 1942-02-28 was Saturday (6)
      expect(getIsoWeekdayFromDate("0042-02-28")).toBe(5);
      expect(getIsoWeekdayFromDate("2024-02-29")).toBe(4); // Thursday
      expect(getIsoWeekdayFromDate("2026-12-06")).toBe(7); // Sunday
      expect(getIsoWeekdayFromDate("2026-12-07")).toBe(1); // Monday
      expect(getIsoWeekdayFromDate("9999-12-31")).toBe(5); // Friday
      expect(getIsoWeekdayFromDate("2025-02-29")).toBeNull();
    });

    it("returns long and short weekday labels", () => {
      const expectedLong = [
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
      ];
      const expectedShort = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

      for (let i = 0; i < 7; i += 1) {
        const day = (i + 1) as IsoWeekday;
        expect(getWeekdayLabel(day)).toBe(expectedLong[i]);
        expect(getWeekdayLabel(day, "short")).toBe(expectedShort[i]);
      }
    });
  });

  describe("getIsoWeekInfo", () => {
    it("handles ISO week-year transitions across December/January", () => {
      // 2024-12-30 (Mon) through 2025-01-05 (Sun) belong to 2025-W01
      expect(getIsoWeekInfo("2024-12-30")).toEqual({
        key: "2025-W01",
        isoYear: 2025,
        isoWeek: 1,
        weekStart: "2024-12-30",
        weekEnd: "2025-01-05",
        isPartialBoundary: false,
      });
      expect(getIsoWeekInfo("2025-01-01")).toEqual({
        key: "2025-W01",
        isoYear: 2025,
        isoWeek: 1,
        weekStart: "2024-12-30",
        weekEnd: "2025-01-05",
        isPartialBoundary: false,
      });

      // 2021-01-01 (Fri) belongs to 2020-W53
      expect(getIsoWeekInfo("2021-01-01")).toEqual({
        key: "2020-W53",
        isoYear: 2020,
        isoWeek: 53,
        weekStart: "2020-12-28",
        weekEnd: "2021-01-03",
        isPartialBoundary: false,
      });
    });

    it("handles first supported date 0001-01-01 and partial boundary 9999-12-31", () => {
      expect(getIsoWeekInfo("0001-01-01")).toEqual({
        key: "0001-W01",
        isoYear: 1,
        isoWeek: 1,
        weekStart: "0001-01-01",
        weekEnd: "0001-01-07",
        isPartialBoundary: false,
      });

      // 9999-12-31 is Friday in 9999-W52; Sunday would be 10000-01-02 (out of bounds)
      const boundaryWeek = getIsoWeekInfo("9999-12-31");
      expect(boundaryWeek).toEqual({
        key: "9999-W52",
        isoYear: 9999,
        isoWeek: 52,
        weekStart: "9999-12-27",
        weekEnd: null,
        isPartialBoundary: true,
      });
      expect(getIsoWeekInfo("9999-12-27")).toEqual(boundaryWeek);
      expect(getIsoWeekInfo("2025-02-29")).toBeNull();
    });
  });

  describe("getMonthInfo", () => {
    it("extracts month metadata cleanly across standard and small years", () => {
      expect(getMonthInfo("2024-02-29")).toEqual({
        key: "2024-02",
        year: 2024,
        month: 2,
        label: "Feb 2024",
      });
      expect(getMonthInfo("0042-01-05")).toEqual({
        key: "0042-01",
        year: 42,
        month: 1,
        label: "Jan 0042",
      });
      expect(getMonthInfo("2025-02-29")).toBeNull();
    });
  });

  describe("enumerateIsoWeeksInRange", () => {
    it("returns chronological inclusive weeks for mid-week and year-transition ranges", () => {
      expect(
        enumerateIsoWeeksInRange("2026-01-07", "2026-01-13").map((w) => w.key)
      ).toEqual(["2026-W02", "2026-W03"]);

      expect(
        enumerateIsoWeeksInRange("2026-01-07", "2026-01-07").map((w) => w.key)
      ).toEqual(["2026-W02"]);

      expect(
        enumerateIsoWeeksInRange("2024-12-25", "2025-01-08").map((w) => w.key)
      ).toEqual(["2024-W52", "2025-W01", "2025-W02"]);
    });

    it("preserves partial boundary metadata at 9999-12-31 without producing year 10000", () => {
      const weeks = enumerateIsoWeeksInRange("9999-12-20", "9999-12-31");
      expect(weeks).toEqual([
        {
          key: "9999-W51",
          isoYear: 9999,
          isoWeek: 51,
          weekStart: "9999-12-20",
          weekEnd: "9999-12-26",
          isPartialBoundary: false,
        },
        {
          key: "9999-W52",
          isoYear: 9999,
          isoWeek: 52,
          weekStart: "9999-12-27",
          weekEnd: null,
          isPartialBoundary: true,
        },
      ]);
    });

    it("returns [] for invalid or reversed ranges", () => {
      expect(enumerateIsoWeeksInRange("2026-02-01", "2026-01-01")).toEqual([]);
      expect(enumerateIsoWeeksInRange("2025-02-29", "2025-03-05")).toEqual([]);
      expect(enumerateIsoWeeksInRange("2025-03-01", "10000-01-01")).toEqual([]);
    });
  });

  describe("enumerateMonthsInRange", () => {
    it("returns chronological inclusive months across year boundaries", () => {
      expect(
        enumerateMonthsInRange("2024-11-20", "2025-02-05").map((m) => m.key)
      ).toEqual(["2024-11", "2024-12", "2025-01", "2025-02"]);

      expect(
        enumerateMonthsInRange("2024-02-15", "2024-02-15").map((m) => m.key)
      ).toEqual(["2024-02"]);

      expect(
        enumerateMonthsInRange("9999-11-15", "9999-12-31").map((m) => m.key)
      ).toEqual(["9999-11", "9999-12"]);
    });

    it("returns [] for invalid or reversed ranges", () => {
      expect(enumerateMonthsInRange("2025-03-01", "2025-02-01")).toEqual([]);
      expect(enumerateMonthsInRange("2025-02-29", "2025-03-31")).toEqual([]);
      expect(enumerateMonthsInRange("0000-01-01", "0001-02-01")).toEqual([]);
    });
  });
});
