/** The judgement: an observation missing each piece names exactly that piece, and a whole one names nothing. */
import { describe, expect, it } from "vitest";
import { pinnedClock } from "../clock.ts";
import { judgeCell } from "../judge.ts";
import type { Journey, Kind, Observation } from "../model.ts";
import { expectedOf, journeyFaults, owedAt } from "../promise.ts";
import { planCell } from "../seed-plan.ts";
import { wordHits } from "../words.ts";

const a: Kind = { id: "a", what: "a", zone: "UTC" };
const b: Kind = { id: "b", what: "b", zone: "UTC" };
const c: Kind = { id: "c", what: "c", zone: "UTC" };
const DUE = "2026-03-13T08:00:00.000Z";
const journey: Journey = {
  id: "j", fallbackZone: "UTC", kinds: [a, b, c], days: [0, 7],
  promises: [
    {
      id: "note", says: "a note by day 7", ruling: "1", owedFromDay: 7, key: "note",
      expects: ({ kind }) => (kind.id === "a" ? { state: "delivered", deadline: new Date("2026-03-13T09:00:00Z") } : kind.id === "b" ? { state: "withheld", reason: "nothing_due" } : null),
    },
  ],
  retired: [{ id: "old", key: "old", ruling: "2" }],
};
const clock = pinnedClock("2026-03-20T15:00:00Z");
const note = (over: Partial<Observation> = {}): Observation => ({ key: "note", state: "delivered", reason: null, dueAt: DUE, deliveredAt: DUE, lines: ["Hello."], notices: [], ...over });
const held = (over: Partial<Observation> = {}) => note({ state: "withheld", reason: "nothing_due", lines: null, notices: [["Nothing is due."]], ...over });
const codes = (kind: Kind, day: number, seen: readonly Observation[]) => judgeCell(journey, planCell(journey, kind, day, clock), seen).map((m) => `${m.promise}:${m.assertion}`);

describe("a promise owed delivered", () => {
  it("whole: nothing", () => expect(codes(a, 7, [note()])).toEqual([]));
  it("each missing piece, by name", () => {
    expect(codes(a, 7, [])).toEqual(["note:present"]);
    expect(codes(a, 7, [note({ state: "scheduled", lines: null })])).toEqual(["note:delivered"]);
    expect(codes(a, 7, [note({ state: "withheld", reason: "x" })])).toEqual(["note:delivered"]);
    expect(codes(a, 7, [note({ dueAt: null })])).toEqual(["note:by_deadline"]);
    expect(codes(a, 7, [note({ dueAt: "2026-03-13T09:00:00.001Z" })])).toEqual(["note:by_deadline"]);
    expect(codes(a, 7, [note({ dueAt: "2026-03-13T09:00:00.000Z" })])).toEqual([]);
    expect(codes(a, 7, [note({ lines: null })])).toEqual(["note:unread"]);
    expect(codes(a, 7, [note({ lines: [] })])).toEqual(["note:unread"]);
    expect(codes(a, 7, [note({ lines: ["Hi {name}"] })])).toEqual(["note:words"]);
    expect(codes(a, 7, [note(), note()])).toEqual(["note:duplicate"]);
  });
  it("late and not yet due is one fact; late, due and still not out is two", () => {
    expect(codes(a, 7, [note({ state: "scheduled", dueAt: "2026-03-21T08:00:00Z" })])).toEqual(["note:by_deadline"]);
    expect(codes(a, 7, [note({ state: "scheduled", dueAt: "2026-03-14T08:00:00Z" })])).toEqual(["note:by_deadline", "note:delivered"]);
  });
  it("not owed yet: absent is nothing, early is read in full", () => {
    expect(codes(a, 0, [])).toEqual([]);
    expect(codes(a, 0, [note({ lines: ["undefined"] })])).toEqual(["note:words"]);
  });
});

