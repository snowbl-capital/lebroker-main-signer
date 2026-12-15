import {
  array,
  bridgeAuthorization,
  bridgeExpectation,
  bridgeLighterTransfer,
  bridgeSendAsset,
  bridgeTransactions,
  checkBridgeNonce,
  checkBridgeOrder,
  LIGHTER_MAX_TAKER_FEE,
  record,
  RELAY_WALLETS,
  relayEndpoint,
  same,
  transferMessage,
} from "@lamarge/sdk/protocol"
import { SECOND_MS } from "../../core/model"
import { digestOf } from "../digest/digest"
import { Refusal, SignRequestKind } from "../enums"
import { TRANSFER_MESSAGE } from "../lighterPolicy/constants"
import { hexNumber } from "../lighterPolicy/lighterPolicy"
import { relayBridge, signRequest } from "../schema"
import type { PolicyDecision } from "../types"
import { DEPOSIT_PROOF_TOKENS } from "../constants"
import { LIGHTER_ACCOUNT_INDEX, LIGHTER_RELAY_CHAIN, MAX_BRIDGE_TOKENS } from "./constants"
import { BridgeProvider, MoveVenue, RelayPrimaryType, RelaySide, SourceDex } from "./enums"
import type {
  BridgeCeilingProps,
  BridgeLighterAccountProps,
  BridgeRecipientProps,
  RefundsToProps,
  CheckBridgeProps,
  CheckedBridge,
  CreditedRefundProps,
  ExpectedTypedProps,
  LighterAccountIndexProps,
  MainRelayCallProps,
  MainRelayMessageProps,
  MainRelayTypedProps,
  OwnLighterAccountProps,
  RelayCallProps,
  RelayLighterProps,
  RelaySignedProps,
  RelayTypedProps,
  SameTypedProps,
} from "./types"

const ALLOWED: PolicyDecision = { allowed: true }
const NOT_ALLOWED: PolicyDecision = { allowed: false, refusal: Refusal.RELAY_BRIDGE_NOT_ALLOWED }
const RECIPIENT: PolicyDecision = { allowed: false, refusal: Refusal.RELAY_BRIDGE_RECIPIENT }

/**
 * Whom a move the key pays may deliver to: the key's own address, which is its own wallet or, on a venue, its own
 * account there; or a Bybit or Binance deposit address Main signed for its account, as a wallet delivery on the chain
 * Main signed it for, in the USDC its venue credits there (`DEPOSIT_PROOF_TOKENS`), as a LaMarge take into it may,
 * with no refund paid to it but there in that USDC, Relay's last refund, which the venue credits as it credits the
 * delivery: it would credit no other token. The bridge names no venue, so the proof's own is the one paid: either is the account's. Or,
 * for a move into Lighter, the payer's own Lighter account, by the index LaMarge names it, as Lighter itself reports its
 * owner to the signing side (`lighterOwners`), with no refund paid to that index but on Lighter itself, where Relay
 * refunds it as it delivers to it. Any other address or Lighter account is refused.
 */
