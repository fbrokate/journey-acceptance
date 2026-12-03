/**
 * OPTIONAL: an adapter over a Postgres the product already writes. No driver dependency: hand it anything with `query`
 * (`pg`'s Pool, a PGlite, a transaction). Four statements and one function map your schema; see docs/postgres.md.
 *
 * Give it the OWNER connection of a DISPOSABLE database: seeding rewrites households. It refuses everything else.
 */
import type { SystemAdapter } from "../adapter.ts";
import type { Cell, Observation } from "../model.ts";
import type { SeedFacts } from "../seed-plan.ts";

export interface SqlClient {
  query(text: string, values?: unknown[]): Promise<{ readonly rows: readonly unknown[] }>;
}

export interface PostgresStatements {
  /** $1 kind id. Deletes everything a walk writes for the household, children first. */
  readonly clear: string;
  /** $1 kind id · $2 day zero · $3 signed up · $4 zone or null. */
  readonly seed: string;
  /** $1 kind id. One row or none: `day_zero_at`, `zone`, `residue` (a count). */
  readonly facts: string;
  /** $1 kind id. Rows: `key`, `state`, `reason`, `due_at`, `delivered_at`, `lines` (json array or null), `notices` (json array of arrays). */
  readonly observe: string;
}

export interface PostgresAdapterOptions {
  readonly client: SqlClient;
  /** The name that goes in the record. Never a connection string. */
  readonly target: string;
  /** Every connection string the product reads in this process: its runtime, its jobs, its owner. */
  readonly urls: readonly { readonly name: string; readonly url: string | undefined }[];
  /** The names a disposable database may have. */
  readonly disposable: RegExp;
  readonly statements: PostgresStatements;
  /** One pass of the product's jobs; true when something moved. */
  readonly advance: (cell: Cell, now: Date) => Promise<boolean>;
  readonly close?: () => Promise<void>;
}

/**
 * Why these connection strings may not be seeded over, or null. Every one that is set must parse, must name a disposable
 * database, and must name the SAME one: a job URL left pointing at another database walks that database's households.
 */
export function disposableDatabaseRefusal(urls: PostgresAdapterOptions["urls"], disposable: RegExp): string | null {
  const set = urls.filter((u): u is { name: string; url: string } => u.url != null && u.url !== "");
  if (set.length === 0) return "refused: no connection string is set.";
  const seen = new Map<string, string>();
  for (const { name, url } of set) {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return `refused: ${name} does not parse.`;
    }
    const database = parsed.pathname.replace(/^\//, "");
    // `search` has no lastIndex: a /g pattern cannot pass one name and fail the next.
    if (database.search(disposable) < 0) return `refused: ${name} names "${database}", which is not a disposable database.`;
    seen.set(`${parsed.hostname}:${parsed.port || "5432"}/${database}`, name);
  }
  return seen.size > 1 ? `refused: the connection strings name different databases (${[...seen.values()].join(", ")}).` : null;
}

const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string | Date).toISOString());

export function postgresAdapter(o: PostgresAdapterOptions): SystemAdapter {
  const rows = async (text: string, values: unknown[]) => (await o.client.query(text, values)).rows as readonly Record<string, unknown>[];
  return {
    target: o.target,
    refusal: () => disposableDatabaseRefusal(o.urls, o.disposable),
    async seed(cell): Promise<SeedFacts> {
      const id = cell.kind.id;
      await rows(o.statements.clear, [id]);
      await rows(o.statements.seed, [id, cell.dayZeroAt.toISOString(), cell.signedUpAt.toISOString(), cell.kind.zone]);
      const row = (await rows(o.statements.facts, [id]))[0];
      if (row == null) return { exists: false, dayZeroAt: null, zone: null, residue: 0 };
      const dayZeroAt = iso(row.day_zero_at);
      return { exists: true, dayZeroAt: dayZeroAt == null ? null : new Date(dayZeroAt), zone: (row.zone as string | null) ?? null, residue: Number(row.residue) };
    },
    advance: (cell, now) => o.advance(cell, now),
    async observe(cell) {
      return (await rows(o.statements.observe, [cell.kind.id])).map((r): Observation => {
        const state = r.state as Observation["state"];
        if (state !== "scheduled" && state !== "delivered" && state !== "withheld") throw new TypeError("observe: a state the model does not name");
        return {
          key: String(r.key),
          state,
          reason: (r.reason as string | null) ?? null,
          dueAt: iso(r.due_at),
          deliveredAt: iso(r.delivered_at),
          lines: (r.lines as readonly string[] | null) ?? null,
          notices: (r.notices as readonly (readonly string[])[] | null) ?? [],
        };
      });
    },
    ...(o.close == null ? {} : { close: o.close }),
  };
}
