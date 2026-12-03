/** THE ADAPTER: the one seam between the harness and your system. Five methods; none of them judges anything. */
import type { Cell, Observation } from "./model.ts";
import type { SeedFacts } from "./seed-plan.ts";

export interface SystemAdapter {
  /** What was read, for the record: a build id, a database name. Never a connection string or a secret. */
  readonly target: string;

  /**
   * Why this adapter will not run here, or null. Seeding REWRITES households, so an adapter over anything durable names
   * the databases it may write and refuses every other one (`disposableDatabaseRefusal`).
   */
  refusal(): string | null;

  /**
   * Make the cell: clear everything an earlier walk wrote for this household, set its past, and return what the system
   * now holds, read back. Write through the product's own code paths wherever it has one: a day zero the product would
   * never have stamped is a scaffold that proves nothing.
   */
  seed(cell: Cell): Promise<SeedFacts>;

  /**
   * One pass of the product's own jobs over this one household, at `now`, in the order a worker runs them. No stand-in for
   * any of them. Returns whether anything moved; the walk calls it until nothing does.
   */
  advance(cell: Cell, now: Date): Promise<boolean>;

  /** Everything the household was, or will be, reached by. Read through the readers the product renders with. */
  observe(cell: Cell): Promise<readonly Observation[]>;

  close?(): Promise<void>;
}
