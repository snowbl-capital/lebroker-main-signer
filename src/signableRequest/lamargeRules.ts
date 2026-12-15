import {
  CHAINS,
  COLLATERAL_ROUTE,
  TAKER_API_KEYS,
  USDC_ASSET,
  asterTransfer,
  checkAsterApproval,
  checkAsterRequest,
  checkAsterTakeIntent,
  checkEscrowTyped,
  checkLighterTakeIntent,
  checkLoginChallenge,
  checkPermit,
  checkSend,
  checkWithdrawal,
  decimalsOf,
  fromHex,
  isPinnedEscrow,
  takePayments,
  toHex,
  transferMessage,
  uint,
  withdrawalCost,
  type TransferTyped,
  type Typed,
} from "@lamarge/sdk/protocol"
import { EIP712_DOMAIN, SignaturePayloadKind, SignatureRequestReason } from "../lebroker/accounts/model"
import { shortAddress } from "../lebroker/core/model"
import { asterWithdrawalEnvelope } from "../lebroker/venues/model"
import {
  LAMARGE_SIGNED_VENUES,
  LIGHTER_REGISTRATION_MESSAGE,
  LIGHTER_TRANSFER_MESSAGE,
  MAX_TAKE_LOSS_BPS,
  venueTakeRecipient,
} from "../lebroker/signer/model"
import { formatUnits } from "viem"
import {
  BPS,
  EIP712_DOMAIN_FIELDS,
  LAMARGE_DEPLOYMENTS,
  LAMARGE_PERMIT_SECONDS,
  OP_INTERNAL_TRANSFER,
  OP_TYPE,
  TAKE_DEPOSIT_VENUES,
} from "./constants"
import { LaMargeWord, PayeeKind, SignableRefusal, SignStarter, SignSummaryLabel, SignSummaryText } from "./enums"
import type {
  AttestedDeliveryProps,
  ChainOfProps,
  DeliveryVenueProps,
  KeepsValueProps,
  LaMargeMessageRuleProps,
  LaMargeSendRuleProps,
  LaMargeTypedProps,
  LaMargeTypedRuleProps,
  LighterTakeProps,
  SdkTypesProps,
  SendTypedProps,
  SignedDepositDeliveryProps,
  SignedVenueOnProps,
  SignSummary,
  StartedByProps,
  SummaryLine,
  TakeRecipientLinesProps,
  TakePaymentsProps,
  UnitsProps,
  VenueOfProps,
  VenueTakeProps,
} from "./types"
import {
  chainOf,
  deploymentEscrows,
  deploymentOf,
  feeNamedFills,
  hexIndex,
  isAddress,
  laMargeCheck,
  provenDeposit,
  recipientSubAccount,
  refuse,
  text,
  takePayee,
  toAccount,
  wholeNumber,
} from "./utils"

/**
 * Typed data as LaMarge's SDK checks it: its domain's four fields and none more, the chain id a number, and the domain's
 * own type named, as the wallet writes it.
 */
