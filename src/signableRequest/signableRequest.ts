import { inspectDirectTransaction } from "@lamarge/sdk/direct"
import { formatUnits } from "viem"
import { AccountKind, SignatureRequestKind, SignaturePayloadKind } from "../lebroker/accounts/model"
import { VenueId } from "../lebroker/core/model"
import { GMX_PERMIT_PRIMARY_TYPE } from "../lebroker/venues/model"
import { HYPERLIQUID_CCTP_TYPE, OP_TYPE, POLYMARKET_PERPS_WITHDRAW_TYPE, SIGNATURE_CHAIN_IDS } from "./constants"
import { PayeeKind, SignableRefusal } from "./enums"
import { NotSignable } from "./errors"
import { laMargeMessage, laMargeTyped } from "./lamargeRules"
import { relayCallRule, relayMessageRule, relayTypedRule } from "./relayRules"
import { LIGHTER_REGISTRATION_MESSAGE } from "../lebroker/signer/model"
import {
  asterApproval,
  gmxApproval,
  gmxUsdcPermit,
  hyperliquidApproval,
  lighterProof,
  lighterRegistration,
  polymarketApproval,
  polymarketDeletion,
} from "./setupRules"
import {
  asterTransfer,
  asterWithdrawal,
  hyperliquidCctpDeposit,
  hyperliquidDepositWithdrawal,
  hyperliquidTransfer,
  hyperliquidWithdrawal,
  lighterFastWithdrawal,
  lighterTransfer,
  polymarketBridgeDeposit,
  polymarketPerpsToWallet,
} from "./transferRules"
import type { RuleProps, Signable, SignableRequestProps, SignSummary } from "./types"
import { refuse, ruleAccounts, stepped } from "./utils"

/** A venue's delegated access, given or renewed: lebroker's agent, proxy or key, and nothing else. */
function setupSummary({ request, ...props }: RuleProps): SignSummary {
  const payload = request.payload
  if (payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE) {
    return request.venue === VenueId.LIGHTER
      ? lighterRegistration({ ...props, request, message: payload.message })
      : refuse({ refusal: SignableRefusal.UNKNOWN_VENUE })
  }
  if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
    return refuse({ refusal: SignableRefusal.OPAQUE })
  }
  const typed = { ...props, request, typedData: payload.typedData }
  switch (request.venue) {
    case VenueId.HYPERLIQUID:
      return hyperliquidApproval(typed)
    case VenueId.ASTER:
      return asterApproval(typed)
    case VenueId.POLYMARKET_PERPS:
      return payload.typedData.primaryType === OP_TYPE
        ? polymarketDeletion({ ...typed, deletes: payload.deletes })
        : polymarketApproval(typed)
    case VenueId.LIGHTER:
      return lighterProof(typed)
    case VenueId.GMX:
      return payload.typedData.primaryType === GMX_PERMIT_PRIMARY_TYPE
        ? gmxUsdcPermit({ ...typed, permit: payload.gmxUsdcPermit })
        : gmxApproval({ ...typed, approval: payload.gmxSubaccountApproval })
    case null:
    default:
      return refuse({ refusal: SignableRefusal.UNKNOWN_VENUE })
  }
}

/**
 * A transfer from Main to one of the user's own sub-accounts, or one shared with them, where its destination can be
 * read before it's signed. Polymarket Perps signs a hash of its command, which can't be: the browser refuses it. Lighter's goes by
 * Main's transfer key, which Main's first transfer there makes: Main proves its Lighter account its own, registers the
 * key, then signs the transfer's owner message, each a request of the transfer's own.
 */
