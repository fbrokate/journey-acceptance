> i built this for mambo a personal passion project that went a lot further than planned. the project is complete and these pieces deserve to live on. take it use it make it yours.
>
> federico

# journey-acceptance

A user journey scored by household kind and day, on a clock.

This is a reference implementation: a small harness, an example product that is deliberately broken in one place, and the method in words. Copy what you need. It has no runtime dependencies.

```bash
npm install
npm test                 # the instrument's own tests
npm run accept:example   # the example matrix, with its reds
```

Needs Node 22.18 or later (it runs the TypeScript directly). No database.

## The idea

**A product promise is a cell.** "Your first week, on the morning of your seventh day" is not a feature and not a screen. It is a claim about one kind of household on one day. Put every kind on one axis and every day that matters on the other, and each crossing is a question with one answer: at this age, does this household hold everything we said it would?

**A cell is scored on a clock, not by a click-through.** A person clicking through a journey sees one household, theirs, on one day, today, from their own zone. Most of what a journey gets wrong is wrong somewhere else: for the household that paid with a gift code, on day 28, in Auckland. Nobody waits 28 days in a review.

**Red is a fact to attribute, never to retry.** A red cell says that something is not true. Running it again until it passes throws the fact away. Read it, find out whose it is, and write that down next to it.

```text
        day 0    day 1    day 7    day 28   green
solo    green    green    RED      RED      2/4
family  green    green    RED      RED      2/4
gifted  green    green    green    green    4/4
green   3/3      3/3      1/3      1/3      8/12

4 red | 8 green of 12
```

### The red cells in the example

They are there on purpose. The example product sends its first-week summary from one daily job at 08:00 UTC, to every household at least seven full days old. The promise is the morning of the household's own seventh day.

- `gifted` has no zone on file, so its calendar is UTC. Its morning and the job are the same instant: green.
- `solo` (New York) and `family` (Auckland) reach seven full days a few hours after the job has run. They wait for the next one, most of a day late: red on day 7.
- They are still red on day 28. The summary is long since delivered by then, and a click-through would find it there. It was late, and a promise owed by day 7 holds on every later day.

Four red cells, one defect. The count of reds is not the count of bugs, which is what the attributions are for. Run `npm run accept:example -- --fixed` to see the cured product: 12 green of 12. That run also exits 1, because the notes explaining the reds are now stale and should be deleted.

The other flags: `--wall` runs it on the wall clock instead of the pinned instant, and `--strict` fails on any red.

## The model

| piece | file | what it is |
| --- | --- | --- |
| kinds | `src/model.ts` | One shape of household the system reads differently: how it pays, whether it has a zone, whether it ever connected anything. Not a persona's story. A kind may name the days it can be; a day it cannot be is not a cell and is never counted. |
| days | `src/model.ts` | The checkpoints. One per promise deadline, plus day 0, when almost nothing is owed and nothing may be false. |
| promises | `src/promise.ts` | The registry: `kind × day → expected observations`. Data plus one pure function, so the whole matrix can be reviewed without running anything. A registry with a hole in it is refused before a run. |
| the clock | `src/clock.ts` | One instant, read once, used by every cell. Wall, or pinned with `ACCEPT_NOW`. |
| the seed plan | `src/seed-plan.ts` | Every kind at every day, from that instant. |
| the walk | `src/walk.ts` | Seed one cell, run the product's own jobs until nothing moves, read what the household holds. |
| the adapter | `src/adapter.ts` | The one seam to your system. Five members, none of which judges anything. |
| the judgement | `src/judge.ts` | Expected against observed. Pure. |
| the record | `src/record.ts` | `<out>/<kind>/day-<n>.json`: every line a person would read, what was expected, the misses, and which clock, commit and target produced them. |
| the read-back | `src/read-back.ts` | Red and green of N, by kind and by day, with every red's sentence, ruling and cause. |

### How a household ages

The clock never moves. A household ages by having its own past moved back: to see day 28 today, day zero is set 28 local days ago, and the product runs once, now, on the same clock it runs on in production. There are no fake timers inside the system under test, so nothing in it can be green only because time was simulated.

Because everything is walked today, everything is delivered today. Lateness is therefore judged on the date **the system's own clock says the thing is due**, against the promise's deadline. This is the one thing every adapter has to expose.

Day N is the household's local date of day zero plus N, and day N's morning is 08:00 on its wall. Those are calendar days, so they hold across a clock change. A run that opens before today's morning moves day zero back one more day and stamps the day it really read. The seed plan's tests check this for every hour around the spring and autumn changes.

### Three sources of red

Every miss carries a layer:

- `seed`: the household is not the cell it claims to be. Read back from the system, never echoed from the plan.
- `walk`: something threw, or was still moving at the loop guard.
- `product`: a promise is not kept.

When the first two fire, the product was not scored and the read-back says so. An instrument that blames the product for its own impatience will not be believed the next time.

## Writing a promise

```ts
{
  id: "first-receipt",
  says: "Your first receipt on the morning of day 28. If nobody charged you, we will say so once.",
  ruling: "onboarding decisions, 5, amended by 8",
  owedFromDay: 28,
  key: "email:receipt",
  expects: ({ kind, dayZeroAt, zone }) =>
    paysByCard(kind)
      ? { state: "delivered", deadline: localMorning(dayZeroAt, zone, 28) }
      : { state: "withheld", reason: "no_payment_method" },
}
```

