import {
  array,
  bridgeAuthorization,
  bridgeExpectation,
  bridgeSendAsset,
  bridgeTransactions,
  CHAINS,
  checkBridgeNonce,
  checkBridgeOrder,
  record,
  relayEndpoint,
  same,
} from "@lamarge/sdk/protocol"
import { SECOND_MS } from "../../core/model"
import { digestOf } from "../digest/digest"
import { Refusal, SignRequestKind } from "../enums"
import { relayBridge, signRequest } from "../schema"
import type { PolicyDecision } from "../types"
import { GATEWAY_CHAINS as BYBIT_GATEWAY_CHAINS } from "../../venues/bybit/constants"
import { authorizedDelivery, deliveredUnits } from "../withdrawal/withdrawal"
import { LIGHTER_ACCOUNT_INDEX, LIGHTER_RELAY_CHAIN, MAX_BRIDGE_TOKENS } from "./constants"
import { MoveVenue, RelayPrimaryType, RelaySide, SourceDex } from "./enums"
import type {
  AuthorizedBridgeProps,
  BridgeCeilingProps,
  BridgeLighterAccountProps,
  BridgeRecipientProps,
  RefundsToProps,
  CheckBridgeProps,
  CheckedBridge,
  ExpectedTypedProps,
  LighterAccountIndexProps,
  MainRelayCallProps,
  MainRelayTypedProps,
  OwnLighterAccountProps,
  RelayCallProps,
  RelaySignedProps,
  RelayTypedProps,
  SameTypedProps,
} from "./types"

const ALLOWED: PolicyDecision = { allowed: true }
const NOT_ALLOWED: PolicyDecision = { allowed: false, refusal: Refusal.RELAY_BRIDGE_NOT_ALLOWED }
const RECIPIENT: PolicyDecision = { allowed: false, refusal: Refusal.RELAY_BRIDGE_RECIPIENT }

/**
 * Whom a move the key pays may deliver to: the key's own address, which is its own wallet or, on a venue, its own
 * account there; or the Bybit deposit address Main signed for its account, as a wallet delivery on the chain Main
 * signed it for, where Bybit credits USDC, in that chain's own USDC (the token a LaMarge wallet delivery pays there),
 * as a LaMarge take into it may, with no refund paid to it: Bybit would credit neither another token nor a refund. Or,
 * for a move into Lighter, the payer's own Lighter account, by the index LaMarge names it, as Lighter itself reports its
 * owner to the signing side (`lighterOwners`), with no refund paid to that index but on Lighter itself, where Relay
 * refunds it as it delivers to it. Or the recipient of the withdrawal Main
 * authorized for the payer's account (`authorizedBridge`). Any other address or Lighter account is refused.
 */
function bridgeRecipient({ terms, payer, bybitDeposit, order, lighterOwners, withdrawal }: BridgeRecipientProps): boolean {
  if (same(terms.recipient, payer)) {
    return true
  }
  if (authorizedBridge({ terms, withdrawal, order })) {
    return true
  }
  if (terms.to.venue === MoveVenue.LIGHTER) {
    // Relay refunds a Lighter account on Lighter, as it delivers to it; anywhere else its index reaches nobody.
    return (
      ownLighterAccount({ recipient: terms.recipient, payer, lighterOwners }) &&
      !refundsTo({ order, recipient: terms.recipient, creditedOn: LIGHTER_RELAY_CHAIN })
    )
  }
  if (bybitDeposit === undefined || !same(terms.recipient, bybitDeposit.address)) {
    return false
  }
  const usdc = Object.values(CHAINS).find(chain => chain.id === bybitDeposit.chainId)?.walletToken
  return (
    terms.to.venue === MoveVenue.WALLET &&
    terms.to.chain_id === bybitDeposit.chainId &&
    BYBIT_GATEWAY_CHAINS.has(bybitDeposit.chainId) &&
    usdc !== undefined &&
    same(terms.to.token, usdc) &&
    !refundsTo({ order, recipient: bybitDeposit.address })
  )
}

/**
 * Whether a move is the withdrawal Main authorized: a wallet delivery to its recipient, on its chain, of its token, with
 * no refund paid to that recipient, which would come in the origin's token on the origin's chain, neither of them Main's
 * word. What the payer pays is the whole move, its `amount_in` in the origin's LaMarge units, which bounds every part of
 * it the signer signs (`checkBridge`); it weighs dollar for dollar against `maxAmount`, in the destination's units,
 * rounded up (`deliveredUnits`). A move from or to an endpoint Relay doesn't reach is refused.
 */
