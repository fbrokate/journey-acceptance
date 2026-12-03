/**
 * THE REGISTRY: `kind × day → expected observations`. Pure. A promise is data plus one function of a cell, so the whole
 * matrix of expectations can be printed, diffed and reviewed without running anything.
 */
import type { Expected, Journey, Kind, ProductPromise } from "./model.ts";

/** The promises owed at a day, in the journey's order. */
export function owedAt(journey: Journey, day: number): readonly ProductPromise[] {
  return journey.promises.filter((p) => p.owedFromDay <= day);
}

/** A kind at a day it can be. */
export function cellApplies(kind: Kind, day: number): boolean {
  return kind.days == null || kind.days.includes(day);
}

/** Every (kind, day) the journey walks, kinds in order, days in order. */
export function cellsOf(journey: Journey): readonly { readonly kind: Kind; readonly day: number }[] {
  return journey.kinds.flatMap((kind) => journey.days.filter((day) => cellApplies(kind, day)).map((day) => ({ kind, day })));
}

export interface Owed {
  readonly promise: ProductPromise;
  readonly expected: Expected;
}

/** What one cell is owed. */
export function expectedOf(journey: Journey, cell: Parameters<ProductPromise["expects"]>[0] & { readonly day: number }): readonly Owed[] {
  return owedAt(journey, cell.day).flatMap((promise) => {
    const expected = promise.expects(cell);
    return expected == null ? [] : [{ promise, expected }];
  });
}

/**
 * The faults that make a matrix lie before it runs, in words. Empty = the journey is sound.
 *
 * A promise owed from a day nobody walks is the quiet one: it is never scored, and the count stays green.
 */
export function journeyFaults(journey: Journey): readonly string[] {
  const faults: string[] = [];
  const twice = (what: string, ids: readonly (string | number)[]) => {
    for (const id of new Set(ids.filter((x, i) => ids.indexOf(x) !== i))) faults.push(`${what} "${id}" is named twice`);
  };
  twice("kind", journey.kinds.map((k) => k.id));
  twice("day", journey.days);
  twice("promise", [...journey.promises.map((p) => p.id), ...(journey.retired ?? []).map((p) => p.id)]);
  twice("observation key", [...journey.promises.map((p) => p.key), ...(journey.retired ?? []).map((p) => p.key)]);
  if (journey.kinds.length === 0 || journey.days.length === 0 || journey.promises.length === 0) faults.push("a journey needs a kind, a day and a promise");
  for (const day of journey.days) if (!Number.isInteger(day) || day < 0) faults.push(`day ${day} is not a whole number of days`);
  for (const kind of journey.kinds) {
    if (!/^[a-z0-9][a-z0-9-]*$/.test(kind.id)) faults.push(`kind "${kind.id}" is not kebab-case; it names a folder`);
    if (!journey.days.some((day) => cellApplies(kind, day))) faults.push(`kind "${kind.id}" is walked at no day`);
    for (const day of kind.days ?? []) if (!journey.days.includes(day)) faults.push(`kind "${kind.id}" names day ${day}, which the journey does not walk`);
  }
  for (const p of journey.promises) {
    const scored = cellsOf(journey).some(({ kind, day }) => day >= p.owedFromDay && p.expects({ kind, zone: kind.zone ?? journey.fallbackZone, dayZeroAt: new Date(0) }) != null);
    if (!scored) faults.push(`promise "${p.id}" is scored by no cell`);
    if (p.ruling.trim() === "") faults.push(`promise "${p.id}" names no ruling: a red could not be read against one`);
  }
  return faults;
}
