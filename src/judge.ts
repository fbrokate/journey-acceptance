/**
 * THE JUDGEMENT: a cell and what was observed → every miss. Pure; reads no clock and no system.
 *
 * Judged by the REGISTRY's list, never by what the system happens to hold: an owed item that is absent is a miss. And
 * whatever was delivered, owed yet or early, is read in full.
 */
import type { Assertion, Cell, Journey, Miss, Observation } from "./model.ts";
import { expectedOf } from "./promise.ts";
import { wordHits } from "./words.ts";

export function judgeCell(journey: Journey, cell: Cell, observations: readonly Observation[]): readonly Miss[] {
  const misses: Miss[] = [];
  const miss = (promise: string, assertion: Assertion, detail: string) => misses.push({ layer: "product", promise, assertion, detail });
  const readWords = (promise: string, lines: readonly string[] | null, what: string) => {
    if (lines == null || lines.length === 0) return miss(promise, "unread", `${what} carried no words to read`);
    for (const h of wordHits(lines, cell.kind, journey.wordRules)) miss(promise, "words", `${h.rule}, ${h.why}: "${h.line}"`);
  };
  const owed = new Map(expectedOf(journey, cell).map((o) => [o.promise.id, o.expected]));

  for (const promise of journey.promises) {
    const seen = observations.filter((o) => o.key === promise.key);
    const o = seen[0];
    if (seen.length > 1) miss(promise.id, "duplicate", `${seen.length} observations under "${promise.key}"; the first is judged`);
    const expected = owed.get(promise.id);

    if (expected == null) {
      // Not owed at this day. Not owed to this KIND at any day, yet delivered, is a red of its own.
      if (o?.state !== "delivered") continue;
      if (promise.expects(cell) == null) miss(promise.id, "not_owed", `delivered to ${cell.kind.id}, which is not owed it`);
      readWords(promise.id, o.lines, promise.key);
      continue;
    }
    if (o == null) {
      miss(promise.id, "present", `nothing on file under "${promise.key}" at day ${cell.dayIndex}`);
      continue;
    }
    if (expected.state === "withheld") {
      if (o.state !== "withheld" || o.reason !== expected.reason) {
        miss(promise.id, "withheld", `is ${o.state}${o.reason == null ? "" : ` (${o.reason})`}; owed withheld for ${expected.reason}`);
        continue;
      }
      if (o.notices.length !== 1) miss(promise.id, "told_once", `told ${o.notices.length} time(s); owed exactly once`);
      for (const notice of o.notices) readWords(promise.id, notice, `${promise.key}'s notice`);
      continue;
    }
    // The due date, not the delivery instant: a seeded household's past is walked today, so everything is delivered
    // today. What the product will do on the day is what its own clock says is due.
    const late = o.dueAt != null && Date.parse(o.dueAt) > expected.deadline.getTime();
    if (o.dueAt == null) miss(promise.id, "by_deadline", "the system holds no due date for it");
    else if (late) miss(promise.id, "by_deadline", `due ${o.dueAt}, promised by ${expected.deadline.toISOString()}`);
    if (o.state !== "delivered") {
      // Late and not yet due is one fact, already named. Whether the run opened before or after the late hour must not
      // change the count.
      if (late && o.state === "scheduled" && Date.parse(o.dueAt!) > cell.now.getTime()) continue;
      miss(promise.id, "delivered", `is ${o.state}${o.reason == null ? "" : ` (${o.reason})`} at day ${cell.dayIndex}`);
      continue;
    }
    readWords(promise.id, o.lines, promise.key);
  }

  const live = new Set(journey.promises.map((p) => p.key));
  for (const o of observations) {
    if (live.has(o.key) || o.state !== "delivered") continue;
    const retired = journey.retired?.find((r) => r.key === o.key);
    if (retired != null) miss(retired.id, "retired", `still delivered under "${o.key}" (${retired.ruling})`);
    else miss("cell", "unregistered", `delivered under "${o.key}", which no promise names`);
  }
  return misses;
}
