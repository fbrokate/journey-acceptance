/** The example holds what the README says of it: the same four reds at any hour, one cause, gone when it is cured. */
import { describe, expect, it } from "vitest";
import { pinnedClock } from "../../src/clock.ts";
import { printReadBack, readBack } from "../../src/read-back.ts";
import { runJourney } from "../../src/run.ts";
import { inMemoryAdapter } from "./adapter.ts";
import { ATTRIBUTIONS, JOURNEY } from "./journey.ts";
import type { SummaryClock } from "./system.ts";

const run = (clock: string, summary: SummaryClock = "daily_utc_job") => runJourney(JOURNEY, inMemoryAdapter(summary), { clock: pinnedClock(clock) });
const reds = (b: ReturnType<typeof readBack>) => b.misses.map((m) => `${m.kind}@${m.day} ${m.promise} ${m.assertion}`);

const EXPECTED = ["solo@7", "solo@28", "family@7", "family@28"].map((c) => `${c} first-week-summary by_deadline`);

describe("the example", () => {
  it("is 4 red of 12, every red attributed, none stale", async () => {
    const b = readBack(await run("2026-03-20T15:00:00Z"), ATTRIBUTIONS);
    expect(reds(b)).toEqual(EXPECTED);
    expect(b).toMatchObject({ red: 4, green: 8, of: 12, unattributed: 0, stale: [] });
  });
  it("reads the same at every hour of the day", async () => {
    for (let h = 0; h < 24; h++) {
      const b = readBack(await run(`2026-06-10T${String(h).padStart(2, "0")}:05:00Z`), ATTRIBUTIONS);
      expect(reds(b), `${h}:05`).toEqual(EXPECTED);
      expect(b.stale).toEqual([]);
    }
  });
  it("cured, is 12 green of 12 at every hour, and its notes go stale", async () => {
    for (let h = 0; h < 24; h++) {
      const b = readBack(await run(`2026-11-05T${String(h).padStart(2, "0")}:05:00Z`, "household_clock"), ATTRIBUTIONS);
      expect(reds(b), `${h}:05`).toEqual([]);
      expect(b.stale).toHaveLength(4);
    }
  });
  it("prints the matrix", async () => {
    const text = printReadBack(JOURNEY, await run("2026-03-20T15:00:00Z"), ATTRIBUTIONS);
    expect(text).toContain("4 red | 8 green of 12");
    expect(text).toMatch(/gifted +green +green +green +green +4\/4/);
    expect(text).toContain("daily-tip");
    expect(text).not.toContain("UNATTRIBUTED");
  });
});
