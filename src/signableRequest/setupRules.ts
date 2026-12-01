import { isLighterKeyIndex } from "../lebroker/accounts/model"
import { shortAddress, VenueId } from "../lebroker/core/model"
import {
  AsterBoolean,
  LIGHTER_REGISTRATION_MESSAGE,
  MAIN_LIGHTER_ACCOUNT_PROOF_TYPES,
  MAX_PROOF_LIFETIME_MS,
  SUB_ACCOUNT_PROOF_DOMAIN,
} from "../lebroker/signer/model"
import {
  ASTER_AGENT_TTL_MS,
  ASTER_APPROVAL_CHAIN_ID,
  ASTER_MESSAGE_TYPES,
  ASTER_SIGN_DOMAIN,
  GMX_APPROVAL_DOMAIN,
  GMX_APPROVAL_PRIMARY_TYPE,
  GMX_APPROVAL_TYPES,
  GMX_NO_INTEGRATION,
  GMX_NO_SIGNATURE_WRAPPER,
  GMX_PERMIT_DOMAIN,
  GMX_PERMIT_PRIMARY_TYPE,
  GMX_PERMIT_TYPES,
  GMX_PERMIT_VALUE,
  GMX_SUBACCOUNT_MAX_ACTIONS,
  GMX_SUBACCOUNT_ORDER_ACTION,
  GMX_SUBACCOUNT_TTL_MS,
  GMX_TOKEN_ROUTER,
  HYPERLIQUID_AGENT_MAX_VALIDITY_MS,
  HYPERLIQUID_APPROVE_AGENT_TYPES,
  HYPERLIQUID_USER_SIGNED_DOMAIN,
  HYPERLIQUID_VALID_UNTIL,
  POLYMARKET_CREATE_PROXY_TYPES,
  POLYMARKET_OP_TYPES,
  POLYMARKET_PROXY_TTL_MS,
  POLYMARKET_SIGN_DOMAIN,
  asterAgentNames,
  polymarketDeleteProxyOp,
  polymarketOpHash,
} from "../lebroker/venues/model"
import { formatCount } from "../helpers/formatCount/formatCount"
import { getAddress } from "viem"
import { ASTER_AGENT_TERMS, ASTER_APPROVAL_FIELDS, CLOCK_SLACK_MS, HYPERLIQUID_MAINNET, SIGNATURE_CHAIN_IDS } from "./constants"
import { SignableRefusal, SignSummaryLabel, SignSummaryText } from "./enums"
import type {
  DelegateProps,
  GmxApprovalRuleProps,
  GmxPermitRuleProps,
  MessageRuleProps,
  PolymarketDeletionProps,
  SignSummary,
  TypedRuleProps,
} from "./types"
import { allowedChain, atMost, chainOf, expectDomain, expectTypes, isAddress, queryFields, refuse, text, until, wholeNumber } from "./utils"

