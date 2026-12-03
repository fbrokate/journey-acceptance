# The optional Postgres path

`src/adapters/postgres.ts` maps a schema you already have onto the harness. It brings no driver: hand it anything with `query(text, values)`, such as `pg`'s `Pool`. This repository tests it against an in-process Postgres (PGlite), so there is nothing to start.

## A disposable database

Seeding rewrites households. Give the adapter its own clone, made from a seeded template and thrown away after:

```bash
createdb --template=app_template accept_one
```

It refuses to run unless every connection string the process can see parses, names a database matching `disposable`, and names the **same** one. The last rule is the one people skip: a job's connection string left pointing at another database walks that database's households and reads this one's. No connection string is ever printed or recorded; `target` is a name you choose.

A clone an acceptance run has written is not a clean test database any more. Drop it.

## The mapping

```ts
import pg from "pg";
import { postgresAdapter } from "journey-acceptance";

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export const adapter = postgresAdapter({
  client: pool,
  target: "accept_one",
  urls: [
    { name: "DATABASE_URL", url: process.env.DATABASE_URL },
    { name: "JOBS_DATABASE_URL", url: process.env.JOBS_DATABASE_URL },
  ],
  disposable: /^accept_[a-z0-9_]+$/,
  statements: { clear, seed, facts, observe },
  advance: async (cell, now) => runMyJobsOnceFor(cell.kind.id, now),
  close: () => pool.end(),
});
```

| statement | parameters | owed |
| --- | --- | --- |
| `clear` | `$1` kind id | Delete everything a walk writes for the household. One statement; use a CTE, or a function, when there are several tables. |
| `seed` | `$1` kind id, `$2` day zero, `$3` signed up, `$4` zone or null | Set the household's past. If your product stamps day zero itself, call the function that does. |
| `facts` | `$1` kind id | One row: `day_zero_at`, `zone`, `residue`. Read it from the tables, never from the parameters. |
| `observe` | `$1` kind id | Rows: `key`, `state` (`scheduled`, `delivered` or `withheld`), `reason`, `due_at`, `delivered_at`, `lines` (a JSON array, or null when unread), `notices` (a JSON array of arrays). |

`due_at` is when the system's own clock owes the thing. Without it nothing can be judged late: every seeded cell is walked today, so every delivery is stamped today.

`advance` is yours, because it is your jobs. Call them as the worker calls them, for one household, in order, and return whether anything changed. `src/__tests__/postgres.test.ts` has the whole path in about thirty lines of SQL.

Use `timestamptz` throughout. Keep the server and the session in UTC.

When your words live in a document the product renders rather than in a row, or are encrypted at rest, do not use `observe` here. Write an adapter against `src/adapter.ts` directly and read them through the code that renders them.
