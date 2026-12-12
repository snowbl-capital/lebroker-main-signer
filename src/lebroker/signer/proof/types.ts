import type { z } from "zod"
import type { venueDepositProof } from "../schema"

/**
 * Main's signature of an account's deposit address on a venue, as a request carries it. lebroker reads it from its
 * Lighter fast withdrawal's schema, which this repository doesn't copy: the same proof's schema here.
 */
type VenueDepositProof = z.output<typeof venueDepositProof>

type DepositProofDigestProps = { deposit: VenueDepositProof }

export type { DepositProofDigestProps, VenueDepositProof }
