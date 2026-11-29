import type { Address } from "viem"
import type { TakeDestination } from "./enums"

/**
 * The Bybit deposit address Main signed for the signing key's own account, and the chain Main signed it on, once the
 * service recovered Main's signature of it: never the host's word.
 */
type ProvenBybitDeposit = { address: Address; chainId: number }

/**
 * A take paid inside a venue, in the fields its recipient is read from (`LaMargeTake`, the browser's alike), the
 * address paying it, and the Bybit deposit address Main signed for that payer's account, once the signing side proved it.
 */
type VenueTakeRecipientProps = {
  take: {
    input: { to: string; destination?: TakeDestination | undefined }
    fills: readonly { taker_recipient: string }[]
  }
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
}

export type { ProvenBybitDeposit, VenueTakeRecipientProps }
