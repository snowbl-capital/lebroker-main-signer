import { CHAINS, same } from "@lamarge/sdk/protocol"
import { UNSIGNED_DECIMAL } from "../constants"
import { GATEWAY_CHAINS } from "../../venues/bybit/constants"
import { authorizedDelivery, deliveredUnits } from "../withdrawal/withdrawal"
import { TakeDestination } from "./enums"
import type { AuthorizedTakeProps, VenueTakeRecipientProps } from "./types"

/**
 * Whom a take paid inside a venue (Aster, Lighter) may deliver to, as its payer signs it: the payer itself; the
 * recipient of the withdrawal Main authorized for the payer's own account (`authorizedTake`); or the Bybit deposit
 * address Main signed for that account, as the signing side proved it itself (`bybitDeposit`), never an address the take
 * names alone. That address only for a wallet delivery on the chain Main signed it for, one where Bybit credits USDC:
 * LaMarge's move into Bybit, which it reaches on chain alone. None for any other: nothing is signed. The rule every
 * signer holds a take inside a venue to, Main's browser and the sub-accounts' signer alike.
 */
function venueTakeRecipient({ take, payer, bybitDeposit, withdrawal }: VenueTakeRecipientProps): string | undefined {
  const named = take.fills[0]?.taker_recipient
  if (named === undefined || same(named, payer)) {
    return payer
  }
  if (authorizedTake({ take, recipient: named, withdrawal })) {
    return named
  }
  if (bybitDeposit === undefined || !same(named, bybitDeposit.address) || !GATEWAY_CHAINS.has(bybitDeposit.chainId)) {
    return undefined
  }
  const onChain = take.input.destination === TakeDestination.WALLET && CHAINS[take.input.to]?.id === bybitDeposit.chainId
  return onChain ? named : undefined
}

/**
 * Whether a take inside a venue is the withdrawal Main authorized: a wallet delivery to its recipient, on the chain of
 * the venue it delivers on, in that chain's wallet token, the one a LaMarge wallet delivery pays there. What the payer
 * pays is the take's `amount_in`, in its own venue's token (Aster's USDT, 18 decimals; Lighter's USDC, 6), which LaMarge's
 * SDK holds the fill's payment to; it weighs dollar for dollar against `maxAmount`, in the delivered token's units,
 * rounded up (`deliveredUnits`).
 */
function authorizedTake({ take, recipient, withdrawal }: AuthorizedTakeProps): boolean {
  const from = CHAINS[take.input.from]
  const to = CHAINS[take.input.to]
  if (
    withdrawal === undefined ||
    take.input.destination !== TakeDestination.WALLET ||
    from === undefined ||
    to?.walletToken === undefined ||
    !UNSIGNED_DECIMAL.test(take.input.amount_in)
  ) {
    return false
  }
  const paid = deliveredUnits({ amount: BigInt(take.input.amount_in), fromDecimals: from.decimals, toDecimals: to.decimals })
  return authorizedDelivery({ withdrawal, recipient, chainId: to.id, token: to.walletToken, paid })
}

export { venueTakeRecipient }
