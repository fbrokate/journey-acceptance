/** The example as an @acceptance lane. Red on purpose: `npm run test:accept` fails on the four cells the README explains. */
import { openClock } from "../../src/clock.ts";
import { acceptanceSuite } from "../../src/vitest.ts";
import { inMemoryAdapter } from "./adapter.ts";
import { JOURNEY } from "./journey.ts";

acceptanceSuite(JOURNEY, inMemoryAdapter("daily_utc_job"), { clock: openClock(), outDir: "acceptance-out", proof: process.env.ACCEPT_PROOF === "1" });