function transferSummary({ request, ...props }: RuleProps): SignSummary {
  const payload = request.payload
  if (payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE) {
    if (request.venue !== VenueId.LIGHTER) {
      return refuse({ refusal: SignableRefusal.OPAQUE })
    }
    const message = { ...props, request, message: payload.message }
    return LIGHTER_REGISTRATION_MESSAGE.test(payload.message) ? lighterRegistration(message) : lighterTransfer(message)
  }
  if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
    return refuse({ refusal: SignableRefusal.OPAQUE })
  }
  const typed = { ...props, request, typedData: payload.typedData }
  switch (request.venue) {
    case VenueId.HYPERLIQUID:
      return hyperliquidTransfer(typed)
    case VenueId.ASTER:
      return asterTransfer(typed)
    case VenueId.LIGHTER:
      return lighterProof(typed)
    case VenueId.POLYMARKET_PERPS:
      return refuse({ refusal: SignableRefusal.OPAQUE })
    case null:
    default:
      return refuse({ refusal: SignableRefusal.UNKNOWN_VENUE })
  }
}

/**
 * A withdrawal of Main's, to Main's own wallet only; or straight into a venue's deposit address for Main, where the
 * request names that venue: Hyperliquid's `withdraw3` or CCTP send, or Lighter's fast withdrawal, its owner message.
 * Lighter's fast withdrawal goes from Main's transfer key, which it readies first as Main's transfers do: Main's proof
 * of its account, then the key's registration, each held to the rules of a transfer's.
 */
function withdrawalSummary({ request, ...props }: RuleProps): SignSummary {
  const payload = request.payload
  if (payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE) {
    if (request.venue !== VenueId.LIGHTER) {
      return refuse({ refusal: SignableRefusal.OPAQUE })
    }
    const message = { ...props, request, message: payload.message }
    if (LIGHTER_REGISTRATION_MESSAGE.test(payload.message)) {
      return lighterRegistration(message)
    }
    return payload.depositVenue !== undefined
      ? lighterFastWithdrawal({ ...message, depositVenue: payload.depositVenue })
      : refuse({ refusal: SignableRefusal.OPAQUE })
  }
  if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
    return refuse({ refusal: SignableRefusal.OPAQUE })
  }
  const typed = { ...props, request, typedData: payload.typedData }
  if (payload.depositVenue !== undefined) {
    const into = { ...typed, depositVenue: payload.depositVenue }
    if (request.venue === VenueId.POLYMARKET_PERPS) {
      // Main's Perps margin withdrawn to its Deposit Wallet first, then the wallet's batch through the bridge.
      return payload.typedData.primaryType === POLYMARKET_PERPS_WITHDRAW_TYPE
        ? polymarketPerpsToWallet(into)
        : polymarketBridgeDeposit(into)
    }
    if (request.venue !== VenueId.HYPERLIQUID) {
      return refuse({ refusal: SignableRefusal.DEPOSIT_VENUE })
    }
    return payload.typedData.primaryType === HYPERLIQUID_CCTP_TYPE ? hyperliquidCctpDeposit(into) : hyperliquidDepositWithdrawal(into)
  }
  switch (request.venue) {
    case VenueId.HYPERLIQUID:
      return hyperliquidWithdrawal(typed)
    case VenueId.ASTER:
      return asterWithdrawal(typed)
    case VenueId.LIGHTER:
      return lighterProof(typed)
    case null:
    default:
      return refuse({ refusal: SignableRefusal.UNKNOWN_VENUE })
  }
}

/** A LaMarge move out of one of Main's venues. */
function laMargeSummary({ request, ...props }: RuleProps): SignSummary {
  const payload = request.payload
  if (payload.kind === SignaturePayloadKind.TRANSACTION) {
    return refuse({ refusal: SignableRefusal.OPAQUE })
  }
  // A move's Relay bridge out of Main's HyperCore account: held to the checks the signer holds a sub-account's to.
  if (payload.kind === SignaturePayloadKind.TYPED_DATA && payload.bridge !== undefined) {
    return relayTypedRule({ ...props, request, typedData: payload.typedData, bridge: payload.bridge })
  }
  // Out of Main's Lighter account: its transfer to Relay's account, held to the same checks.
  if (payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE && payload.bridge !== undefined) {
    return relayMessageRule({ ...props, request, message: payload.message, bridge: payload.bridge, lamarge: payload.lamarge ?? null })
  }
  return payload.kind === SignaturePayloadKind.TYPED_DATA
    ? laMargeTyped({
        ...props,
        request,
        typedData: payload.typedData,
        take: payload.take ?? null,
        lamarge: payload.lamarge ?? null,
        send: payload.send ?? null,
      })
    : laMargeMessage({ ...props, request, message: payload.message, take: payload.take ?? null, lamarge: payload.lamarge ?? null })
}

