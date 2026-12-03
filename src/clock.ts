/**
 * THE CLOCK. One instant is read when a run opens and every cell of that run uses it. Nothing else in the harness
 * calls `Date.now()` or `new Date()` without an argument, except the stamp that says when a record was written.
 *
 * Two sources:
 *  - `wall`   the machine's clock, read once. This is the proof: a matrix that is green only on a pinned instant has
 *             proven one instant.
 *  - `pinned` an instant handed in (`ACCEPT_NOW`). Repeatable output for the instrument's own tests, for an example,
 *             and for replaying a red. A run that must be the proof refuses it ({@link clockRefusal}).
 *
 * The clock never moves. A household AGES by having its own past moved back (`seed-plan.ts`), so the system under test
 * runs on the same clock it runs on in production, with no fake timers inside it.
 */

const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

/** The environment variable that pins a run. Empty or absent means the wall clock. */
export const CLOCK_PIN = "ACCEPT_NOW";

export interface RunClock {
  readonly now: Date;
  readonly source: "wall" | "pinned";
}

type Env = Readonly<Record<string, string | undefined>>;

/** An instant with a zone, to the second or finer. A bare date or a local time is refused: it means two instants. */
const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;

export function pinnedClock(instant: string): RunClock {
  const now = new Date(instant);
  // The round trip refuses a date that only looks real: `new Date("2026-02-30T…Z")` is 2 March, not an error.
  if (!INSTANT.test(instant) || Number.isNaN(now.getTime()) || now.toISOString().slice(0, 19) !== instant.slice(0, 19)) {
    throw new Error(`${CLOCK_PIN}="${instant}" is not a UTC instant (want 2026-03-20T15:00:00Z)`);
  }
  return { now, source: "pinned" };
}

/** Open the run's clock: the pin when the environment sets one, else the wall, read once. */
export function openClock(env: Env = process.env): RunClock {
  const pin = env[CLOCK_PIN];
  return pin == null || pin === "" ? { now: new Date(), source: "wall" } : pinnedClock(pin);
}

/**
 * Why a run may not start, or null.
 *  - The process is not in UTC. A harness in the developer's zone agrees with the developer's bugs.
 *  - `proof` is asked for and the clock is pinned, or one of `foreignPins` is set. Another suite's clock pin inherited
 *    through a shell or an .env file is the usual way a proof quietly stops being one, so name every such variable.
 */
export function clockRefusal(
  env: Env,
  options: { readonly proof?: boolean; readonly foreignPins?: readonly string[]; readonly zoneOffsetMinutes?: readonly number[] } = {},
): string | null {
  // Two instants, half a year apart: a zone that reads +0 in winter may read +1 in summer.
  const offsets = options.zoneOffsetMinutes ?? [new Date(Date.UTC(2026, 0, 1)), new Date(Date.UTC(2026, 6, 1))].map((d) => d.getTimezoneOffset());
  if (offsets.some((o) => o !== 0)) return "refused: the process is not in UTC. Run it with TZ=UTC.";
  if (options.proof === true) {
    for (const name of [CLOCK_PIN, ...(options.foreignPins ?? [])]) {
      if (env[name] != null && env[name] !== "") return `refused: ${name}="${env[name]}" is set. A proof runs on the wall clock; empty it.`;
    }
  }
  return null;
}

// ── A household's calendar, in its own zone ─────────────────────────────────────────────────────────────────────────

/** Milliseconds a zone is ahead of UTC at an instant. */
function zoneAheadMs(at: Date, zone: string): number {
  // The sv-SE locale prints "2026-03-20 15:00:00", which reads back without a parser of its own.
  const local = at.toLocaleString("sv-SE", { timeZone: zone, hourCycle: "h23" });
  return Date.parse(`${local.replace(" ", "T")}Z`) - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a local wall time names in a zone. A wall time skipped by a clock change lands just after the skip. */
function localInstant(year: number, month0: number, day: number, hour: number, zone: string): Date {
  const wall = Date.UTC(year, month0, day, hour);
  const first = new Date(wall - zoneAheadMs(new Date(wall), zone));
  return new Date(wall - zoneAheadMs(first, zone));
}

/** "2026-03-20": the date on the household's wall at an instant. */
export function localDate(at: Date, zone: string): string {
  return at.toLocaleString("sv-SE", { timeZone: zone, hourCycle: "h23" }).slice(0, 10);
}

/** `hour`:00 on the local date `days` after `from`'s local date. Calendar days, so it holds across a clock change. */
export function localHour(from: Date, zone: string, days: number, hour: number): Date {
  const [y, m, d] = localDate(from, zone).split("-").map(Number) as [number, number, number];
  return localInstant(y, m - 1, d + days, hour, zone);
}

/** The hour a household's morning starts: the end of its quiet hours. */
export const MORNING_HOUR = 8;

export function localMorning(from: Date, zone: string, days: number): Date {
  return localHour(from, zone, days, MORNING_HOUR);
}

/** Whole calendar days between two instants, as the household's wall counts them. */
export function localDaysBetween(from: Date, to: Date, zone: string): number {
  return Math.round((Date.parse(localDate(to, zone)) - Date.parse(localDate(from, zone))) / DAY_MS);
}
