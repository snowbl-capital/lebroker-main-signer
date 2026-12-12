import { CHAINS, same } from "@lamarge/sdk/protocol"
import { DEPOSIT_PROOF_CHAINS } from "../constants"
import { TakeDestination } from "./enums"
import type { VenueTakeRecipientProps } from "./types"

/**
 * Whom a take paid inside a venue (Aster, Lighter) may deliver to, as its payer signs it: the payer itself, or the
 * deposit address Main signed for its account on Bybit or Binance, as the signing side proved it itself
 * (`venueDeposit`), never an address the take names alone. That address only for a wallet delivery on the chain Main
 * signed it for, one where its venue credits USDC: LaMarge's move into that venue, which it reaches on chain alone. The
 * take names no venue, so the proof's own is the one paid. None for any other: nothing is signed. The rule every
 * signer holds a take inside a venue to, Main's browser and the sub-accounts' signer alike.
 */
function venueTakeRecipient({ take, payer, venueDeposit }: VenueTakeRecipientProps): string | undefined {
  const named = take.fills[0]?.taker_recipient
  if (named === undefined || same(named, payer)) {
    return payer
  }
  if (
    venueDeposit === undefined ||
    !same(named, venueDeposit.address) ||
    !DEPOSIT_PROOF_CHAINS[venueDeposit.venue].has(venueDeposit.chainId)
  ) {
    return undefined
  }
  const onChain = take.input.destination === TakeDestination.WALLET && CHAINS[take.input.to]?.id === venueDeposit.chainId
  return onChain ? named : undefined
}

export { venueTakeRecipient }
