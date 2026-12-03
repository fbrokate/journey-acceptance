/**
 * THE TOY PRODUCT: a household subscription, in memory. It stands where your product stands. It knows nothing of kinds,
 * days or promises: it holds households, its jobs queue and send messages, and its clock says when each is due.
 *
 * ⚠ It ships with ONE deliberate defect, {@link SummaryClock} `daily_utc_job`, so the example has reds to read.
 */
import { DAY_MS, HOUR_MS, localMorning } from "../../src/clock.ts";

const MINUTE_MS = 60_000;

/**
 * When the first-week summary is due.
 *  - `daily_utc_job`   THE DEFECT: one job a day at 08:00 UTC picks up every household at least seven full days old. A
 *                      household whose morning comes after its sign-up hour but before the next 08:00 UTC waits a day.
 *                      It reads correctly to anyone testing from UTC, and to anyone clicking through it on any day.
 *  - `household_clock` the cure: 08:00 on the household's own wall, seven calendar days after day zero.
 */
export type SummaryClock = "daily_utc_job" | "household_clock";

export type MessageKey = "email:welcome" | "email:setup_guide" | "email:seats_ready" | "email:first_week_summary" | "email:receipt";

export interface Household {
  readonly id: string;
  readonly signedUpAt: Date;
  readonly dayZeroAt: Date;
  /** Null when the person never told us; the product then reads UTC. */
  readonly zone: string | null;
  readonly name: string;
  readonly seats: number;
  /** "card", or "gift_code" when somebody else paid. */
  readonly paidBy: "card" | "gift_code";
}

export interface Message {
  readonly key: MessageKey;
  readonly dueAt: Date;
  sentAt: Date | null;
  lines: readonly string[] | null;
  withheldFor: string | null;
  readonly notices: (readonly string[])[];
}

export class SubscriptionSystem {
  readonly #households = new Map<string, Household>();
  readonly #messages = new Map<string, Message[]>();
  readonly #summaryClock: SummaryClock;

  constructor(options: { readonly summaryClock: SummaryClock }) {
    this.#summaryClock = options.summaryClock;
  }

  put(household: Household): void {
    this.#households.set(household.id, household);
  }

  household(id: string): Household | null {
    return this.#households.get(id) ?? null;
  }

  messages(id: string): readonly Message[] {
    return this.#messages.get(id) ?? [];
  }

  eraseMessages(id: string): void {
    this.#messages.delete(id);
  }

  /** One pass of the jobs for one household: queue what is missing, then send the one thing that is ready. */
  runJobs(id: string, now: Date): boolean {
    const h = this.#households.get(id);
    if (h == null) return false;
    const box = this.#messages.get(id) ?? [];
    this.#messages.set(id, box);
    let moved = false;
    for (const { key, dueAt } of this.#schedule(h)) {
      if (box.some((m) => m.key === key)) continue;
      box.push({ key, dueAt, sentAt: null, lines: null, withheldFor: null, notices: [] });
      moved = true;
    }
    for (const m of box) {
      if (m.sentAt != null || m.withheldFor != null || m.dueAt.getTime() > now.getTime()) continue;
      if (m.key === "email:receipt" && h.paidBy === "gift_code") {
        m.withheldFor = "no_payment_method";
        m.notices.push([`Hi ${h.name}, your first month was a gift.`, "There is nothing to pay and no receipt to keep."]);
        return true;
      }
      m.lines = this.#words(m.key, h);
      m.sentAt = now;
      // One send a pass, as a worker with a concurrency of one: the walk has to run until nothing moves.
      return true;
    }
    return moved;
  }

  #schedule(h: Household): readonly { readonly key: MessageKey; readonly dueAt: Date }[] {
    const zone = h.zone ?? "UTC";
    return [
      { key: "email:welcome", dueAt: new Date(h.dayZeroAt.getTime() + 5 * MINUTE_MS) },
      { key: "email:setup_guide", dueAt: new Date(h.dayZeroAt.getTime() + 20 * HOUR_MS) },
      ...(h.seats > 1 ? [{ key: "email:seats_ready" as const, dueAt: new Date(h.dayZeroAt.getTime() + 20 * HOUR_MS) }] : []),
      { key: "email:first_week_summary", dueAt: this.#summaryClock === "household_clock" ? localMorning(h.dayZeroAt, zone, 7) : nextUtcJob(new Date(h.dayZeroAt.getTime() + 7 * DAY_MS)) },
      { key: "email:receipt", dueAt: localMorning(h.dayZeroAt, zone, 28) },
    ];
  }

  #words(key: MessageKey, h: Household): readonly string[] {
    switch (key) {
      case "email:welcome":
        return [`Hi ${h.name}, you are in.`];
      case "email:setup_guide":
        return [`Hi ${h.name}, here is how to set up your home.`, "It takes about ten minutes."];
      case "email:seats_ready":
        return [`Your ${h.seats} seats are ready.`, "Share them from your settings page."];
      case "email:first_week_summary":
        return [`Hi ${h.name}, here is your first week.`];
      case "email:receipt":
        return [`Hi ${h.name}, here is your first receipt.`];
    }
  }
}

/** The next 08:00 UTC at or after an instant. */
function nextUtcJob(at: Date): Date {
  const today = Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate(), 8);
  return new Date(today >= at.getTime() ? today : today + DAY_MS);
}
