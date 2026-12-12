import { DEPOSIT_PROOF_VENUE_IDS, DepositProofVenue } from "../../../signer/model"
import type { DepositProofVenueProps } from "./types"

/** The venue's deposit proof, as the signer names it, if Main signs its deposit address (Bybit, Binance); none otherwise. */
function depositProofVenue({ venue }: DepositProofVenueProps): DepositProofVenue | undefined {
  return Object.values(DepositProofVenue).find(proof => DEPOSIT_PROOF_VENUE_IDS[proof] === venue)
}

export { depositProofVenue }
