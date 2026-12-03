/**
 * The journey as a Vitest lane: one case per cell, under a describe tagged `@acceptance`. A case's failure message IS the
 * list of misses. Narrow a run with `ACCEPT_KINDS=solo,family ACCEPT_DAYS=7`; a name that matches nothing is refused,
 * because a typo that runs zero cells is green.
 */
import { afterAll, describe, expect, it } from "vitest";
import type { SystemAdapter } from "./adapter.ts";
import type { Journey } from "./model.ts";
import { expectedOf } from "./promise.ts";
import { runStamp } from "./record.ts";
import { assertRunnable, scoreCell, type RunOptions } from "./run.ts";
import { seedPlan } from "./seed-plan.ts";

/** The named values, or all of them. Throws on a name that is not one of them. */
export function narrowed<T extends string | number>(name: string, value: string | undefined, all: readonly T[]): readonly T[] {
  if (value == null || value.trim() === "") return all;
  const asked = value.split(",").map((s) => s.trim());
  const unknown = asked.filter((a) => !all.some((x) => String(x) === a));
  if (unknown.length > 0) throw new Error(`${name}: ${unknown.join(", ")} is not one of ${all.join(", ")}`);
  return all.filter((x) => asked.includes(String(x)));
}

export function acceptanceSuite(journey: Journey, adapter: SystemAdapter, options: RunOptions): void {
  assertRunnable(journey, adapter, options);
  const env = options.env ?? process.env;
  const kinds = narrowed("ACCEPT_KINDS", env.ACCEPT_KINDS, journey.kinds.map((k) => k.id));
  const days = narrowed("ACCEPT_DAYS", env.ACCEPT_DAYS, journey.days);
  const cells = seedPlan(journey, options.clock).filter((c) => kinds.includes(c.kind.id) && days.includes(c.day));
  if (cells.length === 0) throw new Error("the narrowed run holds no cell");
  const stamp = runStamp(options.clock, adapter.target);
  afterAll(async () => {
    await adapter.close?.();
  });
  for (const kind of journey.kinds.filter((k) => kinds.includes(k.id))) {
    describe(`@acceptance ${journey.id}: ${kind.id}, ${kind.what}`, () => {
      for (const cell of cells.filter((c) => c.kind.id === kind.id)) {
        const owed = expectedOf(journey, cell).map((o) => o.promise.id);
        it(`day ${cell.day}: ${owed.length === 0 ? "nothing owed yet, nothing false" : owed.join(", ")}`, async () => {
          const r = await scoreCell(journey, adapter, cell, stamp, options);
          expect(r.misses.map((m) => `[${m.layer}] ${m.promise} · ${m.assertion}: ${m.detail}`)).toEqual([]);
        });
      }
    });
  }
}