function authorizedBridge({ terms, withdrawal, order }: AuthorizedBridgeProps): boolean {
  if (withdrawal === undefined || terms.to.venue !== MoveVenue.WALLET || refundsTo({ order, recipient: withdrawal.recipient })) {
    return false
  }
  try {
    const paid = deliveredUnits({
      amount: BigInt(terms.amount_in),
      fromDecimals: relayEndpoint(terms.from, RelaySide.ORIGIN).units,
      toDecimals: relayEndpoint(terms.to, RelaySide.DESTINATION).units,
    })
    return authorizedDelivery({ withdrawal, recipient: terms.recipient, chainId: terms.to.chain_id, token: terms.to.token, paid })
  } catch {
    return false
  }
}

/**
 * Whether `recipient` names a Lighter account `payer` owns, as Lighter reported its owner to the signing side: never on
 * the service's word, and never where its owner wasn't read.
 */
function ownLighterAccount({ recipient, payer, lighterOwners }: OwnLighterAccountProps): boolean {
  const index = lighterAccountIndex({ recipient })
  const owner = index === undefined ? undefined : lighterOwners?.get(index)
  return owner !== undefined && same(owner, payer)
}

/** The Lighter account a move's recipient names by its index, as LaMarge writes it; none for an address. */
function lighterAccountIndex({ recipient }: LighterAccountIndexProps): number | undefined {
  const index = LIGHTER_ACCOUNT_INDEX.test(recipient) ? Number(recipient) : undefined
  return index !== undefined && Number.isSafeInteger(index) ? index : undefined
}

/**
 * The Lighter account a bridge Main is asked for delivers to, for its signing side to read the owner of from Lighter
 * itself before the bridge is checked; none for a bridge that doesn't read, or that delivers anywhere else.
 */
function bridgeLighterAccount({ bridge }: BridgeLighterAccountProps): number | undefined {
  const read = relayBridge.safeParse(bridge)
  if (!read.success || read.data.terms.to.venue !== MoveVenue.LIGHTER) {
    return undefined
  }
  return lighterAccountIndex({ recipient: read.data.terms.recipient })
}

/**
 * Whether any refund of Relay's order pays `recipient`, but on `creditedOn`; an order that doesn't read as one pays it,
 * to be safe.
 */
function refundsTo({ order, recipient, creditedOn }: RefundsToProps): boolean {
  try {
    return array(record(order).inputs).some(input =>
      array(record(input).refunds).some(refund => record(refund).chainId !== creditedOn && same(record(refund).recipient, recipient)),
    )
  } catch {
    return true
  }
}

/** The most a part from `from` may move, in its LaMarge units: `MAX_BRIDGE_TOKENS` whole tokens. */
function bridgeCeiling({ from }: BridgeCeilingProps): bigint {
  return MAX_BRIDGE_TOKENS * 10n ** BigInt(relayEndpoint(from, RelaySide.ORIGIN).units)
}

/**
 * The bridge a request is for, checked as LaMarge's SDK checks it: a part of a move the key pays, to a recipient it may
 * pay, within the move's amount, and Relay's order matching what the move's terms rebuild (Relay's pinned solver and
 * contracts, the part's amount, refunds to the payer or the recipient only, the destination's token, its share of the
 * move's floor, the recipient or the account's destination calls). The terms are the host's; what any of them could
 * buy is a delivery to the key itself, to Main's own Bybit, to a Lighter account Lighter reports Main owns or to the
 * recipient of a withdrawal Main authorized, at the move's own floor.
 */
function checkBridge({ bridge, payer, bybitDeposit, now, lighterOwners, withdrawal }: CheckBridgeProps): CheckedBridge | PolicyDecision {
  if (bridge === undefined || !same(bridge.terms.payer, payer)) {
    return NOT_ALLOWED
  }
  if (!bridgeRecipient({ terms: bridge.terms, payer, bybitDeposit, order: bridge.order, lighterOwners, withdrawal })) {
    return RECIPIENT
  }
  try {
    const amountIn = BigInt(bridge.amountIn)
    const expect = bridgeExpectation(bridge.terms, amountIn, bridge.fromWallet)
    if (amountIn > BigInt(bridge.terms.amount_in) || amountIn > bridgeCeiling({ from: expect.from })) {
      return NOT_ALLOWED
    }
    return { orderId: checkBridgeOrder(bridge.order, expect, now / SECOND_MS), expect }
  } catch {
    // An order that reads differently from what the terms rebuild is none of the key's moves.
    return NOT_ALLOWED
  }
}

/**
 * Whether a typed request hashes to exactly the typed data expected, read as any request is: the digest the key would
 * sign is the same.
 */
function sameTyped({ request, expected }: SameTypedProps): boolean {
  const parsed = signRequest.safeParse({ kind: SignRequestKind.TYPED_DATA, ...expected })
  return parsed.success && digestOf({ request }) === digestOf({ request: parsed.data })
}

/**
 * A HyperCore bridge's typed data, signed only as LaMarge's SDK rebuilds it for the checked order, from the key's own
 * HyperCore account, with a fresh nonce: the mapping that ties the nonce to the order and the `SendAsset` that spends it
 * pay the depository Relay pins, for exactly the part.
 */
