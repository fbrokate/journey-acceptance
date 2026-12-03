/** The walk, the record and the read-back: the instrument's own reds are named as its own. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { SystemAdapter } from "../adapter.ts";
import { pinnedClock } from "../clock.ts";
import type { Cell, Journey, Observation } from "../model.ts";
import { printReadBack, readBack, type Attribution } from "../read-back.ts";
import { RECORD_SCHEMA } from "../record.ts";
import { RunRefused, runJourney } from "../run.ts";
import { narrowed } from "../vitest.ts";

const journey: Journey = {
  id: "j", fallbackZone: "UTC", days: [0, 1],
  kinds: [{ id: "a", what: "a", zone: "UTC" }, { id: "b", what: "b", zone: "UTC", days: [1] }],
  promises: [{ id: "note", says: "a note", ruling: "1", owedFromDay: 0, key: "note", expects: ({ dayZeroAt }) => ({ state: "delivered", deadline: dayZeroAt }) }],
};
const clock = pinnedClock("2026-03-20T15:00:00Z");
const good = (cell: Cell): Observation => ({ key: "note", state: "delivered", reason: null, dueAt: cell.dayZeroAt.toISOString(), deliveredAt: cell.now.toISOString(), lines: ["Hello."], notices: [] });

function adapter(over: Partial<SystemAdapter> = {}): SystemAdapter {
  return {
    target: "test",
    refusal: () => null,
    seed: async (cell) => ({ exists: true, dayZeroAt: cell.dayZeroAt, zone: cell.kind.zone, residue: 0 }),
    advance: async () => false,
    observe: async (cell) => [good(cell)],
    ...over,
  };
}
const first = async (over: Partial<SystemAdapter>) => (await runJourney(journey, adapter(over), { clock }))[0]!;
const codes = (r: { misses: readonly { layer: string; assertion: string }[] }) => r.misses.map((m) => `${m.layer}:${m.assertion}`);

describe("a run", () => {
  it("scores every cell once, in order, at the run's one instant", async () => {
    const seen: string[] = [];
    const nows = new Set<number>();
    const rs = await runJourney(journey, adapter({ advance: async (cell, now) => (seen.push(`${cell.kind.id}${cell.day}`), nows.add(now.getTime()), false) }), { clock });
    expect(seen).toEqual(["a0", "a1", "b1"]);
    expect([...nows]).toEqual([clock.now.getTime()]);
    expect(rs.every((r) => r.verdict === "green")).toBe(true);
  });
  it("never retries: a red is seeded, walked and read once", async () => {
    let seeds = 0;
    await runJourney(journey, adapter({ seed: async (cell) => (seeds++, { exists: true, dayZeroAt: cell.dayZeroAt, zone: cell.kind.zone, residue: 0 }), observe: async () => [] }), { clock });
    expect(seeds).toBe(3);
  });
  it("refuses an unsound journey, a pinned proof, a process pin and an unwilling adapter", async () => {
    await expect(runJourney({ ...journey, promises: [] }, adapter(), { clock })).rejects.toThrow(/unsound/);
    await expect(runJourney(journey, adapter(), { clock, proof: true, env: {} })).rejects.toThrow(/wall clock/);
    await expect(runJourney(journey, adapter(), { clock: { now: new Date(), source: "wall" }, proof: true, env: { ACCEPT_NOW: "2026-03-20T15:00:00Z" } })).rejects.toThrow(RunRefused);
    await expect(runJourney(journey, adapter({ refusal: () => "refused: not here" }), { clock })).rejects.toThrow("not here");
  });
});

describe("the instrument's own reds", () => {
  it("a household that is not the cell is a seed red, and the product is not scored", async () => {
    expect(codes(await first({ seed: async () => ({ exists: false, dayZeroAt: null, zone: null, residue: 0 }), observe: async () => [] }))).toEqual(["seed:seeded"]);
  });
  it("a walk still moving at the cap is the walk's red", async () => {
    const r = await first({ advance: async () => true });
    expect(codes(r)).toEqual(["walk:settled"]);
    expect(r.walk).toMatchObject({ passes: 8, settled: false });
  });
  it("a throw is named by its class, never by its message", async () => {
    const boom = async () => {
      throw new TypeError("row 7: a private thing");
    };
    for (const [over, code] of [[{ seed: boom }, "seed:threw"], [{ advance: boom }, "walk:threw"], [{ observe: boom }, "walk:threw"]] as const) {
      const r = await first(over);
      expect(codes(r)).toEqual([code]);
      expect(JSON.stringify(r)).not.toContain("private");
    }
  });
});

describe("the record", () => {
  it("carries the clock, the target, what was expected and what was seen", async () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "acceptance-"));
    await runJourney(journey, adapter(), { clock, outDir });
    const r = JSON.parse(fs.readFileSync(path.join(outDir, "a", "day-1.json"), "utf8"));
    fs.rmSync(outDir, { recursive: true });
    expect(r).toMatchObject({ schema: RECORD_SCHEMA, kind: "a", day: 1, verdict: "green", misses: [], stamp: { clock: { now: "2026-03-20T15:00:00.000Z", source: "pinned" }, target: "test" } });
    expect(r.expected).toEqual([{ promise: "note", state: "delivered", deadline: r.dayZeroAt, reason: null }]);
    expect(r.walk.observations[0].lines).toEqual(["Hello."]);
  });
});

describe("the read-back", () => {
  const red = () => runJourney(journey, adapter({ observe: async (cell) => (cell.kind.id === "a" && cell.day === 1 ? [] : [good(cell)]) }), { clock });
  const why: Attribution = { promise: "note", assertion: "present", kinds: ["a"], days: [1], cause: "product", because: "the job is off" };
  it("counts red and green of N, by kind and by day; a day a kind cannot be is not a cell", async () => {
    const rs = await red();
    expect(readBack(rs)).toMatchObject({ green: 2, red: 1, of: 3, unattributed: 1, stale: [], byKind: { a: { green: 1, of: 2 }, b: { green: 1, of: 1 } }, byDay: { 0: { green: 1, of: 1 }, 1: { green: 1, of: 2 } } });
    expect(printReadBack(journey, rs)).toContain("1 red | 2 green of 3");
    expect(printReadBack(journey, rs)).toMatch(/^b {7}· {8}green/m);
    expect(printReadBack(journey, rs)).toContain("UNATTRIBUTED");
  });
  it("an attribution explains a red and never takes it out of the count", async () => {
    expect(readBack(await red(), [why])).toMatchObject({ red: 1, unattributed: 0, stale: [] });
  });
  it("an attribution for another day, kind, promise or assertion covers nothing", async () => {
    const rs = await red();
    for (const other of [{ days: [0] }, { kinds: ["b"] }, { promise: "x" }, { assertion: "words" as const }]) {
      expect(readBack(rs, [{ ...why, ...other }]).unattributed, JSON.stringify(other)).toBe(1);
    }
  });
  it("an attribution whose red is gone is stale, cell by cell, for the cells this run walked", async () => {
    expect(readBack(await red(), [{ ...why, kinds: ["a", "b"], days: [0, 1] }]).stale).toEqual(["a · day 0 · note · present", "b · day 1 · note · present"]);
  });
});

describe("narrowing a run", () => {
  it("takes the names it knows and refuses one it does not", () => {
    expect(narrowed("DAYS", "7, 0", [0, 1, 7])).toEqual([0, 7]);
    expect(narrowed("DAYS", "", [0, 1])).toEqual([0, 1]);
    expect(() => narrowed("KINDS", "soloo", ["solo"])).toThrow(/soloo is not one of solo/);
  });
});