/** An agent or proxy lebroker's signer made: an address, never Main's own. */
function delegate({ address, main }: DelegateProps): string {
  if (typeof address !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(address) || isAddress({ address, other: main })) {
    return refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  return address
}

/**
 * Hyperliquid: Main approves lebroker's named agent, under this deployment's name, for 180 days at most, on the chain
 * its wallet shows or one lebroker signs on, which the wallet is switched to.
 */
function hyperliquidApproval({ typedData, user, walletChainId, askedAt, hyperliquidAgentName }: TypedRuleProps): SignSummary {
  const chainId = allowedChain({ chainId: chainOf({ typedData }), allowed: [walletChainId, ...SIGNATURE_CHAIN_IDS] })
  expectDomain({ typedData, domain: { ...HYPERLIQUID_USER_SIGNED_DOMAIN, chainId } })
  expectTypes({ typedData, types: HYPERLIQUID_APPROVE_AGENT_TYPES, primaryType: "HyperliquidTransaction:ApproveAgent" })
  if (typedData.message.hyperliquidChain !== HYPERLIQUID_MAINNET) {
    refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  const prefix = `${hyperliquidAgentName} ${HYPERLIQUID_VALID_UNTIL} `
  const agentName = text({ value: typedData.message.agentName })
  const end = agentName.startsWith(prefix) ? agentName.slice(prefix.length) : ""
  const validUntil = /^\d{1,16}$/.test(end) ? Number(end) : refuse({ refusal: SignableRefusal.NOT_LEBROKER_AGENT })
  atMost({ value: validUntil - wholeNumber({ value: typedData.message.nonce }), max: HYPERLIQUID_AGENT_MAX_VALIDITY_MS })
  atMost({ value: validUntil, max: askedAt + HYPERLIQUID_AGENT_MAX_VALIDITY_MS + CLOCK_SLACK_MS })
  const agent = delegate({ address: typedData.message.agentAddress, main: user.address })
  return {
    action: SignSummaryText.APPROVE_HYPERLIQUID_AGENT,
    lines: [
      { label: SignSummaryLabel.AGENT, value: shortAddress({ address: agent }) },
      { label: SignSummaryLabel.VALID_UNTIL, value: until({ ms: validUntil }) },
      { label: SignSummaryLabel.CHAIN, value: String(chainId) },
    ],
    chainId,
  }
}

/**
 * Aster: Main approves one of lebroker's agents for 180 days at most, never to withdraw, each under its own name in this
 * deployment with its own permissions alone: the trading agent trades perps, never Spot; the conversion agent trades
 * Spot, a move's conversion of USDC to USDT, never perps. Aster keeps one agent per name, so an approval under another
 * name would revoke another's, another deployment's on the same Main included.
 */
function asterApproval({ typedData, user, askedAt, asterAgentName }: TypedRuleProps): SignSummary {
  expectDomain({ typedData, domain: { ...ASTER_SIGN_DOMAIN, chainId: ASTER_APPROVAL_CHAIN_ID } })
  expectTypes({ typedData, types: ASTER_MESSAGE_TYPES, primaryType: "Message" })
  const fields = queryFields({ query: text({ value: typedData.message.msg }), names: ASTER_APPROVAL_FIELDS })
  if (!isAddress({ address: fields.user, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  const names = asterAgentNames({ name: asterAgentName })
  const terms =
    ASTER_AGENT_TERMS.find(entry => names[entry.kind] === fields.agentName) ?? refuse({ refusal: SignableRefusal.NOT_LEBROKER_AGENT })
  if (fields.canWithdraw !== AsterBoolean.FALSE) {
    refuse({ refusal: SignableRefusal.WITHDRAW_PERMISSION })
  }
  if (fields.canSpotTrade !== terms.spot || fields.canPerpTrade !== terms.perp) {
    refuse({ refusal: SignableRefusal.OTHER_PERMISSIONS })
  }
  if (fields.signatureChainId !== String(ASTER_APPROVAL_CHAIN_ID)) {
    refuse({ refusal: SignableRefusal.UNKNOWN_CHAIN })
  }
  const expiry = wholeNumber({ value: fields.expired })
  atMost({ value: expiry, max: askedAt + ASTER_AGENT_TTL_MS + CLOCK_SLACK_MS })
  const agent = delegate({ address: fields.agentAddress, main: user.address })
  return {
    action: terms.action,
    lines: [
      { label: SignSummaryLabel.AGENT, value: shortAddress({ address: agent }) },
      { label: SignSummaryLabel.VALID_UNTIL, value: until({ ms: expiry }) },
    ],
    chainId: ASTER_APPROVAL_CHAIN_ID,
  }
}

/** Polymarket Perps: Main approves lebroker's proxy for a week at most. */
function polymarketApproval({ typedData, user, askedAt }: TypedRuleProps): SignSummary {
  expectDomain({ typedData, domain: POLYMARKET_SIGN_DOMAIN })
  expectTypes({ typedData, types: POLYMARKET_CREATE_PROXY_TYPES, primaryType: "CreateProxy" })
  const expiry = wholeNumber({ value: typedData.message.exp })
  atMost({ value: expiry, max: askedAt + POLYMARKET_PROXY_TTL_MS + CLOCK_SLACK_MS })
  const proxy = delegate({ address: typedData.message.addr, main: user.address })
  return {
    action: SignSummaryText.APPROVE_POLYMARKET_PROXY,
    lines: [
      { label: SignSummaryLabel.PROXY, value: shortAddress({ address: proxy }) },
      { label: SignSummaryLabel.VALID_UNTIL, value: until({ ms: expiry }) },
    ],
    chainId: POLYMARKET_SIGN_DOMAIN.chainId,
  }
}

/**
 * Polymarket Perps, before a renewal: Main deletes an older proxy, never Main itself. The wallet shows only the hash of
 * the deletion, so it's rebuilt from the proxy the request names, and must be the one signed.
 */
function polymarketDeletion({ typedData, user, deletes }: PolymarketDeletionProps): SignSummary {
  expectDomain({ typedData, domain: POLYMARKET_SIGN_DOMAIN })
  expectTypes({ typedData, types: POLYMARKET_OP_TYPES, primaryType: "Op" })
  const named = deletes?.venue === VenueId.POLYMARKET_PERPS ? deletes.key : refuse({ refusal: SignableRefusal.NO_DELETED_PROXY })
  const proxy = getAddress(delegate({ address: named, main: user.address }))
  const signed = text({ value: typedData.message.data }).toLowerCase()
  if (signed !== polymarketOpHash({ op: polymarketDeleteProxyOp({ proxy }) }).toLowerCase()) {
    refuse({ refusal: SignableRefusal.OTHER_DELETION })
  }
  return {
    action: SignSummaryText.DELETE_POLYMARKET_PROXY,
    lines: [{ label: SignSummaryLabel.PROXY, value: shortAddress({ address: proxy }) }],
    chainId: POLYMARKET_SIGN_DOMAIN.chainId,
  }
}

/** Lighter, first: Main proves the Lighter account is its own, for its own account, a day at most. */
function lighterProof({ typedData, user, request, askedAt }: TypedRuleProps): SignSummary {
  expectDomain({ typedData, domain: SUB_ACCOUNT_PROOF_DOMAIN })
  expectTypes({ typedData, types: MAIN_LIGHTER_ACCOUNT_PROOF_TYPES, primaryType: "MainLighterAccount" })
  if (typedData.message.owner !== user.id || !isAddress({ address: typedData.message.main, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  if (typedData.message.account !== request.accountId) {
    refuse({ refusal: SignableRefusal.OTHER_ACCOUNT })
  }
  atMost({ value: wholeNumber({ value: typedData.message.deadline }) * 1000, max: askedAt + MAX_PROOF_LIFETIME_MS + CLOCK_SLACK_MS })
  return {
    action: SignSummaryText.PROVE_LIGHTER_ACCOUNT,
    lines: [{ label: SignSummaryLabel.ACCOUNT_INDEX, value: String(wholeNumber({ value: typedData.message.accountIndex })) }],
    chainId: SUB_ACCOUNT_PROOF_DOMAIN.chainId,
  }
}

/** Lighter, then: Main signs the registration of lebroker's key, at one of its own indexes only, 200 to 252. */
function lighterRegistration({ message }: MessageRuleProps): SignSummary {
  const read = LIGHTER_REGISTRATION_MESSAGE.exec(message) ?? refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  const apiKeyIndex = Number.parseInt(read[3] ?? "", 16)
  if (!isLighterKeyIndex({ apiKeyIndex })) {
    refuse({ refusal: SignableRefusal.NOT_LEBROKER_KEY })
  }
  return {
    action: SignSummaryText.REGISTER_LIGHTER_KEY,
    lines: [
      { label: SignSummaryLabel.ACCOUNT_INDEX, value: String(Number.parseInt(read[2] ?? "", 16)) },
      { label: SignSummaryLabel.KEY_INDEX, value: String(apiKeyIndex) },
    ],
    chainId: null,
  }
}

/**
 * GMX: Main approves lebroker's key as a subaccount of its wallet, for orders alone, 90 days and 18,000 orders at most,
 * on Arbitrum, through GMX's 2.2.1 subaccount router: an approval for any other router, or of another wallet's
 * account, is refused. GMX pays every order's output to Main's wallet, and a subaccount can't withdraw. The terms the
 * request states beside it must be the ones signed.
 */
function gmxApproval({ typedData, user, askedAt, approval }: GmxApprovalRuleProps): SignSummary {
  expectDomain({ typedData, domain: GMX_APPROVAL_DOMAIN })
  expectTypes({ typedData, types: GMX_APPROVAL_TYPES, primaryType: GMX_APPROVAL_PRIMARY_TYPE })
  if (!isAddress({ address: typedData.message.account, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  if (
    typedData.message.shouldAdd !== true ||
    text({ value: typedData.message.integrationId }).toLowerCase() !== GMX_NO_INTEGRATION.toLowerCase() ||
    text({ value: typedData.message.eip6492SignatureWrapperHash }).toLowerCase() !== GMX_NO_SIGNATURE_WRAPPER.toLowerCase()
  ) {
    refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  wholeNumber({ value: typedData.message.revocationCounter })
  if (text({ value: typedData.message.actionType }).toLowerCase() !== GMX_SUBACCOUNT_ORDER_ACTION.toLowerCase()) {
    refuse({ refusal: SignableRefusal.OTHER_PERMISSIONS })
  }
  if (wholeNumber({ value: typedData.message.desChainId }) !== GMX_APPROVAL_DOMAIN.chainId) {
    refuse({ refusal: SignableRefusal.UNKNOWN_CHAIN })
  }
  wholeNumber({ value: typedData.message.nonce })
  const expiresAt = wholeNumber({ value: typedData.message.expiresAt }) * 1000
  atMost({ value: expiresAt, max: askedAt + GMX_SUBACCOUNT_TTL_MS + CLOCK_SLACK_MS })
  atMost({ value: wholeNumber({ value: typedData.message.deadline }) * 1000, max: expiresAt })
  const orders = wholeNumber({ value: typedData.message.maxAllowedCount })
  if (orders > GMX_SUBACCOUNT_MAX_ACTIONS) {
    refuse({ refusal: SignableRefusal.TOO_MANY_ORDERS })
  }
  const key = delegate({ address: typedData.message.subaccount, main: user.address })
  if (
    approval === undefined ||
    !isAddress({ address: approval.subaccount, other: key }) ||
    approval.expiresAt !== expiresAt ||
    approval.maxAllowedCount !== orders ||
    approval.chainId !== GMX_APPROVAL_DOMAIN.chainId
  ) {
    refuse({ refusal: SignableRefusal.OTHER_TERMS })
  }
  return {
    action: SignSummaryText.APPROVE_GMX_KEY,
    lines: [
      { label: SignSummaryLabel.KEY, value: shortAddress({ address: key }) },
      { label: SignSummaryLabel.VALID_UNTIL, value: until({ ms: expiresAt }) },
      { label: SignSummaryLabel.MAX_ORDERS, value: formatCount({ value: orders }) },
      { label: SignSummaryLabel.CHAIN, value: String(GMX_APPROVAL_DOMAIN.chainId) },
    ],
    chainId: GMX_APPROVAL_DOMAIN.chainId,
  }
}

/**
 * Main's USDC permit for GMX's Router, asked after its subaccount approval where Main's wallet gave the Router no
 * allowance: native USDC's own domain on Arbitrum, Main the owner, GMX's Router the spender, at most as long as the
 * approval lasts. GMX's Router moves tokens only for GMX's own contracts, for Main's own orders.
 */
function gmxUsdcPermit({ typedData, user, askedAt, permit }: GmxPermitRuleProps): SignSummary {
  expectDomain({ typedData, domain: GMX_PERMIT_DOMAIN })
  expectTypes({ typedData, types: GMX_PERMIT_TYPES, primaryType: GMX_PERMIT_PRIMARY_TYPE })
  if (!isAddress({ address: typedData.message.owner, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  if (
    !isAddress({ address: typedData.message.spender, other: GMX_TOKEN_ROUTER }) ||
    permit === undefined ||
    !isAddress({ address: permit.spender, other: GMX_TOKEN_ROUTER }) ||
    permit.chainId !== GMX_PERMIT_DOMAIN.chainId
  ) {
    refuse({ refusal: SignableRefusal.OTHER_TERMS })
  }
  if (text({ value: typedData.message.value }) !== GMX_PERMIT_VALUE.toString()) {
    refuse({ refusal: SignableRefusal.OTHER_TERMS })
  }
  wholeNumber({ value: typedData.message.nonce })
  const deadline = wholeNumber({ value: typedData.message.deadline }) * 1000
  atMost({ value: deadline, max: askedAt + GMX_SUBACCOUNT_TTL_MS + CLOCK_SLACK_MS })
  return {
    action: SignSummaryText.PERMIT_GMX_USDC,
    lines: [
      { label: SignSummaryLabel.SPENDER, value: shortAddress({ address: GMX_TOKEN_ROUTER }) },
      { label: SignSummaryLabel.VALID_UNTIL, value: until({ ms: deadline }) },
      { label: SignSummaryLabel.CHAIN, value: String(GMX_PERMIT_DOMAIN.chainId) },
    ],
    chainId: GMX_PERMIT_DOMAIN.chainId,
  }
}

export {
  asterApproval,
  gmxApproval,
  gmxUsdcPermit,
  hyperliquidApproval,
  lighterProof,
  lighterRegistration,
  polymarketApproval,
  polymarketDeletion,
}