function relaySigned({ request, payer, bybitDeposit, now, lighterOwners, withdrawal, expected }: RelaySignedProps): PolicyDecision {
  const checked = checkBridge({ bridge: request.bridge, payer, bybitDeposit, now, lighterOwners, withdrawal })
  if ("allowed" in checked) {
    return checked
  }
  if (checked.expect.from.venue !== MoveVenue.HYPERLIQUID) {
    return NOT_ALLOWED
  }
  try {
    const nonce = checkBridgeNonce(request.message.nonce, now)
    return sameTyped({ request, expected: expected({ checked, payer, nonce }) }) ? ALLOWED : NOT_ALLOWED
  } catch {
    // A stale or unreadable nonce, or typed data the SDK wouldn't build, is refused.
    return NOT_ALLOWED
  }
}

/** Relay's nonce mapping of a HyperCore bridge: the key's own wallet and depositor, the checked order's id. */
function relayMapping({ request, payer, bybitDeposit, now, lighterOwners, withdrawal }: RelayTypedProps): PolicyDecision {
  return relaySigned({
    request,
    payer,
    bybitDeposit,
    now,
    lighterOwners,
    withdrawal,
    expected: ({ checked, nonce }: ExpectedTypedProps) => bridgeAuthorization(checked.orderId, payer, nonce),
  })
}

/**
 * The HyperCore `SendAsset` of a bridge: exactly the part, to Relay's pinned depository, from the key's own HyperCore
 * account, out of the dex the bridge names (its perps, or a unified account's spot), its perps where it names none.
 */
function relaySend({ request, payer, bybitDeposit, now, lighterOwners, withdrawal }: RelayTypedProps): PolicyDecision {
  const sourceDex = request.bridge?.sourceDex ?? SourceDex.PERPS
  return relaySigned({
    request,
    payer,
    bybitDeposit,
    now,
    lighterOwners,
    withdrawal,
    expected: ({ checked, nonce }: ExpectedTypedProps) => bridgeSendAsset(checked.expect.amountIn, nonce, sourceDex),
  })
}

/**
 * A wallet bridge's transaction from the key's own address, exactly as LaMarge's SDK rebuilds it for the checked order:
 * the `approve` of the part to Relay's pinned depository, in the origin's token, or the `depositErc20` of the part for
 * that order, the key its depositor, on the origin's chain. Gas and value are the caller's checks.
 */
function relayCall({ request, payer, bybitDeposit, now, lighterOwners, withdrawal }: RelayCallProps): PolicyDecision {
  const checked = checkBridge({ bridge: request.bridge, payer, bybitDeposit, now, lighterOwners, withdrawal })
  if ("allowed" in checked) {
    return checked
  }
  try {
    const tx = bridgeTransactions(checked.orderId, checked.expect.from, payer, checked.expect.amountIn)
    const data = request.data.toLowerCase()
    const call = [tx.approve, tx.deposit].some(expected => same(request.to, expected.to) && expected.data.toLowerCase() === data)
    return request.chainId === tx.chainId && call ? ALLOWED : NOT_ALLOWED
  } catch {
    // A bridge from no wallet sends no transaction.
    return NOT_ALLOWED
  }
}

/**
 * A bridge's typed data Main's own wallet is asked, held to the same checks as a sub-account key's, Main the payer:
 * its nonce mapping, or its `SendAsset`, by its primary type; any other refused.
 */
function mainRelayTyped({ typedData, bridge, payer, bybitDeposit, now, lighterOwners }: MainRelayTypedProps): PolicyDecision {
  const parsed = signRequest.safeParse({ kind: SignRequestKind.TYPED_DATA, ...typedData, bridge })
  if (!parsed.success || parsed.data.kind !== SignRequestKind.TYPED_DATA) {
    return NOT_ALLOWED
  }
  const request = parsed.data
  switch (request.primaryType) {
    case RelayPrimaryType.NONCE_MAPPING:
      return relayMapping({ request, payer, bybitDeposit, now, lighterOwners })
    case RelayPrimaryType.SEND_ASSET:
      return relaySend({ request, payer, bybitDeposit, now, lighterOwners })
    default:
      return NOT_ALLOWED
  }
}

/** A bridge's `approve` or deposit Main's own wallet is asked to send, held to the same checks, Main the payer. */
function mainRelayCall({ transaction, bridge, payer, bybitDeposit, now, lighterOwners }: MainRelayCallProps): PolicyDecision {
  const read = relayBridge.safeParse(bridge)
  if (!read.success) {
    return NOT_ALLOWED
  }
  return relayCall({ request: { ...transaction, bridge: read.data }, payer, bybitDeposit, now, lighterOwners })
}

export { bridgeLighterAccount, mainRelayCall, mainRelayTyped, relayBridge, relayCall, relayMapping, RelayPrimaryType, relaySend, SourceDex }
