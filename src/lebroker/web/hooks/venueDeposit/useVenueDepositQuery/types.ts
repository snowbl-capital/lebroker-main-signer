import type { z } from "zod"
import type { signedVenueDeposit } from "./schema"

/** Main's signature of an account's deposit address, as the executor keeps it: one shape for every venue. */
type SignedVenueDeposit = z.output<typeof signedVenueDeposit>

export type { SignedVenueDeposit }