describe("a promise owed withheld", () => {
  it("withheld for its reason and told once: nothing", () => expect(codes(b, 7, [held()])).toEqual([]));
  it("produced, another reason, untold, told twice, told in a stand-in", () => {
    expect(codes(b, 7, [note()])).toEqual(["note:withheld"]);
    expect(codes(b, 7, [held({ reason: "broken" })])).toEqual(["note:withheld"]);
    expect(codes(b, 7, [held({ notices: [] })])).toEqual(["note:told_once"]);
    expect(codes(b, 7, [held({ notices: [["One."], ["Two."]] })])).toEqual(["note:told_once"]);
    expect(codes(b, 7, [held({ notices: [["{reason}"]] })])).toEqual(["note:words"]);
    expect(codes(b, 7, [])).toEqual(["note:present"]);
  });
});

describe("what nobody promised", () => {
  it("delivered to a kind not owed it, under a retired key, under no key at all", () => {
    expect(codes(c, 7, [])).toEqual([]);
    expect(codes(c, 7, [note()])).toEqual(["note:not_owed"]);
    expect(codes(c, 7, [note({ key: "old" })])).toEqual(["old:retired"]);
    expect(codes(c, 7, [note({ key: "new" })])).toEqual(["cell:unregistered"]);
    expect(codes(c, 7, [note({ key: "old", state: "scheduled" })])).toEqual([]);
  });
});

describe("the registry", () => {
  it("is kind × day → expected", () => {
    expect(owedAt(journey, 0)).toEqual([]);
    expect(expectedOf(journey, planCell(journey, b, 7, clock)).map((o) => o.expected.state)).toEqual(["withheld"]);
    expect(expectedOf(journey, planCell(journey, c, 7, clock))).toEqual([]);
  });
  it("names what would make the matrix lie", () => {
    expect(journeyFaults(journey)).toEqual([]);
    const p = journey.promises[0]!;
    const faults = (over: Partial<Journey>) => journeyFaults({ ...journey, ...over }).join("\n");
    expect(faults({ promises: [{ ...p, owedFromDay: 30 }] })).toMatch(/scored by no cell/);
    expect(faults({ promises: [p, p] })).toMatch(/promise "note" is named twice/);
    expect(faults({ promises: [{ ...p, ruling: " " }] })).toMatch(/names no ruling/);
    expect(faults({ retired: [{ id: "x", key: "note", ruling: "2" }] })).toMatch(/key "note" is named twice/);
    expect(faults({ kinds: [{ ...a, days: [] }] })).toMatch(/walked at no day/);
    expect(faults({ kinds: [{ ...a, days: [7, 9] }] })).toMatch(/names day 9/);
    expect(faults({ kinds: [{ ...a, id: "A b" }] })).toMatch(/kebab-case/);
    expect(faults({ days: [] })).toMatch(/needs a kind, a day and a promise/);
  });
});

describe("the words no person should read", () => {
  const hits = (line: string) => wordHits([line], a).map((h) => h.rule);
  it("each rule on its own words, quiet on clean ones", () => {
    expect(hits("Hi {name}")).toEqual(["unfilled_slot"]);
    expect(hits("email.welcome.title")).toEqual(["printed_key"]);
    expect(hits("You saved NaN")).toEqual(["code_word"]);
    expect(hits("[object Object]")).toEqual(["code_word"]);
    expect(hits("TODO: words")).toEqual(["draft_marker"]);
    for (const clean of ["Your plan. Next page", "Open your email. Then reply.", "You spent $1,240.", "It was nullified in November."]) {
      expect(hits(clean), clean).toEqual([]);
    }
  });
  it("a rule of the journey's own, for the kinds it names; a /g pattern hits every time", () => {
    const rule = { id: "own", pattern: /charged/g, why: "x", appliesTo: (k: Kind) => k.id === "b" };
    expect(wordHits(["charged", "charged"], b, [rule]).map((h) => h.rule)).toEqual(["own", "own"]);
    expect(wordHits(["charged"], a, [rule])).toEqual([]);
  });
});