function bridgeRecipient({ terms, payer, venueDeposit, order, lighterOwners }: BridgeRecipientProps): boolean {
  if (same(terms.recipient, payer)) {
    return true
  }
  if (terms.to.venue === MoveVenue.LIGHTER) {
    // Relay refunds a Lighter account on Lighter, as it delivers to it; anywhere else its index reaches nobody.
    return (
      ownLighterAccount({ recipient: terms.recipient, payer, lighterOwners }) &&
      !refundsTo({ order, recipient: terms.recipient, credited: { chain: LIGHTER_RELAY_CHAIN } })
    )
  }
  if (venueDeposit === undefined || !same(terms.recipient, venueDeposit.address)) {
    return false
  }
  const usdc = DEPOSIT_PROOF_TOKENS[venueDeposit.venue].get(venueDeposit.chainId)?.address
  if (usdc === undefined) {
    return false
  }
  // Relay's last refund, on the destination chain to the recipient in the token delivered, which the venue credits as
  // it credits the delivery: paid there in that USDC alone.
  const delivered = RELAY_WALLETS.find(wallet => wallet.chainId === venueDeposit.chainId && same(wallet.currency, usdc))
  const credited = delivered === undefined ? undefined : { chain: delivered.chain, currency: delivered.currency }
  return (
    terms.to.venue === MoveVenue.WALLET &&
    terms.to.chain_id === venueDeposit.chainId &&
    same(terms.to.token, usdc) &&
    !refundsTo({ order, recipient: venueDeposit.address, credited })
  )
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

/** Whether a refund of Relay's order is paid where `credited` says its recipient is credited as by the delivery. */
function creditedRefund({ refund, credited }: CreditedRefundProps): boolean {
  if (credited === undefined || refund.chainId !== credited.chain) {
    return false
  }
  return credited.currency === undefined || same(refund.currency, credited.currency)
}

/**
 * Whether any refund of Relay's order pays `recipient`, but where it's `credited`; an order that doesn't read as one
 * pays it, to be safe.
 */
function refundsTo({ order, recipient, credited }: RefundsToProps): boolean {
  try {
    return array(record(order).inputs).some(input =>
      array(record(input).refunds).some(refund => {
        const read = record(refund)
        return !creditedRefund({ refund: read, credited }) && same(read.recipient, recipient)
      }),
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
 * pay, within the move's amount, and its order matching what the move's terms rebuild. Relay's: its pinned solver and
 * contracts, the part's amount, refunds to the payer or the recipient only (out of Lighter, on Lighter only to
 * `payerAccount`, the account the transfer leaves from), the destination's token, its share of the move's floor, the
 * origin's fee on top covered by it too, the recipient or the account's destination calls. Main's own signer signs no
 * Circle's CCTP burn. The terms are the host's; what any of them could buy is a delivery to the key itself, to Main's
 * own Bybit or to a Lighter account Lighter reports the payer owns, at the move's own floor.
 */
function checkBridge({ bridge, payer, venueDeposit, now, lighterOwners, payerAccount }: CheckBridgeProps): CheckedBridge | PolicyDecision {
  if (bridge === undefined || !same(bridge.terms.payer, payer)) {
    return NOT_ALLOWED
  }
  // Circle's CCTP burns aren't signed here: only Relay's bridges are.
  if (bridge.provider !== undefined && bridge.provider !== BridgeProvider.RELAY) {
    return NOT_ALLOWED
  }
  if (!bridgeRecipient({ terms: bridge.terms, payer, venueDeposit, order: bridge.order, lighterOwners })) {
    return RECIPIENT
  }
  try {
    const amountIn = BigInt(bridge.amountIn)
    const originFee = BigInt(bridge.originFee ?? "0")
    const expect = { ...bridgeExpectation(bridge.terms, amountIn, bridge.fromWallet, originFee), payerAccount }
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
function relaySigned({ request, payer, venueDeposit, now, lighterOwners, expected }: RelaySignedProps): PolicyDecision {
  const checked = checkBridge({ bridge: request.bridge, payer, venueDeposit, now, lighterOwners })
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
function relayMapping({ request, payer, venueDeposit, now, lighterOwners }: RelayTypedProps): PolicyDecision {
  return relaySigned({
    request,
    payer,
    venueDeposit,
    now,
    lighterOwners,
    expected: ({ checked, nonce }: ExpectedTypedProps) => bridgeAuthorization(checked.orderId, payer, nonce),
  })
}

/**
 * The HyperCore `SendAsset` of a bridge: exactly the part, to Relay's pinned depository, from the key's own HyperCore
 * account, out of the dex the bridge names (its perps, or a unified account's spot), its perps where it names none.
 */
function relaySend({ request, payer, venueDeposit, now, lighterOwners }: RelayTypedProps): PolicyDecision {
  const sourceDex = request.bridge?.sourceDex ?? SourceDex.PERPS
  return relaySigned({
    request,
    payer,
    venueDeposit,
    now,
    lighterOwners,
    expected: ({ checked, nonce }: ExpectedTypedProps) => bridgeSendAsset(checked.expect.amountIn, nonce, sourceDex),
  })
}

/**
 * A wallet bridge's transaction from the key's own address, exactly as LaMarge's SDK rebuilds it for the checked order:
 * the `approve` of the part to Relay's pinned depository, in the origin's token, or the `depositErc20` of the part for
 * that order, the key its depositor, on the origin's chain. Gas and value are the caller's checks.
 */
function relayCall({ request, payer, venueDeposit, now, lighterOwners }: RelayCallProps): PolicyDecision {
  const checked = checkBridge({ bridge: request.bridge, payer, venueDeposit, now, lighterOwners })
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
function mainRelayTyped({ typedData, bridge, payer, venueDeposit, now, lighterOwners }: MainRelayTypedProps): PolicyDecision {
  const parsed = signRequest.safeParse({ kind: SignRequestKind.TYPED_DATA, ...typedData, bridge })
  if (!parsed.success || parsed.data.kind !== SignRequestKind.TYPED_DATA) {
    return NOT_ALLOWED
  }
  const request = parsed.data
  switch (request.primaryType) {
    case RelayPrimaryType.NONCE_MAPPING:
      return relayMapping({ request, payer, venueDeposit, now, lighterOwners })
    case RelayPrimaryType.SEND_ASSET:
      return relaySend({ request, payer, venueDeposit, now, lighterOwners })
    default:
      return NOT_ALLOWED
  }
}

/** A bridge's `approve` or deposit Main's own wallet is asked to send, held to the same checks, Main the payer. */
function mainRelayCall({ transaction, bridge, payer, venueDeposit, now, lighterOwners }: MainRelayCallProps): PolicyDecision {
  const read = relayBridge.safeParse(bridge)
  if (!read.success) {
    return NOT_ALLOWED
  }
  return relayCall({ request: { ...transaction, bridge: read.data }, payer, venueDeposit, now, lighterOwners })
}

/**
 * A bridge out of Lighter: Lighter's owner message for the transfer LaMarge's key, at `apiKey`, the index the signing
 * side pins, sends from the key's own Lighter account to Relay's pinned account, exactly as LaMarge's SDK rebuilds it for
 * the checked order: the part, Lighter's fee the bridge names on top and at most Lighter's cap, its memo the order's id,
 * on Lighter's chain. The order refunds on Lighter only to the account the transfer leaves from. Lighter takes the
 * message only signed by that account's owner: one naming another's account moves nothing.
 */
function relayLighter({ message, bridge, payer, venueDeposit, now, lighterOwners, apiKey }: RelayLighterProps): PolicyDecision {
  const read = TRANSFER_MESSAGE.exec(message)
  const nonce = hexNumber({ hex: read?.[1] })
  const from = hexNumber({ hex: read?.[2] })
  if (read === null || nonce === undefined || from === undefined) {
    return NOT_ALLOWED
  }
  const checked = checkBridge({ bridge, payer, venueDeposit, now, lighterOwners, payerAccount: String(from) })
  if ("allowed" in checked) {
    return checked
  }
  const fee = BigInt(bridge?.originFee ?? "0")
  if (checked.expect.from.venue !== MoveVenue.LIGHTER || fee > LIGHTER_MAX_TAKER_FEE) {
    return NOT_ALLOWED
  }
  try {
    const transfer = bridgeLighterTransfer(checked.orderId, from, apiKey, nonce, checked.expect.amountIn, fee)
    return transferMessage(transfer) === message ? ALLOWED : NOT_ALLOWED
  } catch {
    // A transfer the SDK wouldn't build is refused.
    return NOT_ALLOWED
  }
}

/** A bridge's transfer out of Lighter Main's own wallet is asked to sign, held to the same checks, Main the payer. */
function mainRelayMessage({ message, bridge, payer, venueDeposit, now, lighterOwners, apiKey }: MainRelayMessageProps): PolicyDecision {
  const read = relayBridge.safeParse(bridge)
  if (!read.success) {
    return NOT_ALLOWED
  }
  return relayLighter({ message, bridge: read.data, payer, venueDeposit, now, lighterOwners, apiKey })
}

export {
  bridgeLighterAccount,
  mainRelayCall,
  mainRelayMessage,
  mainRelayTyped,
  relayBridge,
  relayCall,
  relayLighter,
  relayMapping,
  RelayPrimaryType,
  relaySend,
  SourceDex,
}
