/** THE MODEL: kinds, days, promises, and what a system under test is seen to hold. Types only. */

/** One kind of household. A kind is a SHAPE the system reads differently, never a persona's story. */
export interface Kind {
  /** Its name on the command line, in a record's path and in the matrix. */
  readonly id: string;
  readonly what: string;
  /** Its zone, or null when the system holds none for it (the journey's fallback zone is then its calendar). */
  readonly zone: string | null;
  /** The days it is walked at; every day when absent. A day it cannot be is not a cell, so it is never counted. */
  readonly days?: readonly number[];
}

/** One household of one kind at one age: what the seed plan writes and the walk reads. All from the run's one clock. */
export interface Cell {
  readonly kind: Kind;
  readonly day: number;
  /** The zone its calendar is read in. */
  readonly zone: string;
  readonly signedUpAt: Date;
  /** Where the journey starts counting. */
  readonly dayZeroAt: Date;
  /** The local day the walk actually reads: `day`, or one more when the run opens before that day's morning. */
  readonly dayIndex: number;
  readonly now: Date;
}

/** One thing the system holds for the household that a person was, or will be, reached by. */
export interface Observation {
  /** The key a promise looks it up by. */
  readonly key: string;
  readonly state: "scheduled" | "delivered" | "withheld";
  /** Why it is withheld, as the system says it. */
  readonly reason: string | null;
  /** When the system's own clock owes it. Held to the promise's deadline. */
  readonly dueAt: string | null;
  readonly deliveredAt: string | null;
  /** The words as the person reads them. Null when they could not be read back: that is a miss, never an empty pass. */
  readonly lines: readonly string[] | null;
  /** For a withheld item: every notice that told the person. Owed exactly one. */
  readonly notices: readonly (readonly string[])[];
}

/** What one promise expects of one cell. */
export type Expected =
  | { readonly state: "delivered"; readonly deadline: Date }
  /** Not produced for this kind, on purpose: withheld for a named reason, and the person told once. */
  | { readonly state: "withheld"; readonly reason: string };

/** A product promise. */
export interface ProductPromise {
  readonly id: string;
  /** The sentence a person was told. */
  readonly says: string;
  /** Where the sentence was decided, so a red is read against the decision before the code. */
  readonly ruling: string;
  /** The day it is owed by. At that day and every later one, it holds. */
  readonly owedFromDay: number;
  /** The observation key that answers it. */
  readonly key: string;
  /** What it expects of a cell, or null when this kind is not owed it. */
  readonly expects: (cell: Pick<Cell, "kind" | "zone" | "dayZeroAt">) => Expected | null;
}

/** A promise no longer made. Never scored, and anything still delivered under its key is a red: the design is retired. */
export interface RetiredPromise {
  readonly id: string;
  readonly key: string;
  readonly ruling: string;
}

/** A pattern no person should ever read. */
export interface WordRule {
  readonly id: string;
  readonly pattern: RegExp;
  readonly why: string;
  /** The kinds it applies to; every kind when absent. */
  readonly appliesTo?: (kind: Kind) => boolean;
}

export interface Journey {
  readonly id: string;
  readonly kinds: readonly Kind[];
  readonly days: readonly number[];
  readonly promises: readonly ProductPromise[];
  readonly retired?: readonly RetiredPromise[];
  /** Added to the harness's own rules (`words.ts`). */
  readonly wordRules?: readonly WordRule[];
  /** The calendar of a kind with no zone on file: whatever the system itself falls back to. */
  readonly fallbackZone: string;
}

/** Where a red came from. A seed or walk red is the instrument's, and says nothing about the product. */
export type Layer = "seed" | "walk" | "product";

export type Assertion =
  | "seeded" // the cell is the household it claims to be
  | "settled" // the walk ran until nothing moved
  | "threw" // the adapter threw
  | "present" // the promised thing is on file
  | "delivered" // it reached the person
  | "by_deadline" // the system's own due date honours the promise
  | "withheld" // withheld for the reason the promise names, and never produced
  | "told_once" // a withheld item was told exactly once
  | "unread" // its words could not be read back
  | "words" // a stand-in or a false sentence printed
  | "not_owed" // delivered to a kind that is not owed it
  | "retired" // delivered under a retired promise
  | "unregistered" // delivered under a key no promise names
  | "duplicate"; // two observations under one key

export interface Miss {
  readonly layer: Layer;
  /** The promise's id, or "cell" when the miss is the whole cell's. */
  readonly promise: string;
  readonly assertion: Assertion;
  readonly detail: string;
}
