/**
 * `npm run accept:example`                 the matrix on a pinned instant: the same output every time
 * `npm run accept:example -- --wall`       the same journey on the wall clock
 * `npm run accept:example -- --fixed`      with the defect cured: the matrix goes green, and the notes go stale
 * `npm run accept:example -- --strict`     any red fails
 *
 * Exits 1 on a red nobody has attributed, and on an attribution whose red is gone. Records land in acceptance-out/.
 */
import path from "node:path";
import { openClock, pinnedClock } from "../../src/clock.ts";
import { printReadBack, readBack } from "../../src/read-back.ts";
import { RunRefused, runJourney } from "../../src/run.ts";
import { inMemoryAdapter } from "./adapter.ts";
import { ATTRIBUTIONS, JOURNEY } from "./journey.ts";

// UTC before the first date is read. The harness still checks it.
process.env.TZ = "UTC";

/** Twelve days after New York's clocks changed, so day 28 reaches back across the change. */
export const EXAMPLE_NOW = "2026-03-20T15:00:00Z";

async function main(): Promise<number> {
  const flags = process.argv.slice(2);
  const unknown = flags.filter((f) => !["--wall", "--fixed", "--strict"].includes(f));
  if (unknown.length > 0) {
    console.error(`unknown: ${unknown.join(" ")} (want --wall, --fixed, --strict)`);
    return 2;
  }
  const wall = flags.includes("--wall");
  const fixed = flags.includes("--fixed");
  const clock = wall || (process.env.ACCEPT_NOW ?? "") !== "" ? openClock() : pinnedClock(EXAMPLE_NOW);
  const adapter = inMemoryAdapter(fixed ? "household_clock" : "daily_utc_job");
  const records = await runJourney(JOURNEY, adapter, { clock, proof: wall, outDir: path.resolve("acceptance-out") });
  console.log(printReadBack(JOURNEY, records, ATTRIBUTIONS));
  const b = readBack(records, ATTRIBUTIONS);
  return b.unattributed > 0 || b.stale.length > 0 || (flags.includes("--strict") && b.red > 0) ? 1 : 0;
}

main().then(
  (code) => {
    process.exitCode = code;
  },
  (e: unknown) => {
    console.error(e instanceof RunRefused ? e.message : e);
    process.exitCode = 1;
  },
);
