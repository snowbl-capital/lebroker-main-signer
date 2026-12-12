import type { Address } from "viem"
import type { DepositProofVenue } from "../enums"
import type { TakeDestination } from "./enums"

/**
 * A deposit address Main signed for the signing key's own account on a venue, the venue, and the chain Main signed it
 * on, once the service recovered Main's signature of it under that venue's type: never the host's word.
 */
type ProvenVenueDeposit = { venue: DepositProofVenue; address: Address; chainId: number }

/**
 * A take paid inside a venue, the address paying it, and a Bybit or Binance deposit address Main signed for that payer's
 * account, once the signing side proved it.
 */
type VenueTakeRecipientProps = { take: VenueTake; payer: string; venueDeposit: ProvenVenueDeposit | undefined }

/** A take paid inside a venue, in the fields its recipient and what it pays are read from (`LaMargeTake`, the browser's alike). */
type VenueTake = {
  input: { from: string; to: string; amount_in: string; destination?: TakeDestination | undefined }
  fills: readonly { taker_recipient: string }[]
}

export type { ProvenVenueDeposit, VenueTake, VenueTakeRecipientProps }
