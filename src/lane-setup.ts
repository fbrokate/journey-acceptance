/** globalSetup for the @acceptance lane: refuse before any worker starts. `ACCEPT_PROOF=1` also refuses a pinned clock. */
import { clockRefusal } from "./clock.ts";

export default function setup(): void {
  const refusal = clockRefusal(process.env, { proof: process.env.ACCEPT_PROOF === "1" });
  if (refusal != null) throw new Error(refusal);
}
