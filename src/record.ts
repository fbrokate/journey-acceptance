/**
 * THE RECORD: one cell, as read and as judged. `<out>/<kind>/day-<n>.json`. A red is argued from this file, so it carries
 * what was seen (every line), what was expected, and which clock, code and target produced it.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { RunClock } from "./clock.ts";
import type { Cell, Expected, Journey, Miss } from "./model.ts";
import { expectedOf } from "./promise.ts";
import type { Walk } from "./walk.ts";

/** Bump on any change a reader of old records would misread. */
export const RECORD_SCHEMA = 1 as const;

export interface RunStamp {
  readonly clock: { readonly now: string; readonly source: RunClock["source"] };
  readonly target: string;
  readonly gitHead: string | null;
  /** Uncommitted changes when the run opened: the head alone does not name the code under proof. Null = unknown. */
  readonly dirty: boolean | null;
}

export interface CellRecord {
  readonly schema: typeof RECORD_SCHEMA;
  readonly journey: string;
  readonly kind: string;
  readonly day: number;
  readonly dayIndex: number;
  readonly zone: string;
  readonly dayZeroAt: string;
  readonly stamp: RunStamp & { readonly recordedAt: string };
  readonly expected: readonly { readonly promise: string; readonly state: Expected["state"]; readonly deadline: string | null; readonly reason: string | null }[];
  readonly walk: Pick<Walk, "passes" | "settled" | "observations">;
  readonly verdict: "green" | "red";
  readonly misses: readonly Miss[];
}

function git(args: readonly string[], cwd: string): string | null {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

export function runStamp(clock: RunClock, target: string, cwd: string = process.cwd()): RunStamp {
  const status = git(["status", "--porcelain"], cwd);
  return {
    clock: { now: clock.now.toISOString(), source: clock.source },
    target,
    gitHead: git(["rev-parse", "HEAD"], cwd),
    dirty: status == null ? null : status !== "",
  };
}

export function recordCell(journey: Journey, cell: Cell, walk: Walk, misses: readonly Miss[], stamp: RunStamp, recordedAt: Date): CellRecord {
  return {
    schema: RECORD_SCHEMA,
    journey: journey.id,
    kind: cell.kind.id,
    day: cell.day,
    dayIndex: cell.dayIndex,
    zone: cell.zone,
    dayZeroAt: cell.dayZeroAt.toISOString(),
    stamp: { ...stamp, recordedAt: recordedAt.toISOString() },
    expected: expectedOf(journey, cell).map(({ promise, expected: e }) => ({
      promise: promise.id,
      state: e.state,
      deadline: e.state === "delivered" ? e.deadline.toISOString() : null,
      reason: e.state === "withheld" ? e.reason : null,
    })),
    walk: { passes: walk.passes, settled: walk.settled, observations: walk.observations },
    verdict: misses.length === 0 ? "green" : "red",
    misses,
  };
}

export function writeRecord(outDir: string, record: CellRecord): string {
  const file = path.join(outDir, record.kind, `day-${record.day}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(record, null, 2)}\n`);
  return file;
}
