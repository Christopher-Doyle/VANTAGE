import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  daysBetween,
  daysInMonth,
  formatDayMonth,
  formatIsoDate,
  formatMonthName,
  formatYearMonth,
  isIsoDate,
  isYearMonth,
  monthRange,
  yearMonthOf,
} from "@/lib/domain/dates";

describe("calendar helpers (UTC storage rule)", () => {
  it("moves across year boundaries", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
    expect(addMonths("2026-06", -18)).toBe("2024-12");
  });

  it("validates year-months and calendar dates", () => {
    expect(isYearMonth("2026-12")).toBe(true);
    expect(isYearMonth("2026-13")).toBe(false);
    expect(isYearMonth("2026-1")).toBe(false);
    expect(isIsoDate("2024-02-29")).toBe(true);
    expect(isIsoDate("2026-02-29")).toBe(false);
    expect(isIsoDate("2026-04-31")).toBe(false);
  });

  it("builds UTC month ranges", () => {
    const { start, end } = monthRange("2026-02");
    expect(start.toISOString()).toBe("2026-02-01T00:00:00.000Z");
    expect(end.toISOString()).toBe("2026-03-01T00:00:00.000Z");
    expect(daysInMonth("2024-02")).toBe(29);
    expect(yearMonthOf(new Date("2026-12-31T23:30:00Z"))).toBe("2026-12");
  });

  it("does day arithmetic without time-zone drift", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(daysBetween("2026-01-01", "2026-03-01")).toBe(59);
  });

  it("formats for display in en-ZA", () => {
    expect(formatYearMonth("2026-12")).toBe("December 2026");
    expect(formatIsoDate("2026-12-01")).toBe("01 Dec 2026");
    // Month names come from the first of the month in UTC, so no time zone shifts them.
    expect(formatMonthName("2026-01")).toBe("Jan");
    expect(formatMonthName("2026-12")).toBe("Dec");
    expect(formatDayMonth("2026-12-05")).toBe("5 Dec");
    expect(formatDayMonth("2027-01-31")).toBe("31 Jan");
  });
});
