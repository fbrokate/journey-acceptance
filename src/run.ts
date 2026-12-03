/** One run: one clock, every cell, in order, one at a time. */
import type { SystemAdapter } from "./adapter.ts";
import { clockRefusal, type RunClock } from "./clock.ts";
import { judgeCell } from "./judge.ts";
import type { Cell, Journey } from "./model.ts";
import { journeyFaults } from "./promise.ts";
import { recordCell, runStamp, writeRecord, type CellRecord, type RunStamp } from "./record.ts";
import { seedPlan } from "./seed-plan.ts";
import { walkCell } from "./walk.ts";

export interface RunOptions {
  readonly clock: RunClock;
  /** Refuse a pinned clock. */
  readonly proof?: boolean;
  /** Other suites' clock pins, refused by a proof. */
  readonly foreignPins?: readonly string[];
  /** Where records are written; none when absent. */
  readonly outDir?: string;
  readonly maxPasses?: number;
  readonly env?: Readonly<Record<string, string | undefined>>;
}

export class RunRefused extends Error {
  override readonly name = "RunRefused";
}

/** Throw when this run could not be believed: an unsound journey, the wrong clock, or a target it must not write. */
export function assertRunnable(journey: Journey, adapter: SystemAdapter, options: RunOptions): void {
  const { env = process.env, proof, foreignPins, clock } = options;
  const faults = journeyFaults(journey);
  if (faults.length > 0) throw new RunRefused(`the journey is unsound:\n${faults.map((f) => `  ${f}`).join("\n")}`);
  if (proof === true && clock.source !== "wall") throw new RunRefused("refused: a proof runs on the wall clock");
  const refusal = clockRefusal(env, { ...(proof == null ? {} : { proof }), ...(foreignPins == null ? {} : { foreignPins }) }) ?? adapter.refusal();
  if (refusal != null) throw new RunRefused(refusal);
}

/** Seed, walk, judge and record ONE cell. A miss of the instrument stops the judgement: the product was not scored. */
export async function scoreCell(journey: Journey, adapter: SystemAdapter, cell: Cell, stamp: RunStamp, options: Pick<RunOptions, "outDir" | "maxPasses">): Promise<CellRecord> {
  const walk = await walkCell(adapter, cell, options.maxPasses);
  const misses = walk.faults.length > 0 ? walk.faults : judgeCell(journey, cell, walk.observations);
  const record = recordCell(journey, cell, walk, misses, stamp, new Date());
  if (options.outDir != null) writeRecord(options.outDir, record);
  return record;
}

export async function runJourney(journey: Journey, adapter: SystemAdapter, options: RunOptions): Promise<readonly CellRecord[]> {
  assertRunnable(journey, adapter, options);
  const stamp = runStamp(options.clock, adapter.target);
  const records: CellRecord[] = [];
  for (const cell of seedPlan(journey, options.clock)) records.push(await scoreCell(journey, adapter, cell, stamp, options));
  return records;
}
