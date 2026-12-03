/**
 * THE SEED PLAN: every kind at every day, from one clock. Pure.
 *
 * The clock cannot move, so a household ages by moving its own past. Day N is the household-local calendar date of day
 * zero plus N, and day N's MORNING is 08:00 on its wall. Day zero is put at 07:30 local, so "within 24 hours of day zero"
 * falls half an hour before day 1's morning, and a walk of day N runs after that morning plus a slack: the system's own
 * scheduling cadence, inside which anything due at the deadline has gone out in production.
 *
 * A run that opens before today's morning moves day zero one more day back and reads local day N + 1's early hours. Every
 * deadline of day N has still passed, and the record stamps the day the walk really read.
 */
import { HOUR_MS, localDaysBetween, localMorning, type RunClock } from "./clock.ts";
import type { Cell, Journey, Kind } from "./model.ts";
import { cellsOf } from "./promise.ts";

const MINUTE_MS = 60_000;

/** The system's scheduling cadence: what is due at a deadline is delivered within this. */
export const WALK_SLACK_MS = 20 * MINUTE_MS;
/** Day zero sits this long before its own morning. */
export const DAY_ZERO_BEFORE_MORNING_MS = 30 * MINUTE_MS;
/** A day 0 cell is walked this long after day zero. */
export const DAY_ZERO_ELAPSED_MS = 2 * HOUR_MS;
/** The household signed up this long before day zero. */
export const SIGN_UP_BEFORE_DAY_ZERO_MS = HOUR_MS;

export function planCell(journey: Pick<Journey, "fallbackZone">, kind: Kind, day: number, clock: RunClock): Cell {
  if (!Number.isInteger(day) || day < 0) throw new RangeError(`day ${day} is not a whole number of days`);
  const { now } = clock;
  const zone = kind.zone ?? journey.fallbackZone;
  let dayZeroAt: Date;
  if (day === 0) {
    dayZeroAt = new Date(now.getTime() - DAY_ZERO_ELAPSED_MS);
  } else {
    const morningPassed = now.getTime() >= localMorning(now, zone, 0).getTime() + WALK_SLACK_MS;
    dayZeroAt = new Date(localMorning(now, zone, -(morningPassed ? day : day + 1)).getTime() - DAY_ZERO_BEFORE_MORNING_MS);
  }
  return {
    kind,
    day,
    zone,
    dayZeroAt,
    signedUpAt: new Date(dayZeroAt.getTime() - SIGN_UP_BEFORE_DAY_ZERO_MS),
    dayIndex: localDaysBetween(dayZeroAt, now, zone),
    now,
  };
}

/** Every cell of the journey. */
export function seedPlan(journey: Journey, clock: RunClock): readonly Cell[] {
  return cellsOf(journey).map(({ kind, day }) => planCell(journey, kind, day, clock));
}

/** What the adapter reads BACK from the system after seeding a cell. Read it; never echo the plan. */
export interface SeedFacts {
  readonly exists: boolean;
  readonly dayZeroAt: Date | null;
  readonly zone: string | null;
  /** What the journey had already written for this household. Owed zero: each cell starts at nothing. */
  readonly residue: number;
}

/** Why the seeded household is not the cell it claims to be. Empty = seeded. */
export function seedMisses(cell: Cell, facts: SeedFacts): readonly string[] {
  if (!facts.exists) return ["the household is not on file"];
  const misses: string[] = [];
  if (facts.dayZeroAt?.getTime() !== cell.dayZeroAt.getTime()) misses.push(`day zero is ${facts.dayZeroAt?.toISOString() ?? "unset"}, planned ${cell.dayZeroAt.toISOString()}`);
  if (facts.zone !== cell.kind.zone) misses.push(`zone is ${facts.zone ?? "none"}, the kind holds ${cell.kind.zone ?? "none"}`);
  if (facts.residue !== 0) misses.push(`${facts.residue} row(s) left by an earlier walk`);
  return misses;
}
