/** The optional Postgres path, over a real (in-process) Postgres: seeded, walked by SQL jobs, read back, judged. */
import { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { disposableDatabaseRefusal, postgresAdapter } from "../adapters/postgres.ts";
import { DAY_MS, pinnedClock } from "../clock.ts";
import type { Journey } from "../model.ts";
import { readBack } from "../read-back.ts";
import { runJourney } from "../run.ts";

const DISPOSABLE = /^accept_[a-z0-9_]+$/;
const url = (database: string, host = "localhost:5432") => `postgres://u:p@${host}/${database}`;

describe("the disposable-database refusal", () => {
  const refuse = (...urls: (string | undefined)[]) => disposableDatabaseRefusal(urls.map((u, i) => ({ name: `URL_${i}`, url: u })), DISPOSABLE);
  it("passes one disposable database, however many strings name it", () => {
    expect(refuse(url("accept_one"))).toBeNull();
    expect(refuse(url("accept_one"), undefined, url("accept_one"))).toBeNull();
    expect(refuse(url("accept_one"), url("accept_one", "localhost"))).toBeNull();
  });
  it("refuses none, an unparsed one, a durable one anywhere, and two different ones", () => {
    expect(refuse(undefined)).toMatch(/no connection string/);
    expect(refuse("not a url")).toMatch(/does not parse/);
    expect(refuse(url("accept_one"), url("production"))).toMatch(/"production", which is not a disposable/);
    expect(refuse(url("accept_one"), url("accept_two"))).toMatch(/different databases/);
    expect(refuse(url("accept_one"), url("accept_one", "elsewhere:5432"))).toMatch(/different databases/);
  });
  it("never prints a connection string", () => {
    expect(refuse("postgres://someone:hunter2@localhost/production")).not.toMatch(/hunter2|someone/);
    expect(refuse(url("accept_one"), "postgres://someone:hunter2@localhost/accept_two")).not.toMatch(/hunter2|someone/);
  });
});

describe("the adapter", () => {
  const db = new PGlite();
  const journey: Journey = {
    id: "pg", fallbackZone: "UTC", days: [0, 1],
    kinds: [{ id: "a", what: "a", zone: "America/New_York" }, { id: "b", what: "b", zone: null }],
    promises: [
      { id: "note", says: "a note within a day", ruling: "1", owedFromDay: 1, key: "note", expects: ({ dayZeroAt }) => ({ state: "delivered", deadline: new Date(dayZeroAt.getTime() + DAY_MS) }) },
    ],
  };
  beforeAll(async () => {
    await db.exec(`
      create table household (id text primary key, day_zero_at timestamptz, signed_up_at timestamptz, zone text);
      create table message (household_id text references household, key text, due_at timestamptz, sent_at timestamptz, lines json);
    `);
  });
  afterAll(() => db.close());
  const adapter = (over: { seed?: string } = {}) =>
    postgresAdapter({
      client: db,
      target: "accept_test",
      urls: [{ name: "DATABASE_URL", url: url("accept_test") }],
      disposable: DISPOSABLE,
      statements: {
        clear: `delete from message where household_id = $1`,
        seed: over.seed ?? `insert into household values ($1, $2, $3, $4) on conflict (id) do update set day_zero_at = excluded.day_zero_at, signed_up_at = excluded.signed_up_at, zone = excluded.zone`,
        facts: `select h.day_zero_at, h.zone, (select count(*) from message m where m.household_id = h.id) as residue from household h where h.id = $1`,
        observe: `select key, case when sent_at is null then 'scheduled' else 'delivered' end as state, null as reason, due_at, sent_at as delivered_at, lines, '[]'::json as notices from message where household_id = $1 order by key`,
      },
      async advance(cell, now) {
        const at = now.toISOString();
        const queued = await db.query(
          `insert into message (household_id, key, due_at) select id, 'note', day_zero_at + interval '20 hours' from household h where id = $1 and not exists (select 1 from message m where m.household_id = h.id) returning key`,
          [cell.kind.id],
        );
        const sent = await db.query(`update message set sent_at = $2, lines = '["Hello."]' where household_id = $1 and sent_at is null and due_at <= $2 returning key`, [cell.kind.id, at]);
        return queued.rows.length + sent.rows.length > 0;
      },
    });
  it("walks the journey green, twice over the same rows: nothing of the first run reaches the second", async () => {
    for (let i = 0; i < 2; i++) {
      const rs = await runJourney(journey, adapter(), { clock: pinnedClock("2026-03-20T15:00:00Z") });
      expect(readBack(rs)).toMatchObject({ red: 0, green: 4, misses: [] });
      expect(rs[1]?.walk.observations).toMatchObject([{ key: "note", state: "delivered", lines: ["Hello."] }]);
    }
  });
  it("a seed that did not take is a seed red, read back from the rows", async () => {
    const rs = await runJourney(journey, adapter({ seed: `update household set day_zero_at = $2::timestamptz + interval '1 day', signed_up_at = $3, zone = $4 where id = $1` }), { clock: pinnedClock("2026-03-20T15:00:00Z") });
    expect(rs.flatMap((r) => r.misses.map((m) => `${m.layer}:${m.assertion}`))).toEqual(Array(4).fill("seed:seeded"));
  });
});
