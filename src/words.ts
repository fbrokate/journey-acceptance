/**
 * WHAT NO PERSON SHOULD EVER READ. Rules over the words as delivered. They do not prove a sentence true; they refuse the
 * families of sentence that are certainly wrong, and every line rides in the record so a reader can judge the rest.
 */
import type { Kind, WordRule } from "./model.ts";

export const STAND_IN_RULES: readonly WordRule[] = [
  { id: "unfilled_slot", pattern: /\{[A-Za-z_][A-Za-z0-9_]*\}/, why: "an unfilled {slot}" },
  { id: "printed_key", pattern: /\b(?:message|email|copy|text)\.[a-z][A-Za-z0-9]*(?:\.[A-Za-z0-9_]+)+\b/, why: "a copy key printed in place of its words" },
  { id: "code_word", pattern: /\b(?:undefined|null|NaN|Infinity)\b|\[object Object\]/, why: "a code word in a sentence" },
  { id: "draft_marker", pattern: /\b(?:TODO|TBD|FIXME)\b|lorem ipsum|\bplaceholder\b/i, why: "a draft marker" },
];

export interface WordHit {
  readonly rule: string;
  readonly why: string;
  readonly line: string;
}

export function wordHits(lines: readonly string[], kind: Kind, extra: readonly WordRule[] = []): readonly WordHit[] {
  return lines.flatMap((line) =>
    [...STAND_IN_RULES, ...extra]
      .filter((r) => r.appliesTo == null || r.appliesTo(kind))
      // `search` ignores a pattern's `g` and its lastIndex; `test` would skip every second hit of a /g rule.
      .filter((r) => line.search(r.pattern) >= 0)
      .map((r) => ({ rule: r.id, why: r.why, line })),
  );
}
