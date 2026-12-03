/**
 * THE WALK: one cell, seeded, run through the system once, read. Never judges, never retries.
 *
 * {@link WALK_MAX_PASSES} is a loop guard, not a deadline. A pass that moves nothing ends the walk; the cap only stops one
 * that never would. Set it well past the longest chain you have measured: a cap that cuts a chain short would score the
 * harness's impatience as the product's red. A walk that hits it is `settled: false`, and THAT is what the record names.
 */
import type { SystemAdapter } from "./adapter.ts";
import type { Cell, Miss, Observation } from "./model.ts";
import { seedMisses } from "./seed-plan.ts";

export const WALK_MAX_PASSES = 8;

export interface Walk {
  readonly passes: number;
  readonly settled: boolean;
  readonly observations: readonly Observation[];
  /** The instrument's own misses. When there are any, the product was not scored. */
  readonly faults: readonly Miss[];
}

const fault = (layer: "seed" | "walk", assertion: Miss["assertion"], detail: string): Miss => ({ layer, promise: "cell", assertion, detail });
/** A throw's name, never its message: a driver's message can carry a row. */
const errorName = (e: unknown) => (e instanceof Error ? e.name : typeof e);

export async function walkCell(adapter: SystemAdapter, cell: Cell, maxPasses: number = WALK_MAX_PASSES): Promise<Walk> {
  let passes = 0;
  const stopped = (faults: readonly Miss[], settled = false): Walk => ({ passes, settled, observations: [], faults });

  try {
    const misses = seedMisses(cell, await adapter.seed(cell));
    if (misses.length > 0) return stopped(misses.map((m) => fault("seed", "seeded", m)));
  } catch (e) {
    return stopped([fault("seed", "threw", `seed threw ${errorName(e)}`)]);
  }

  let settled = false;
  try {
    while (!settled && passes < maxPasses) {
      passes += 1;
      settled = !(await adapter.advance(cell, cell.now));
    }
  } catch (e) {
    return stopped([fault("walk", "threw", `advance threw ${errorName(e)} on pass ${passes}`)]);
  }
  if (!settled) return stopped([fault("walk", "settled", `still moving after ${passes} passes: the walk's cap, not the product`)]);

  try {
    return { passes, settled, observations: await adapter.observe(cell), faults: [] };
  } catch (e) {
    return stopped([fault("walk", "threw", `observe threw ${errorName(e)}`)], true);
  }
}
