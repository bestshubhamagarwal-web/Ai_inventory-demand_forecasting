import { describe, expect, it } from "vitest";
import {
  addDays,
  diffDays,
  eachDate,
  formatDisplayDate,
  parseDate,
  weekdayIndex,
} from "@/lib/forecast/dates";

describe("forecast date utilities", () => {
  it("parses ISO, unambiguous US/EU slash and dot dates, and leap years", () => {
    expect(parseDate("2026-12-18")).toBe("2026-12-18");
    expect(parseDate("12/25/2026")).toBe("2026-12-25");
    expect(parseDate("25/12/2026")).toBe("2026-12-25");
    expect(parseDate("25.12.2026")).toBe("2026-12-25");
    expect(parseDate("2024-02-29")).toBe("2024-02-29");
  });

  it("rejects impossible calendar dates and malformed strings", () => {
    expect(parseDate("")).toBeNull();
    expect(parseDate("2026-02-29")).toBeNull();
    expect(parseDate("2026-04-31")).toBeNull();
    expect(parseDate("13/13/2026")).toBeNull();
    expect(parseDate("not-a-date")).toBeNull();
  });

  it("computes UTC date arithmetic, ranges, weekday index, and em-dash null formatting", () => {
    expect(addDays("2026-12-30", 3)).toBe("2027-01-02");
    expect(diffDays("2026-12-10", "2026-12-18")).toBe(8);
    expect(eachDate("2026-12-10", "2026-12-12")).toEqual([
      "2026-12-10",
      "2026-12-11",
      "2026-12-12",
    ]);
    // 2026-12-18 is Friday (5)
    expect(weekdayIndex("2026-12-18")).toBe(5);
    expect(formatDisplayDate(null)).toBe("—");
  });
});
