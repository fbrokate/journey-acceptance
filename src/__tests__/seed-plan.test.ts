import { describe, expect, it } from "vitest";
import { DAY_MS, localMorning, pinnedClock } from "../clock.ts";
import type { Journey, Kind } from "../model.ts";
import { planCell, seedMisses, seedPlan, WALK_SLACK_MS } from "../seed-plan.ts";

const kind = (id: string, zone: string | null, days?: readonly number[]): Kind => ({ id, what: id, zone, ...(days == null ? {} : { days }) });
const journey: Journey = {
  id: "j", fallbackZone: "UTC", days: [0, 1, 7, 28],
  kinds: [kind("east", "America/New_York"), kind("far", "Pacific/Auckland"), kind("none", null), kind("late", "UTC", [7, 28])],
  promises: [],
};

describe("the seed plan", () => {
  it("holds every kind at every day it can be, and no other cell", () => {
    const cells = seedPlan(journey, pinnedClock("2026-03-20T15:00:00Z"));
    expect(cells).toHaveLength(14);
    expect(cells.filter((c) => c.kind.id === "late").map((c) => c.day)).toEqual([7, 28]);
    expect(cells.find((c) => c.kind.id === "none")?.zone).toBe("UTC");
  });
  it("at any hour of any day, through both clock changes, day N's morning has passed by more than the slack", () => {
    for (const month of ["2026-03", "2026-04", "2026-11"]) {
      for (let day = 1; day <= 12; day++) {
        for (let hour = 0; hour < 24; hour++) {
          const clock = pinnedClock(`${month}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:10:00Z`);
          for (const c of seedPlan(journey, clock)) {
            if (c.day === 0) {
              expect(c.now.getTime() - c.dayZeroAt.getTime()).toBeLessThan(DAY_MS);
              continue;
            }
            const deadline = localMorning(c.dayZeroAt, c.zone, c.day);
            expect(c.now.getTime(), `${c.kind.id} day ${c.day} at ${clock.now.toISOString()}`).toBeGreaterThanOrEqual(deadline.getTime() + (c.dayIndex === c.day ? WALK_SLACK_MS : 0));
            expect([c.day, c.day + 1]).toContain(c.dayIndex);
          }
        }
      }
    }
  });
  it("refuses a day that is not a whole number", () => {
    expect(() => planCell(journey, kind("k", null), 1.5, pinnedClock("2026-03-20T15:00:00Z"))).toThrow(RangeError);
    expect(() => planCell(journey, kind("k", null), -1, pinnedClock("2026-03-20T15:00:00Z"))).toThrow(RangeError);
  });
  it("names what a seeded household is not", () => {
    const cell = planCell(journey, kind("k", "UTC"), 7, pinnedClock("2026-03-20T15:00:00Z"));
    const good = { exists: true, dayZeroAt: cell.dayZeroAt, zone: "UTC", residue: 0 };
    expect(seedMisses(cell, good)).toEqual([]);
    expect(seedMisses(cell, { ...good, exists: false })).toEqual(["the household is not on file"]);
    expect(seedMisses(cell, { ...good, dayZeroAt: null })[0]).toMatch(/day zero is unset/);
    expect(seedMisses(cell, { ...good, zone: null })[0]).toMatch(/zone is none/);
    expect(seedMisses(cell, { ...good, residue: 2 })[0]).toMatch(/2 row/);
  });
});