function sdkTyped({ typedData }: ChainOfProps): Typed {
  const names = Object.keys(typedData.domain)
  if (names.some(name => !EIP712_DOMAIN_FIELDS.some(field => field.name === name))) {
    refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  return {
    types: sdkTypes({ typedData, names }),
    primaryType: typedData.primaryType,
    domain: {
      name: text({ value: typedData.domain.name }),
      ...(typedData.domain.version === undefined ? {} : { version: text({ value: typedData.domain.version }) }),
      chainId: chainOf({ typedData }),
      verifyingContract: text({ value: typedData.domain.verifyingContract }),
    },
    message: typedData.message,
  }
}

/**
 * A send's typed data as LaMarge's SDK checks it: on Polymarket, its operation's typed data (`Op`), whose domain names
 * no contract, with the operation the request carries, which the SDK hashes again and compares to what's signed. Without
 * one, a Polymarket send can't be read, and is refused; any other venue's is typed data as any LaMarge request's.
 */
function sendTyped({ typedData, op }: SendTypedProps): TransferTyped {
  if (typedData.primaryType !== OP_TYPE) {
    return sdkTyped({ typedData })
  }
  if (op === undefined || op.type !== OP_INTERNAL_TRANSFER) {
    return refuse({ refusal: SignableRefusal.NO_SEND_OP })
  }
  const names = Object.keys(typedData.domain)
  if (names.some(name => !EIP712_DOMAIN_FIELDS.some(field => field.name === name)) || names.includes("verifyingContract")) {
    refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  return {
    types: sdkTypes({ typedData, names }),
    primaryType: OP_TYPE,
    domain: {
      name: text({ value: typedData.domain.name }),
      version: text({ value: typedData.domain.version }),
      chainId: chainOf({ typedData }),
    },
    message: {
      data: text({ value: typedData.message.data }),
      salt: wholeNumber({ value: typedData.message.salt }),
      ts: wholeNumber({ value: typedData.message.ts }),
    },
    op: { type: OP_INTERNAL_TRANSFER, args: op.args },
  }
}

/**
 * A LaMarge send from Main to another account on the same venue: only to one of the user's own open sub-accounts, or
 * one shared with them, the recipient read from the accounts the service lists, never the request's word alone.
 * LaMarge's SDK then rebuilds and checks what's signed against that recipient and the amount the request names
 * (`checkSend`), from Main's own account: on Polymarket, where the wallet shows only a hash, the operation the request
 * carries, whose account, token, amount and recipient it checks, and whose hash must be the one signed.
 */
function send({ typedData, user, accounts, approvedRecipients, now, request, send: asked }: LaMargeSendRuleProps): SignSummary {
  const to = recipientSubAccount({ address: asked.recipient, accounts, approvedRecipients })
  const typed = sendTyped({ typedData, op: asked.op })
  const sent = laMargeCheck({ check: () => BigInt(asked.amount) })
  laMargeCheck({ check: () => checkSend(typed, asked.venue, user.address, text({ value: to.address }), sent, now / 1000) })
  return {
    action: SignSummaryText.LAMARGE_SEND,
    lines: [
      { label: SignSummaryLabel.AMOUNT, value: units({ value: sent, venue: asked.venue }) },
      { label: SignSummaryLabel.TO, value: toAccount({ account: to }) },
      ...startedBy({ reason: request.reason }),
    ],
    chainId: typed.domain.chainId,
    payees: [{ address: text({ value: to.address }), kind: PayeeKind.ACCOUNT, name: to.name }],
  }
}

/** The LaMarge venue lebroker trades whose chain is `chainId` (`LAMARGE_SIGNED_VENUES`); refused for any other chain. */
function signedVenueOn({ chainId }: SignedVenueOnProps): string {
  const venue = Object.keys(CHAINS).find(name => LAMARGE_SIGNED_VENUES.has(name) && CHAINS[name]?.id === chainId)
  return venue ?? refuse({ refusal: SignableRefusal.UNKNOWN_CHAIN })
}

/** The LaMarge venue whose chain the domain names: its escrow's, its token's, or its withdrawal's. */
function venueOf({ typed }: VenueOfProps): string {
  return signedVenueOn({ chainId: typed.domain.chainId })
}

/** The LaMarge venue whose chain a payment's delivery names, one lebroker trades; refused for any other. */
function deliveryVenue({ paid }: DeliveryVenueProps): string {
  return signedVenueOn({ chainId: laMargeCheck({ check: () => Number(uint(paid.receiveChainId)) }) })
}

/**
 * A take held to LaMarge's attestation of it, where the signing side verified one: a take's own, never a setup step's,
 * from the venue Main pays on, each delivery into the venue and to the recipient LaMarge committed to. Inside Aster or
 * Lighter, where the payment goes to the maker, the attestation alone says where the take delivers. LaMarge's word
 * never widens what the rules allow: they still hold the recipient to Main, or to the deposit address Main signed.
 */
function checkAttested({ attested, from, deliveries }: AttestedDeliveryProps): void {
  if (attested === undefined) {
    return
  }
  if (attested.kind !== LaMargeWord.ATTESTED_TAKE) {
    return refuse({ refusal: SignableRefusal.NOT_ATTESTED_TAKE })
  }
  const terms = attested.terms
  if (
    terms.from !== from ||
    !deliveries.every(delivery => terms.to === delivery.to && isAddress({ address: delivery.recipient, other: terms.recipient }))
  ) {
    refuse({ refusal: SignableRefusal.NOT_ATTESTED_TAKE })
  }
}

/**
 * The one LaMarge venue all of a take's payments deliver on, each its own token on its chain, as LaMarge's SDK pins a
 * delivery against the take's venue (`checkTakeIntent`), which Main's wallet doesn't read: refused when a payment
 * delivers another token, or the payments deliver on more than one chain.
 */
function takeDelivery({ payments }: TakePaymentsProps): string {
  const venues = new Set(payments.map(paid => deliveryVenue({ paid })))
  const delivery = venues.size === 1 ? [...venues][0] : undefined
  const chain = delivery === undefined ? undefined : CHAINS[delivery]
  if (delivery === undefined || chain === undefined) {
    return refuse({ refusal: SignableRefusal.NOT_TAKE_DELIVERY })
  }
  if (!payments.every(paid => isAddress({ address: paid.receiveToken, other: chain.token }))) {
    refuse({ refusal: SignableRefusal.NOT_TAKE_DELIVERY })
  }
  return delivery
}

/**
 * Whether a take brings back at least what it pays less the most a take may lose (`MAX_TAKE_LOSS_BPS`): what all its
 * deliveries return together (`amountOut`) and what all its payments pay together (`amount`), both dollar stablecoins,
 * each counted at its own venue's decimals. One costly fill of a sweep passes when the take as a whole keeps its value,
 * as lebroker's own limits and LaMarge's `min_out` hold the whole take; a take to a maker who returns nearly nothing is
 * never one lebroker asks.
 */
function keepsValue({ payments, venue, delivery }: KeepsValueProps): boolean {
  const out = laMargeCheck({
    check: () => payments.reduce((sum, paid) => sum + uint(paid.amountOut), 0n) * 10n ** BigInt(decimalsOf(venue)),
  })
  const paidIn = laMargeCheck({
    check: () => payments.reduce((sum, paid) => sum + uint(paid.amount), 0n) * 10n ** BigInt(decimalsOf(delivery)),
  })
  return out * BPS >= paidIn * (BPS - MAX_TAKE_LOSS_BPS)
}

function units({ value, venue }: UnitsProps): string {
  return formatUnits(value, decimalsOf(venue))
}

/**
 * Whether a take's payment delivers straight to Main's deposit address on a venue LaMarge reaches only on chain
 * (`TAKE_DEPOSIT_VENUES`), Bybit's and Binance's: the request names that venue, and the recipient is the address the
 * signing side read itself for Main just now, the one Main signed there, its signature under that venue's type recovered
 * to Main in the browser, as for Hyperliquid's withdrawal straight into the venue. The request's word alone is never taken. A take's wallet
 * delivery names its recipient in each payment's `receiveRecipient`, which LaMarge's SDK holds to the take's own
 * (`checkTakeIntent`); a take paid inside Aster or Lighter has no such payment, and delivers to Main alone.
 */
function deliversToSignedDeposit({ paid, depositVenue, depositAddress }: SignedDepositDeliveryProps): boolean {
  if (depositVenue === undefined || !TAKE_DEPOSIT_VENUES.has(depositVenue)) {
    return false
  }
  if (depositAddress === undefined || depositAddress.venue !== depositVenue) {
    return refuse({ refusal: SignableRefusal.DEPOSIT_UNREAD })
  }
  const on = laMargeCheck({ check: () => Number(uint(paid.receiveChainId)) })
  return on === depositAddress.chainId && isAddress({ address: paid.receiveRecipient, other: depositAddress.address })
}

/**
 * The permit LaMarge's escrow takes Main's token with, only on moves Main signs: its pinned token, and the escrow of
 * the deployment the request is for.
 */
function permit({ typed, user, now, lamarge }: LaMargeTypedProps): SignSummary {
  const venue = venueOf({ typed })
  laMargeCheck({
    check: () =>
      checkPermit(
        { kind: LaMargeWord.PERMIT, signer: user.address, typed_data: typed },
        venue,
        user.address,
        LAMARGE_PERMIT_SECONDS,
        now / 1000,
      ),
  })
  // The SDK's check takes any environment's escrow as the spender: only the request's deployment's is.
  if (!isPinnedEscrow(venue, typed.message.spender, deploymentEscrows({ deployment: deploymentOf({ lamarge }) }))) {
    refuse({ refusal: SignableRefusal.OTHER_DEPLOYMENT_ESCROW })
  }
  return {
    action: SignSummaryText.LAMARGE_PERMIT,
    lines: [
      { label: SignSummaryLabel.TOKEN, value: shortAddress({ address: typed.domain.verifyingContract }) },
      { label: SignSummaryLabel.SPENDER, value: shortAddress({ address: text({ value: typed.message.spender }) }) },
    ],
    chainId: typed.domain.chainId,
  }
}

/**
 * A take's payment into the escrow of the deployment the request is for, paid by Main and nobody else, each of its
 * deliveries from that deployment's escrow too, or from the contract of a venue settled inside itself, to Main itself,
 * the wallet signing and never an address the request names, or to Main's own deposit address on a venue LaMarge
 * reaches only on chain (`deliversToSignedDeposit`), in that venue's own token on its chain, all of them on one, and
 * the whole take for at least what it pays less the most a take may lose. LaMarge's SDK pins these against the take's
 * fills (`checkTakeIntent`), which Main's wallet doesn't read: lebroker always takes for the account that pays.
 */
function payment({ typed, user, lamarge, request, depositAddress, attested }: LaMargeTypedProps): SignSummary {
  const venue = venueOf({ typed })
  const escrows = deploymentEscrows({ deployment: deploymentOf({ lamarge }) })
  laMargeCheck({ check: () => checkEscrowTyped(typed, venue, escrows) })
  const payments = laMargeCheck({ check: () => takePayments(typed) })
  if (
    !isAddress({ address: typed.message.payer, other: user.address }) ||
    !payments.every(paid => isAddress({ address: paid.payer, other: user.address }))
  ) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  // The SDK's take check takes any environment's escrow for a delivery: only the request's deployment's is.
  if (!payments.every(paid => isPinnedEscrow(deliveryVenue({ paid }), paid.receiveEscrow, escrows))) {
    refuse({ refusal: SignableRefusal.OTHER_DEPLOYMENT_ESCROW })
  }
  const depositVenue = request.payload.kind === SignaturePayloadKind.TYPED_DATA ? request.payload.depositVenue : undefined
  const intoDeposit = payments.filter(paid => !isAddress({ address: paid.receiveRecipient, other: user.address }))
  if (!intoDeposit.every(paid => deliversToSignedDeposit({ paid, depositVenue, depositAddress }))) {
    refuse({ refusal: SignableRefusal.NOT_TAKE_RECIPIENT })
  }
  const delivery = takeDelivery({ payments })
  checkAttested({
    attested,
    from: venue,
    deliveries: payments.map(paid => ({ to: deliveryVenue({ paid }), recipient: paid.receiveRecipient })),
  })
  if (!keepsValue({ payments, venue, delivery })) {
    refuse({ refusal: SignableRefusal.TAKE_LOSS })
  }
  const total = laMargeCheck({ check: () => payments.reduce((sum, paid) => sum + uint(paid.amount), 0n) })
  return {
    action: SignSummaryText.LAMARGE_PAYMENT,
    lines: [
      { label: SignSummaryLabel.AMOUNT, value: units({ value: total, venue }) },
      { label: SignSummaryLabel.PAYMENTS, value: String(payments.length) },
      ...(intoDeposit.length === 0 || depositAddress === undefined
        ? []
        : [{ label: SignSummaryLabel.DEPOSIT_ADDRESS, value: shortAddress({ address: depositAddress.address }) }]),
    ],
    chainId: typed.domain.chainId,
    // Each place its payments deliver to: Main itself, the deposit address Main signed, or both.
    payees: [
      ...(intoDeposit.length === payments.length ? [] : [{ address: user.address, kind: PayeeKind.MAIN, name: null }]),
      ...(intoDeposit.length === 0 || depositAddress === undefined
        ? []
        : [{ address: depositAddress.address, kind: PayeeKind.DEPOSIT_ADDRESS, name: depositAddress.venue }]),
    ],
  }
}

/** A refund of Main's own payment from the escrow of the deployment the request is for. */
function refund({ typed, user, lamarge }: LaMargeTypedProps): SignSummary {
  const venue = venueOf({ typed })
  const escrows = deploymentEscrows({ deployment: deploymentOf({ lamarge }) })
  laMargeCheck({ check: () => checkEscrowTyped(typed, venue, escrows) })
  if (!isAddress({ address: typed.message.payer, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  return { action: SignSummaryText.LAMARGE_REFUND, lines: [], chainId: typed.domain.chainId }
}

/** A venue's withdrawal LaMarge relays: to Main's own wallet only, as the SDK's checks pin it, for what it says. */
function withdrawal({ typed, user, now }: LaMargeTypedProps): SignSummary {
  const venue = venueOf({ typed })
  const cost = laMargeCheck({ check: () => withdrawalCost(venue, typed) })
  laMargeCheck({ check: () => checkWithdrawal(typed, venue, user.address, user.address, cost, now / 1000) })
  return {
    action: SignSummaryText.WITHDRAW_TO_MAIN,
    lines: [{ label: SignSummaryLabel.AMOUNT, value: units({ value: cost, venue }) }],
    chainId: typed.domain.chainId,
  }
}

/** Who started the move, as the request says it: the margin keeper, or the user; nothing for a reason of another kind. */
function startedBy({ reason }: StartedByProps): SummaryLine[] {
  switch (reason) {
    case SignatureRequestReason.MARGIN_KEEPER:
      return [{ label: SignSummaryLabel.STARTED_BY, value: SignStarter.MARGIN_KEEPER }]
    case SignatureRequestReason.MOVE:
      return [{ label: SignSummaryLabel.STARTED_BY, value: SignStarter.USER }]
    case SignatureRequestReason.SETUP:
    case SignatureRequestReason.RENEWAL:
    default:
      return []
  }
}

/**
 * A LaMarge take paid inside Aster: with one paid inside Lighter, the only case where Main pays someone who isn't one of
 * the user's accounts, the maker who fills the take, peer to peer, before LaMarge releases what Main receives. Only a transfer of exactly
 * the take's one fill, from Main, to that fill's maker recipient, under its id, with Main its taker and receiver, within
 * its windows, as LaMarge's SDK checks a take's payment (`checkAsterTakeIntent`). The take is the request's, as
 * LaMarge's API answered it: no maker's signature binds its recipient, so the summary names it.
 */
function asterTake({ typed, user, take, now, request, attested, depositAddress }: LaMargeTypedProps): SignSummary {
  const transfer = laMargeCheck({ check: () => asterTransfer(typed) })
  if (!isAddress({ address: transfer.user, other: user.address })) {
    refuse({ refusal: SignableRefusal.OTHER_MAIN })
  }
  if (take === null) {
    return refuse({ refusal: SignableRefusal.NO_TAKE })
  }
  const recipient = venueTake({ take, user, depositAddress })
  const item = { kind: LaMargeWord.ASTER_TRANSFER, signer: user.address, fill_id: take.fills[0]?.id, typed_data: typed }
  const fills = feeNamedFills({ take })
  laMargeCheck({ check: () => checkAsterTakeIntent([item], fills, take.input, user.address, recipient, now / 1000) })
  checkAttested({ attested, from: LaMargeWord.ASTER, deliveries: [{ to: take.input.to, recipient }] })
  return {
    action: SignSummaryText.LAMARGE_ASTER_TAKE,
    lines: [
      { label: SignSummaryLabel.AMOUNT, value: units({ value: transfer.amount, venue: LaMargeWord.ASTER }) },
      { label: SignSummaryLabel.MAKER, value: shortAddress({ address: transfer.to }) },
      ...takeRecipientLines({ recipient, user }),
      ...startedBy({ reason: request.reason }),
    ],
    chainId: typed.domain.chainId,
    payees: [takePayee({ recipient, user, depositAddress })],
  }
}

/**
 * A LaMarge take paid inside Lighter: as inside Aster, Main pays the maker who fills the take, peer to peer, before
 * LaMarge releases what Main receives, by Lighter's owner message for the transfer LaMarge's key sends from Main's
 * account. Only that message as LaMarge's SDK writes it, read field by field and written again the same: LaMarge's key
 * at its pinned index, USDC between collateral routes, on Lighter's chain. It goes from Main's Lighter account to the
 * maker's, as the take names them, and pays exactly the take's one fill, under its id, with Main its taker and receiver,
 * within its windows and Lighter's fee cap, as LaMarge's SDK checks a take's payment (`checkLighterTakeIntent`). The
 * take and its accounts are the request's, as LaMarge's API and Lighter's answered the executor: Main's wallet can't
 * read Lighter, so the summary names the maker's account.
 */
function lighterTake({ read, message, user, take, now, request, lamarge, attested, depositAddress }: LighterTakeProps): SignSummary {
  const fields = {
    from: hexIndex({ hex: read[2] }),
    to: hexIndex({ hex: read[3] }),
    asset: USDC_ASSET,
    fromRoute: COLLATERAL_ROUTE,
    toRoute: COLLATERAL_ROUTE,
    amount: BigInt(`0x${read[4] ?? ""}`),
    fee: BigInt(`0x${read[5] ?? ""}`),
    memo: fromHex(read[6] ?? ""),
    expiredAt: 0,
    nonce: hexIndex({ hex: read[1] }),
  }
  // Signed by the key of the deployment the request is for, at its pinned index: its message is this one, written again.
  const apiKey = deploymentOf({ lamarge }).lighterKeyIndex
  if (transferMessage({ ...fields, apiKey }) !== message) {
    refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
  const transfer = { ...fields, apiKey }
  if (take === null) {
    return refuse({ refusal: SignableRefusal.NO_TAKE })
  }
  const accounts = take.lighter ?? refuse({ refusal: SignableRefusal.NOT_TAKE_ACCOUNTS })
  if (transfer.from !== accounts.from_account_index || transfer.to !== accounts.to_account_index) {
    refuse({ refusal: SignableRefusal.NOT_TAKE_ACCOUNTS })
  }
  const terms = {
    api_key_index: transfer.apiKey,
    from_account_index: transfer.from,
    amount: String(transfer.amount),
    usdc_fee: String(transfer.fee),
    memo: toHex(transfer.memo),
  }
  const recipient = venueTake({ take, user, depositAddress })
  const item = { kind: LaMargeWord.LIGHTER_TRANSFER, signer: user.address, fill_id: take.fills[0]?.id, typed_data: terms }
  const fills = feeNamedFills({ take })
  laMargeCheck({
    check: () => checkLighterTakeIntent([item], fills, take.input, user.address, recipient, accounts.from_account_index, now / 1000),
  })
  checkAttested({ attested, from: LaMargeWord.LIGHTER, deliveries: [{ to: take.input.to, recipient }] })
  return {
    action: SignSummaryText.LAMARGE_LIGHTER_TAKE,
    lines: [
      { label: SignSummaryLabel.AMOUNT, value: units({ value: transfer.amount, venue: LaMargeWord.LIGHTER }) },
      { label: SignSummaryLabel.LIGHTER_FEE, value: units({ value: transfer.fee, venue: LaMargeWord.LIGHTER }) },
      { label: SignSummaryLabel.MAKER_LIGHTER, value: String(transfer.to) },
      ...takeRecipientLines({ recipient, user }),
      ...startedBy({ reason: request.reason }),
    ],
    chainId: null,
    payees: [takePayee({ recipient, user, depositAddress })],
  }
}

/**
 * Aster: a take's payment to its maker, the approval of LaMarge's agent, which never withdraws, or the envelope Aster
 * relays a move's withdrawal to Main's own wallet in, which Main signs after the withdrawal itself.
 */
function asterMessage({ typed, ...props }: LaMargeTypedProps): SignSummary {
  const aster = CHAINS[LaMargeWord.ASTER] ?? refuse({ refusal: SignableRefusal.UNKNOWN_VENUE })
  const message = text({ value: typed.message.msg })
  const chainId = typed.domain.chainId
  if (asterWithdrawalEnvelope({ msg: message, account: props.user.address, chainId })) {
    laMargeCheck({ check: () => checkAsterRequest(typed, chainId) })
    const amount = new URLSearchParams(message).get(LaMargeWord.AMOUNT) ?? ""
    return { action: SignSummaryText.LAMARGE_ASTER_ENVELOPE, lines: [{ label: SignSummaryLabel.AMOUNT, value: amount }], chainId }
  }
  if (chainId !== aster.id) {
    return asterTake({ ...props, typed })
  }
  const nonce = new URLSearchParams(message).get("nonce") ?? ""
  // The agent's name the request's deployment goes by: approving the other's would revoke that deployment's agent.
  const agentName = deploymentOf({ lamarge: props.lamarge }).asterAgentName
  laMargeCheck({
    check: () => checkAsterApproval({ message, nonce, expires_at: "", typed_data: typed }, props.user.address, props.now, agentName),
  })
  return { action: SignSummaryText.LAMARGE_ASTER_AGENT, lines: [], chainId: typed.domain.chainId }
}

/**
 * What Main signs for a LaMarge move: only what LaMarge's own SDK checks against its pinned deployment, and
 * whose funds go to its pinned escrow, back to Main, or, for a take paid inside Aster or Lighter, to the maker who
 * fills it.
 */
function laMargeTyped({ send: terms, ...props }: LaMargeTypedRuleProps): SignSummary {
  // A send to another account names its terms: held to them, never read as a withdrawal to Main.
  if (terms !== null) {
    return send({ ...props, send: terms })
  }
  const typed = sdkTyped(props)
  switch (typed.primaryType) {
    case LaMargeWord.PERMIT_TYPE:
      return permit({ ...props, send: terms, typed })
    case LaMargeWord.PAY_TAKE_TYPE:
      return payment({ ...props, send: terms, typed })
    case LaMargeWord.REFUND_TYPE:
      return refund({ ...props, send: terms, typed })
    case LaMargeWord.SEND_ASSET_TYPE:
    case LaMargeWord.ACTION_TYPE:
    case LaMargeWord.WITHDRAW_TYPE:
      return withdrawal({ ...props, send: terms, typed })
    case LaMargeWord.MESSAGE_TYPE:
      return asterMessage({ ...props, send: terms, typed })
    default:
      return refuse({ refusal: SignableRefusal.UNKNOWN_SHAPE })
  }
}

/**
 * A message for LaMarge: Main's sign-in on LaMarge's app, the registration of LaMarge's Lighter key at its index, or
 * the payment of a take inside Lighter to its maker.
 */
function laMargeMessage({ message, ...props }: LaMargeMessageRuleProps): SignSummary {
  const transfer = LIGHTER_TRANSFER_MESSAGE.exec(message)
  if (transfer !== null) {
    return lighterTake({ ...props, message, read: transfer })
  }
  const registration = LIGHTER_REGISTRATION_MESSAGE.exec(message)
  if (registration !== null) {
    const keyIndex = Number.parseInt(registration[3] ?? "", 16)
    if (!TAKER_API_KEYS.includes(keyIndex)) {
      refuse({ refusal: SignableRefusal.NOT_LEBROKER_KEY })
    }
    // Main's master account, as the executor read it on Lighter for Main's address before asking: never another's.
    const account = Number.parseInt(registration[2] ?? "", 16)
    if (props.lamarge?.lighterAccountIndex === undefined || account !== props.lamarge.lighterAccountIndex) {
      refuse({ refusal: SignableRefusal.NOT_MAIN_LIGHTER_ACCOUNT })
    }
    // At the index of the deployment the request is for: registering at another's would replace that deployment's key.
    if (keyIndex !== deploymentOf({ lamarge: props.lamarge }).lighterKeyIndex) {
      refuse({ refusal: SignableRefusal.OTHER_DEPLOYMENT_KEY })
    }
    return {
      action: SignSummaryText.LAMARGE_LIGHTER_KEY,
      lines: [
        { label: SignSummaryLabel.ACCOUNT_INDEX, value: String(account) },
        { label: SignSummaryLabel.KEY_INDEX, value: String(keyIndex) },
      ],
      chainId: null,
    }
  }
  const lines = message.split("\n")
  const origin = LAMARGE_DEPLOYMENTS.find(own => lines[0] === `${new URL(own.appOrigin).host}${LaMargeWord.SIGN_IN_LINE}`)?.appOrigin
  if (origin === undefined) {
    return refuse({ refusal: SignableRefusal.OPAQUE })
  }
  // Signed in on the app of the deployment the request is for, never another's.
  if (origin !== deploymentOf({ lamarge: props.lamarge }).appOrigin) {
    refuse({ refusal: SignableRefusal.UNKNOWN_DEPLOYMENT })
  }
  const challenge = {
    message,
    address: props.user.address,
    nonce: lines[8]?.slice(LaMargeWord.NONCE_PREFIX.length) ?? "",
    expires_at: lines[10]?.slice(LaMargeWord.EXPIRES_PREFIX.length) ?? "",
  }
  laMargeCheck({ check: () => checkLoginChallenge(challenge, origin, props.now) })
  return { action: SignSummaryText.LAMARGE_SIGN_IN, lines: [], chainId: null }
}

/** The types as LaMarge's SDK reads them: the domain's own type, of the fields it names, then the request's own. */
function sdkTypes({ typedData, names }: SdkTypesProps): Typed["types"] {
  return {
    EIP712Domain: EIP712_DOMAIN_FIELDS.filter(field => names.includes(field.name)),
    ...Object.fromEntries(
      Object.entries(typedData.types)
        .filter(entry => entry[0] !== EIP712_DOMAIN)
        .map(entry => [entry[0], [...entry[1]]]),
    ),
  }
}

/**
 * Whom a take paid inside Aster or Lighter delivers to: Main itself, or Main's own Bybit or Binance deposit address, the
 * one Main signed and the browser recovered to Main (`provenDeposit`), for a move into that venue, as LaMarge's signers all hold it
 * (`venueTakeRecipient`). Any other is refused: the request's word alone never names it.
 */
function venueTake({ take, user, depositAddress }: VenueTakeProps): string {
  const recipient = venueTakeRecipient({ take, payer: user.address, venueDeposit: provenDeposit({ depositAddress }) })
  return recipient ?? refuse({ refusal: SignableRefusal.NOT_TAKE_RECIPIENT })
}

/** The deposit address a take inside a venue delivers to, shown before Sign; nothing where it delivers to Main. */
function takeRecipientLines({ recipient, user }: TakeRecipientLinesProps): SummaryLine[] {
  if (isAddress({ address: recipient, other: user.address })) {
    return []
  }
  return [{ label: SignSummaryLabel.DEPOSIT_ADDRESS, value: shortAddress({ address: recipient }) }]
}

export { laMargeMessage, laMargeTyped }
