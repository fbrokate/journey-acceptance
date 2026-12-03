/** THE IN-MEMORY ADAPTER: the toy product, seeded, run and read. Nothing here knows what was promised. */
import type { SystemAdapter } from "../../src/adapter.ts";
import type { Observation } from "../../src/model.ts";
import { subscriptionKind } from "./journey.ts";
import { SubscriptionSystem, type SummaryClock } from "./system.ts";

export function inMemoryAdapter(summaryClock: SummaryClock): SystemAdapter {
  const system = new SubscriptionSystem({ summaryClock });
  return {
    target: `in-memory (${summaryClock})`,
    refusal: () => null,
    async seed(cell) {
      const kind = subscriptionKind(cell.kind.id);
      system.eraseMessages(kind.id);
      system.put({ id: kind.id, name: "Sam", signedUpAt: cell.signedUpAt, dayZeroAt: cell.dayZeroAt, zone: kind.zone, seats: kind.seats, paidBy: kind.paidBy });
      // Read back from the system, never from the plan.
      const h = system.household(kind.id);
      return { exists: h != null, dayZeroAt: h?.dayZeroAt ?? null, zone: h?.zone ?? null, residue: system.messages(kind.id).length };
    },
    async advance(cell, now) {
      return system.runJobs(cell.kind.id, now);
    },
    async observe(cell) {
      return system.messages(cell.kind.id).map(
        (m): Observation => ({
          key: m.key,
          state: m.withheldFor != null ? "withheld" : m.sentAt != null ? "delivered" : "scheduled",
          reason: m.withheldFor,
          dueAt: m.dueAt.toISOString(),
          deliveredAt: m.sentAt?.toISOString() ?? null,
          lines: m.lines,
          notices: m.notices,
        }),
      );
    },
  };
}
