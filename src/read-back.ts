/**
 * THE READ-BACK: red | green of N, by kind and by day, and every red with its cause.
 *
 * AN ATTRIBUTION says why a cell is red and what was decided about it. It never turns a cell green and never leaves the
 * count: it only separates a red somebody has read from one nobody has. Two ways it goes wrong, both loud:
 *  - `unattributed` a miss no attribution covers;
 *  - `stale`        an attribution no miss answers to. The red is gone, so the note must be too, or it will hide the next.
 */
import type { Assertion, Journey, Layer } from "./model.ts";
import type { CellRecord } from "./record.ts";

export interface Attribution {
  readonly promise: string;
  readonly assertion: Assertion;
  readonly kinds: readonly string[];
  readonly days: readonly number[];
  readonly cause: "product" | "promise" | "instrument";
  readonly because: string;
}

export interface Attributed {
  readonly kind: string;
  readonly day: number;
  readonly layer: Layer;
  readonly promise: string;
  readonly assertion: Assertion;
  readonly detail: string;
  readonly attribution: Attribution | null;
}

export interface ReadBack {
  readonly green: number;
  readonly red: number;
  readonly of: number;
  readonly byKind: Readonly<Record<string, { readonly green: number; readonly of: number }>>;
  readonly byDay: Readonly<Record<string, { readonly green: number; readonly of: number }>>;
  readonly misses: readonly Attributed[];
  readonly unattributed: number;
  readonly stale: readonly string[];
}

const covers = (a: Attribution, m: Pick<Attributed, "promise" | "assertion" | "kind" | "day">) =>
  a.promise === m.promise && a.assertion === m.assertion && a.kinds.includes(m.kind) && a.days.includes(m.day);

export function readBack(records: readonly CellRecord[], attributions: readonly Attribution[] = []): ReadBack {
  const tally = (of: (r: CellRecord) => string) => {
    const out: Record<string, { green: number; of: number }> = {};
    for (const r of records) {
      const t = (out[of(r)] ??= { green: 0, of: 0 });
      t.of += 1;
      if (r.verdict === "green") t.green += 1;
    }
    return out;
  };
  const misses = records.flatMap((r) =>
    r.misses.map((m): Attributed => {
      const at = { kind: r.kind, day: r.day, ...m };
      return { ...at, attribution: attributions.find((a) => covers(a, at)) ?? null };
    }),
  );
  // Checked cell by cell: an attribution over four cells is stale for the one that went green. A cell this run did not
  // walk (a narrowed run) says nothing about its attribution.
  const stale = attributions.flatMap((a) =>
    a.kinds.flatMap((kind) =>
      a.days
        .filter((day) => records.some((r) => r.kind === kind && r.day === day))
        .filter((day) => !misses.some((m) => covers(a, m) && m.kind === kind && m.day === day))
        .map((day) => `${kind} · day ${day} · ${a.promise} · ${a.assertion}`),
    ),
  );
  const green = records.filter((r) => r.verdict === "green").length;
  return {
    green,
    red: records.length - green,
    of: records.length,
    byKind: tally((r) => r.kind),
    byDay: tally((r) => String(r.day)),
    misses,
    unattributed: misses.filter((m) => m.attribution == null).length,
    stale,
  };
}

/** The matrix and its reds, as text. */
export function printReadBack(journey: Journey, records: readonly CellRecord[], attributions: readonly Attribution[] = []): string {
  const b = readBack(records, attributions);
  const days = journey.days.filter((d) => records.some((r) => r.day === d));
  const kinds = journey.kinds.filter((k) => records.some((r) => r.kind === k.id));
  const left = Math.max(6, ...kinds.map((k) => k.id.length)) + 2;
  const col = 9;
  const score = (t: { green: number; of: number } | undefined) => (t == null ? "" : `${t.green}/${t.of}`);
  const row = (head: string, cells: readonly string[]) => `${head.padEnd(left)}${cells.map((c) => c.padEnd(col)).join("")}`.trimEnd();
  const first = records[0];
  const out: string[] = [];

  out.push(`journey: ${journey.id}`);
  if (first != null) out.push(`clock:   ${first.stamp.clock.now} (${first.stamp.clock.source}) · target: ${first.stamp.target}`);
  out.push("");
  out.push(row("", [...days.map((d) => `day ${d}`), "green"]));
  for (const k of kinds) {
    const cells = days.map((d) => {
      const r = records.find((x) => x.kind === k.id && x.day === d);
      return r == null ? "·" : r.verdict === "green" ? "green" : "RED";
    });
    out.push(row(k.id, [...cells, score(b.byKind[k.id])]));
  }
  out.push(row("green", [...days.map((d) => score(b.byDay[String(d)])), `${b.green}/${b.of}`]));
  out.push("");
  out.push(`${b.red} red | ${b.green} green of ${b.of}`);

  if (b.misses.length > 0) {
    out.push("", `reds (${b.misses.length - b.unattributed} attributed, ${b.unattributed} not):`);
    for (const m of b.misses) {
      out.push(`  ${m.kind} · day ${m.day} · ${m.promise} · ${m.assertion}${m.layer === "product" ? "" : ` [${m.layer}: the instrument, not the product]`}`);
      out.push(`    ${m.detail}`);
      const p = journey.promises.find((x) => x.id === m.promise);
      if (p != null) out.push(`    promised: "${p.says}" (${p.ruling})`);
      out.push(m.attribution == null ? "    UNATTRIBUTED" : `    cause: ${m.attribution.cause}. ${m.attribution.because}`);
    }
  }
  if (b.stale.length > 0) out.push("", "stale attributions (the red is gone; delete the note):", ...b.stale.map((s) => `  ${s}`));
  if ((journey.retired ?? []).length > 0) out.push("", "retired, never scored:", ...journey.retired!.map((r) => `  ${r.id} (${r.ruling})`));
  return out.join("\n");
}
