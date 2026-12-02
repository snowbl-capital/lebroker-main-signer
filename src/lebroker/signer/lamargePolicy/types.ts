import type { Address } from "viem"
import type { ProvenWithdrawal } from "../types"
import type { TakeDestination } from "./enums"

/**
 * The Bybit deposit address Main signed for the signing key's own account, and the chain Main signed it on, once the
 * service recovered Main's signature of it: never the host's word.
 */
type ProvenBybitDeposit = { address: Address; chainId: number }

/**
 * A take paid inside a venue, the address paying it, and the Bybit deposit address Main signed for that payer's account
 * and the withdrawal Main authorized for it, once the signing side proved them.
 */
type VenueTakeRecipientProps = {
  take: VenueTake
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  withdrawal?: ProvenWithdrawal | undefined
}

/** A take paid inside a venue, in the fields its recipient and what it pays are read from (`LaMargeTake`, the browser's alike). */
type VenueTake = {
  input: { from: string; to: string; amount_in: string; destination?: TakeDestination | undefined }
  fills: readonly { taker_recipient: string }[]
}

/** A take paid inside a venue, the recipient it names, and the withdrawal Main authorized for its payer, once proven. */
type AuthorizedTakeProps = { take: VenueTake; recipient: string; withdrawal: ProvenWithdrawal | undefined }

export type { AuthorizedTakeProps, ProvenBybitDeposit, VenueTake, VenueTakeRecipientProps }
