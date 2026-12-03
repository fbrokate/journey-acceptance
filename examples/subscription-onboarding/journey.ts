/** THE JOURNEY: three kinds of household, four days, five promises. This file is the whole of what the product promised. */
import { DAY_MS, HOUR_MS, localMorning } from "../../src/clock.ts";
import type { Journey, Kind } from "../../src/model.ts";
import type { Attribution } from "../../src/read-back.ts";

export interface SubscriptionKind extends Kind {
  readonly seats: number;
  readonly paidBy: "card" | "gift_code";
}

export const KINDS: readonly SubscriptionKind[] = [
  { id: "solo", what: "one person, paying by card", zone: "America/New_York", seats: 1, paidBy: "card" },
  { id: "family", what: "four seats, paying by card, half a day ahead of UTC", zone: "Pacific/Auckland", seats: 4, paidBy: "card" },
  { id: "gifted", what: "one person, somebody else paid, no zone on file", zone: null, seats: 1, paidBy: "gift_code" },
];

export function subscriptionKind(id: string): SubscriptionKind {
  const kind = KINDS.find((k) => k.id === id);
  if (kind == null) throw new Error(`no kind "${id}"`);
  return kind;
}

const paysByCard = (kind: Kind) => subscriptionKind(kind.id).paidBy === "card";

export const JOURNEY: Journey = {
  id: "subscription-onboarding",
  fallbackZone: "UTC",
  kinds: KINDS,
  days: [0, 1, 7, 28],
  promises: [
    {
      id: "welcome",
      says: "We will say hello within the hour.",
      ruling: "onboarding decisions, 1",
      owedFromDay: 0,
      key: "email:welcome",
      expects: ({ dayZeroAt }) => ({ state: "delivered", deadline: new Date(dayZeroAt.getTime() + HOUR_MS) }),
    },
    {
      id: "setup-guide",
      says: "Your setup guide arrives within a day.",
      ruling: "onboarding decisions, 2",
      owedFromDay: 1,
      key: "email:setup_guide",
      expects: ({ dayZeroAt }) => ({ state: "delivered", deadline: new Date(dayZeroAt.getTime() + DAY_MS) }),
    },
    {
      id: "seats-ready",
      says: "If you bought seats for others, they are ready within a day.",
      ruling: "onboarding decisions, 3",
      owedFromDay: 1,
      key: "email:seats_ready",
      // Not owed to a household with one seat: delivered to one, it is a red.
      expects: ({ kind, dayZeroAt }) => (subscriptionKind(kind.id).seats > 1 ? { state: "delivered", deadline: new Date(dayZeroAt.getTime() + DAY_MS) } : null),
    },
    {
      id: "first-week-summary",
      says: "Your first week, on the morning of your seventh day.",
      ruling: "onboarding decisions, 4",
      owedFromDay: 7,
      key: "email:first_week_summary",
      expects: ({ dayZeroAt, zone }) => ({ state: "delivered", deadline: localMorning(dayZeroAt, zone, 7) }),
    },
    {
      id: "first-receipt",
      says: "Your first receipt on the morning of day 28. If nobody charged you, we will say so once.",
      ruling: "onboarding decisions, 5, amended by 8",
      owedFromDay: 28,
      key: "email:receipt",
      expects: ({ kind, dayZeroAt, zone }) =>
        paysByCard(kind) ? { state: "delivered", deadline: localMorning(dayZeroAt, zone, 28) } : { state: "withheld", reason: "no_payment_method" },
    },
  ],
  retired: [{ id: "daily-tip", key: "email:daily_tip", ruling: "onboarding decisions, 7: we stopped promising a tip a day" }],
  wordRules: [
    { id: "charged_a_gift", pattern: /\byour card was charged\b/i, why: "a gifted household told its card was charged", appliesTo: (kind) => !paysByCard(kind) },
  ],
};

/** The reds somebody has read, and what they found. Delete a line when its red goes; a stale one fails the example. */
export const ATTRIBUTIONS: readonly Attribution[] = [
  {
    promise: "first-week-summary",
    assertion: "by_deadline",
    kinds: ["solo", "family"],
    days: [7, 28],
    cause: "product",
    because: "The summary is due at a daily 08:00 UTC job, not on the household's own morning (system.ts, SummaryClock).",
  },
];
