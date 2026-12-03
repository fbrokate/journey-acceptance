import { describe, expect, it } from "vitest";
import { clockRefusal, localDate, localDaysBetween, localHour, localMorning, openClock, pinnedClock } from "../clock.ts";

const iso = (d: Date) => d.toISOString();

describe("the run's clock", () => {
  it("is pinned by ACCEPT_NOW, and is the wall when that is empty or absent", () => {
    expect(openClock({ ACCEPT_NOW: "2026-03-20T15:00:00Z" })).toEqual({ now: new Date("2026-03-20T15:00:00Z"), source: "pinned" });
    expect(openClock({ ACCEPT_NOW: "" }).source).toBe("wall");
    expect(openClock({}).source).toBe("wall");
  });
  it("refuses anything that is not one UTC instant", () => {
    for (const bad of ["2026-03-20", "2026-03-20T15:00:00", "2026-03-20T15:00:00+02:00", "2026-02-30T00:00:00Z", "2026-03-20T25:00:00Z", "soon"]) {
      expect(() => pinnedClock(bad), bad).toThrow(/not a UTC instant/);
    }
  });
});

describe("the refusal", () => {
  it("a process outside UTC, in winter or in summer", () => {
    expect(clockRefusal({}, { zoneOffsetMinutes: [300, 240] })).toMatch(/not in UTC/);
    expect(clockRefusal({}, { zoneOffsetMinutes: [0, -60] })).toMatch(/not in UTC/);
    expect(clockRefusal({})).toBeNull();
  });
  it("a proof refuses its own pin and every other suite's; a run that is not the proof does not", () => {
    expect(clockRefusal({ ACCEPT_NOW: "2026-03-20T15:00:00Z" }, { proof: true })).toMatch(/ACCEPT_NOW/);
    expect(clockRefusal({ OTHER_SUITE_NOW: "x" }, { proof: true, foreignPins: ["OTHER_SUITE_NOW"] })).toMatch(/OTHER_SUITE_NOW/);
    expect(clockRefusal({ OTHER_SUITE_NOW: "" }, { proof: true, foreignPins: ["OTHER_SUITE_NOW"] })).toBeNull();
    expect(clockRefusal({ ACCEPT_NOW: "2026-03-20T15:00:00Z" })).toBeNull();
  });
});

describe("the household's calendar", () => {
  const at = new Date("2026-03-20T15:00:00Z");
  it("reads the date on its own wall", () => {
    expect(localDate(at, "America/New_York")).toBe("2026-03-20");
    expect(localDate(at, "Pacific/Auckland")).toBe("2026-03-21");
    expect(localDate(new Date("2026-03-20T00:00:00Z"), "UTC")).toBe("2026-03-20");
  });
  it("finds the morning in zones ahead, behind and on the half hour", () => {
    expect(iso(localMorning(at, "America/New_York", 0))).toBe("2026-03-20T12:00:00.000Z");
    expect(iso(localMorning(at, "Pacific/Auckland", 0))).toBe("2026-03-20T19:00:00.000Z");
    expect(iso(localMorning(at, "Asia/Kolkata", 0))).toBe("2026-03-20T02:30:00.000Z");
  });
  it("counts calendar days across a clock change, not blocks of 24 hours", () => {
    const before = localMorning(at, "America/New_York", -28);
    expect(iso(before)).toBe("2026-02-20T13:00:00.000Z");
    expect(localDaysBetween(before, localMorning(at, "America/New_York", 0), "America/New_York")).toBe(28);
  });
  it("reads the offset of the hour itself, not of the same hour in UTC", () => {
    // 04:00 in New York on the day its clocks moved at 02:00; 04:00 UTC that day was still winter time.
    expect(iso(localHour(new Date("2026-03-08T05:30:00Z"), "America/New_York", 0, 4))).toBe("2026-03-08T08:00:00.000Z");
  });
  it("an hour a clock change skips lands just after the skip, on the same date", () => {
    const skipped = localHour(new Date("2026-03-08T05:30:00Z"), "America/New_York", 0, 2);
    expect(localDate(skipped, "America/New_York")).toBe("2026-03-08");
  });
});
