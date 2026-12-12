import type { Address } from "viem"
import type { TakeDestination } from "./enums"

/**
 * The Bybit deposit address Main signed for the signing key's own account, and the chain Main signed it on, once the
 * service recovered Main's signature of it: never the host's word.
 */
type ProvenBybitDeposit = { address: Address; chainId: number }

/**
 * A take paid inside a venue, the address paying it, and the Bybit deposit address Main signed for that payer's
 * account, once the signing side proved it.
 */
type VenueTakeRecipientProps = { take: VenueTake; payer: string; bybitDeposit: ProvenBybitDeposit | undefined }

/** A take paid inside a venue, in the fields its recipient and what it pays are read from (`LaMargeTake`, the browser's alike). */
type VenueTake = {
  input: { from: string; to: string; amount_in: string; destination?: TakeDestination | undefined }
  fills: readonly { taker_recipient: string }[]
}

export type { ProvenBybitDeposit, VenueTake, VenueTakeRecipientProps }