- `says` is the sentence a person was told. If you cannot write it, there is no promise to score.
- `ruling` is where it was decided. Required: a red with no ruling to read it against becomes an argument about the code.
- `owedFromDay` is the first day it is owed. It is scored on that day and every later one.
- `expects` returns one of three things:
  - `delivered`, with the deadline.
  - `withheld`, with the reason. Some kinds are deliberately not given a thing. That is a promise too: withheld for exactly that reason, and the person told exactly once. Untold, told twice, or produced anyway is red.
  - `null`: this kind is not owed it. Delivered anyway, it is red.

Everything delivered, owed yet or early, is also read for words no person should see: an unfilled `{slot}`, a copy key, `undefined`, a draft marker. Add your own in `wordRules`, per kind where a sentence is false only for some of them. These rules do not prove a sentence true. Every line is in the record for a reader to judge.

When a promise stops being made, move it to `retired`. It is no longer scored, and anything still delivered under its key is red. So is anything delivered under a key no promise names.

## Writing an adapter

```ts
interface SystemAdapter {
  target: string;                                        // what was read, for the record
  refusal(): string | null;                              // why it will not run here
  seed(cell): Promise<SeedFacts>;                        // clear, set the past, read back
  advance(cell, now): Promise<boolean>;                  // one pass of the product's own jobs
  observe(cell): Promise<readonly Observation[]>;        // everything the person was, or will be, reached by
}
```

Four rules, each learned from a matrix that lied:

1. **Seed through the product's own writers wherever it has one.** A day zero the product would have refused to stamp is a scaffold that proves nothing. If the product refuses, that refusal is the red.
2. **Clear everything a walk writes, children first.** One row left behind scores the next cell's message as delivered when it was never sent. `residue` must read zero.
3. **Advance with the real jobs, in their real order.** No stand-ins. If a job needs a registered handler, load the module that registers it.
4. **Observe through the readers the product renders with.** If the words cannot be read back, return `lines: null`. That is a miss, not an empty pass.

`examples/subscription-onboarding/adapter.ts` is the whole of one, in memory. For Postgres, `src/adapters/postgres.ts` is optional and documented in [docs/postgres.md](docs/postgres.md).

## As a test lane

`src/vitest.ts` turns a journey into Vitest cases, one per cell, under describes tagged `@acceptance`. The convention:

- acceptance files end in `.accept.test.ts`, and `vitest.config.ts` excludes them, so `npm test` never goes red for the product's reasons;
- `vitest.accept.config.ts` runs only them, only those tagged `@acceptance`, one file at a time, with `retry: 0`.

```bash
npm run test:accept                                # red here, on the four cells above
ACCEPT_KINDS=solo ACCEPT_DAYS=7 npm run test:accept
ACCEPT_PROOF=1 npm run test:accept                 # also refuses a pinned clock
```

A name that matches nothing is refused. A typo that runs zero cells is green.

## The discipline

- **UTC everywhere.** The harness refuses to run in any other zone. A harness in the developer's zone agrees with the developer's bugs. Households have zones; processes do not.
- **The clock is pinned per run.** One instant for all cells, stamped in every record. Pin it with `ACCEPT_NOW` to repeat a run or replay a red.
- **The proof runs on the wall clock.** A matrix that is green only on a chosen instant has proven one instant. With `proof` set, a pinned clock is refused, and so is any other suite's clock pin you name in `foreignPins`. Those arrive through a shell or an `.env` file and quietly turn a proof into a rehearsal.
- **Never retry.** If a cell is red once and green once on the same code, the difference is the finding.
- **Read a red against the rulings before the code.** First ask whether the sentence is still what was decided. Then whether the cell is the household it claims to be. Only then whose code it is.
- **A matrix that scores a retired design is itself the defect.** The design changes and the matrix does not, and then it demands the old product, cell after cell, with great authority. When a ruling changes, the promise changes in the same change.
- **An attribution never turns a cell green.** It explains a red and leaves it in the count. When the red goes, the note must too, or it will hide the next one; a stale note fails the run.
- **Seed only what you can lose.** Seeding rewrites households. An adapter names the databases it may write and refuses every other one, on every connection string the process can see.

## What it does not do

It does not prove every sentence true, test a screen's layout, or replace unit tests. It does not run your workers or your provider: it calls your jobs. It scores one household at a time, in order, because two walks over one household would corrupt each other.

## How it ran at Mambo

Mambo was a household-finance product, and its first month was a sequence of things a household would receive by certain days. The matrix had 67 cells: 63 crossings of household kind and five days, and four that tested the instrument itself. The kinds were the ways a household could differ in what the product knew: connected to a bank, typed by hand, linked late, still part way through setup, nothing connected at all. It ran on a private clone of the database, on the wall clock, refusing the clock pin the rest of the test suite used. It was run after every landing, and each red was attributed to a piece of work, to a decision that had moved, or to the instrument. Its count was what gated the invite. The harness here is that one with the product taken out, and the example journey was written for this repository.

## Licence

MIT. See [LICENSE](LICENSE).
