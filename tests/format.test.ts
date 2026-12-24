import { describe, expect, it } from "vitest";
import {
  formatPrice,
  formatNumber,
  formatDateTime,
  formatWeekday,
  getStoreDayRange,
  parseDateOnly,
} from "@/lib/format";

describe("formatPrice", () => {
  it("formats whole prices with the EGP suffix", () => {
    const result = formatPrice(1500);
    expect(result).toContain("ج.م");
    expect(result).toMatch(/1[,.]?500/);
  });

  it("formats decimal prices", () => {
    const result = formatPrice(1499.5);
    expect(result).toContain("ج.م");
    expect(result).toMatch(/1[,.]?499[.,]5/);
  });

  it("formats zero", () => {
    expect(formatPrice(0)).toContain("0");
  });
});

describe("formatNumber", () => {
  it("formats large counts with latin digits", () => {
    const result = formatNumber(12500);
    expect(result).toMatch(/12[,.]?500/);
  });
});

describe("store timezone helpers", () => {
  it("formats UTC timestamps in Cairo time (winter UTC+2)", () => {
    const result = formatDateTime("2026-12-24T13:00:00.000Z");
    expect(result).toMatch(/3:00/);
    expect(result).not.toMatch(/1:00/);
  });

  it("respects Cairo summer DST (UTC+3)", () => {
    const result = formatDateTime("2026-07-15T12:00:00.000Z");
    expect(result).toMatch(/3:00/);
    expect(result).not.toMatch(/12:00/);
  });

  it("computes Cairo day boundaries in winter and summer", () => {
    const winter = getStoreDayRange("2026-12-24");
    expect(winter?.start.toISOString()).toBe("2026-12-23T22:00:00.000Z");
    expect(winter?.end.toISOString()).toBe("2026-12-24T22:00:00.000Z");

    const summer = getStoreDayRange("2026-07-15");
    expect(summer?.start.toISOString()).toBe("2026-07-14T21:00:00.000Z");
    expect(summer?.end.toISOString()).toBe("2026-07-15T21:00:00.000Z");
  });

  it("returns null for invalid date filters", () => {
    expect(getStoreDayRange("24/12/2026")).toBeNull();
    expect(getStoreDayRange("")).toBeNull();
  });

  it("keeps the same weekday for date-only labels", () => {
    const label = formatWeekday(parseDateOnly("2026-12-24"));
    expect(label).toBe("الخميس");
  });
});
