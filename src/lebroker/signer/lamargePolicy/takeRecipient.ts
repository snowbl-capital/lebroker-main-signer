import { CHAINS, same } from "@lamarge/sdk/protocol"
import { GATEWAY_CHAINS } from "../../venues/bybit/constants"
import { TakeDestination } from "./enums"
import type { VenueTakeRecipientProps } from "./types"

/**
 * Whom a take paid inside a venue (Aster, Lighter) may deliver to, as its payer signs it: the payer itself, or the Bybit
 * deposit address Main signed for the payer's own account, as the signing side proved it itself (`bybitDeposit`), never
 * an address the take names alone. That address only for a wallet delivery on the chain Main signed it for, one where
 * Bybit credits USDC: LaMarge's move into Bybit, which it reaches on chain alone. None for any other: nothing is signed.
 * The rule every signer holds a take inside a venue to, Main's browser and the sub-accounts' signer alike.
 */
function venueTakeRecipient({ take, payer, bybitDeposit }: VenueTakeRecipientProps): string | undefined {
  const named = take.fills[0]?.taker_recipient
  if (named === undefined || same(named, payer)) {
    return payer
  }
  if (bybitDeposit === undefined || !same(named, bybitDeposit.address) || !GATEWAY_CHAINS.has(bybitDeposit.chainId)) {
    return undefined
  }
  const onChain = take.input.destination === TakeDestination.WALLET && CHAINS[take.input.to]?.id === bybitDeposit.chainId
  return onChain ? named : undefined
}

export { venueTakeRecipient }