function summaryOf({ request, ...props }: RuleProps): SignSummary {
  if (!props.accounts.some(account => account.id === request.accountId && account.kind === AccountKind.MAIN)) {
    refuse({ refusal: SignableRefusal.OTHER_ACCOUNT })
  }
  if (request.payload.kind === SignaturePayloadKind.TRANSACTION) {
    if (request.kind !== SignatureRequestKind.LAMARGE_MOVE) {
      return refuse({ refusal: SignableRefusal.OPAQUE })
    }
    // A move's Relay bridge from Main's wallet: its `approve` or its deposit, exactly as Relay's order asks.
    if (request.payload.bridge !== undefined) {
      return relayCallRule({ ...props, request, transaction: request.payload.transaction, bridge: request.payload.bridge })
    }
    const terms = inspectDirectTransaction(request.payload.transaction, props.user.address, props.now)
    // GMX withdrawals have no application nonce; browser prompts need a server-wide claim before exposing them.
    if (terms.step === "withdrawal") {
      return refuse({ refusal: SignableRefusal.OPAQUE })
    }
    return {
      action: `LaMarge ${terms.step}`,
      chainId: request.payload.transaction.chainId,
      lines: [
        { label: "Venue", value: terms.venue },
        { label: "Token", value: terms.token },
        { label: "Amount", value: formatUnits(terms.amount, 6) },
        { label: "Recipient", value: terms.recipient },
        { label: "Minimum received", value: formatUnits(terms.minimum, 6) },
        { label: "Network fee", value: "Paid by your wallet" },
      ],
      payees: [{ address: terms.recipient, kind: PayeeKind.ADDRESS, name: null }],
    }
  }
  switch (request.kind) {
    case SignatureRequestKind.VENUE_SETUP:
    case SignatureRequestKind.VENUE_RENEWAL:
      return setupSummary({ ...props, request })
    case SignatureRequestKind.TRANSFER:
      return transferSummary({ ...props, request })
    case SignatureRequestKind.WITHDRAWAL:
      return withdrawalSummary({ ...props, request })
    case SignatureRequestKind.LAMARGE_MOVE:
      return laMargeSummary({ ...props, request })
    default:
      return refuse({ refusal: SignableRefusal.UNKNOWN_KIND })
  }
}

/**
 * Whether Main's wallet may sign a request, read from the request alone: a strict allowlist of what lebroker asks
 * for each kind, its exact domain and types, its destinations among the user's own accounts and the sub-accounts shared
 * with them that Main's signed address book approves, or Main itself, and the one chain it may be signed on, the wallet's own or one of `SIGNATURE_CHAIN_IDS`. A
 * request the service built otherwise, as a compromised host would, is refused before the wallet opens, and the summary
 * says what is signed in place of the service's words.
 */
function signableRequest({ request, ...props }: SignableRequestProps): Signable {
  try {
    const askedAt = Date.parse(request.createdAt)
    // Every lifetime lebroker asks for is bounded from when it asked: a request that doesn't say when can't be bounded.
    if (!Number.isFinite(askedAt)) {
      refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
    }
    const summary = stepped({
      summary: summaryOf({ ...props, request, accounts: ruleAccounts(props), askedAt, now: props.now ?? Date.now() }),
      step: request.payload.step,
    })
    // Signed on the chain the wallet shows, or on one the wallet can be switched to: never another.
    if (summary.chainId !== null && summary.chainId !== props.walletChainId && !SIGNATURE_CHAIN_IDS.has(summary.chainId)) {
      refuse({ refusal: SignableRefusal.UNKNOWN_CHAIN })
    }
    return { ok: true, summary }
  } catch (error) {
    return { ok: false, refusal: error instanceof NotSignable ? error.message : SignableRefusal.UNKNOWN_SHAPE }
  }
}

export { signableRequest }
