import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { readFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { POLYGON_USDC } from "@lamarge/sdk/direct"
import { CHAINS } from "@lamarge/sdk/protocol"
import { encodeFunctionData, erc20Abi, getAddress, recoverTypedDataAddress, type Address } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { openAddressBookRecord } from "../addressBookRecord/addressBookRecord"
import { createApiClient } from "../api/api"
import { ApiErrorText } from "../api/enums"
import { LogEvent, SessionStage, StreamStage } from "../log/enums"
import { addressBookMessage } from "../lebroker/accounts/addressBookMessage/addressBookMessage"
import {
  AccountKind,
  AccountState,
  AddressBookStatement,
  SignatureRequestKind,
  SignatureRequestState,
  typedDataFromWire,
  SignaturePayloadKind,
} from "../lebroker/accounts/model"
import { COLLATERAL_ROUTE, USDC_ASSET, fromHex, transferMessage } from "@lamarge/sdk/protocol"
import { ChainId, Network, VenueId, shortAddress } from "../lebroker/core/model"
import {
  DepositProofVenue,
  MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
  MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
  SUB_ACCOUNT_PROOF_DOMAIN,
} from "../lebroker/signer/model"
import { SignRequestError } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/enums"
import { VenueDepositState } from "../lebroker/web/hooks/venueDeposit/useVenueDepositQuery/enums"
import { SignableRefusal, SignSummaryText } from "../signableRequest/enums"
import { hyperliquidCctpSendRequest, hyperliquidWithdrawRequest } from "../signableRequest/testing/builders/builders"
import { AsterAgentKind, HYPERLIQUID_CCTP_DOMAINS } from "../lebroker/venues/model"
import { FAKE_FUTURE_KIND } from "../testing/fakeApi/constants"
import { createFakeApi } from "../testing/fakeApi/fakeApi"
import type { FakeApi } from "../testing/fakeApi/types"
import { ApiRefusalCode } from "../lebroker/web/enums"
import { UNSEEN_RETRY_MS, UNSEEN_TRIES } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/constants"
import type { SignatureRequestView } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import { openSentTransactions } from "../sentTransactions/sentTransactions"
import { ChainRefusalReason } from "../walletChains/enums"
import type { TransactionCall } from "../walletChains/types"
import {
  approvalRequest,
  asterApprovalRequest,
  fakeChains,
  fakeUserOf,
  lighterWithdrawalRequest,
  logCollector,
  manualTimers,
  requestOf,
  transferRequest,
} from "../testing/fixtures/fixtures"
import type { ApproveProps, FakeChains, SetUpProps, TransactionRequestProps } from "../testing/fixtures/types"
import { WalletKey } from "../wallets/wallets"
import {
  DEPOSIT_ADDRESS_CACHE_MS,
  DEPOSIT_ADDRESS_PAUSE_MS,
  DROP_CONFIRM_MS,
  LOOKUP_WAIT_FIRST_MS,
  MAX_BLIND_PASSES,
  MAX_DECLINE_REASON,
  MAX_SEND_ATTEMPTS,
  RATE_LIMIT_BACKOFF_MAX_MS,
  RATE_LIMIT_BACKOFF_MS,
  STALE_AFTER_MS,
} from "./constants"
import { DeclineNote, DropCause, FailedStep, ReadFailure, ReadSubject, SignerRefusal } from "./enums"
import { declineWords } from "./utils"
import { createWalletSigner } from "./walletSigner"

const AGENT = privateKeyToAccount(generatePrivateKey()).address
const SUB = privateKeyToAccount(generatePrivateKey()).address
const STRANGER = privateKeyToAccount(generatePrivateKey()).address
/** A sub-account another user shares with Main's user, and that user's own Main. */
const SHARED_SUB = privateKeyToAccount(generatePrivateKey()).address
const OWNER = privateKeyToAccount(generatePrivateKey()).address

/** lebroker's live deployment, as `LEBROKER_URL` names it. */
const LEBROKER_LIVE = "https://app.leneutre.trade"

const opened: FakeApi[] = []

/** The address books' record files the tests wrote, removed after each. */
const recordFiles: string[] = []

afterEach(async () => {
  await Promise.all(opened.splice(0).map(api => api.stop()))
  await Promise.all(recordFiles.splice(0).map(path => rm(path, { force: true })))
})

/** A fresh file for an address book's record, removed after the test. */
function recordFile(): string {
  const path = join(tmpdir(), `main-signer-address-book-${randomUUID()}.json`)
  recordFiles.push(path)
  return path
}

/**
 * One Main wallet, a throwaway key, signed in to a fake service of its own, with its address book's record; with a
 * sub-account another user shares with it when `shared` says so.
 */
async function setUp({
  label = "main",
  userId = "user-1",
  appOrigin,
  now,
  recordPath = recordFile(),
  shared = false,
  settings,
}: SetUpProps = {}) {
  const key = generatePrivateKey()
  const wallet = new WalletKey({ key, label })
  const user = fakeUserOf({
    id: userId,
    address: wallet.info.address,
    subAddress: SUB,
    ...(shared ? { sharedAddress: SHARED_SUB, ownerAddress: OWNER } : {}),
  })
  const api = createFakeApi({ users: [user], ...(settings === undefined ? {} : { deployment: settings }) })
  opened.push(api)
  const logs = logCollector()
  const timers = manualTimers()
  const origin = appOrigin ?? api.url.origin
  const deployment = new URL(origin).host
  const client = createApiClient({ baseUrl: api.url, wallet, chainId: null, log: logs.log })
  const chains = fakeChains()
  const sentPath = recordFile()
  const signer = createWalletSigner({
    wallet,
    client,
    chainId: null,
    appOrigin: origin,
    record: await openAddressBookRecord({ path: recordPath, deployment }),
    chains,
    sent: await openSentTransactions({ path: sentPath }),
    log: logs.log,
    timers,
    ...(now === undefined ? {} : { now }),
  })
  return { key, wallet, user, api, logs, timers, signer, mainId: `${userId}-main`, deployment, recordPath, chains, sentPath }
}

/** Main's address-book entry naming these addresses, listed by the service; its message. */
async function approve({
  ctx,
  recipients,
  statement = AddressBookStatement.APPROVE,
  at = Date.now(),
  deployment = ctx.deployment,
  key = ctx.key,
  listed = recipients,
}: ApproveProps): Promise<string> {
  const message = addressBookMessage({
    statement,
    deployment,
    main: ctx.wallet.info.address,
    recipients: recipients.map((address, index) => ({ address, label: `Sub-account ${String(index + 1)}` })),
    at,
  })
  ctx.api.addEntry({
    userId: ctx.user.id,
    message,
    signature: await privateKeyToAccount(key).signMessage({ message }),
    recipients: listed.map(address => ({ address, label: "Sub-account" })),
  })
  return message
}

describe("a waiting request", () => {
  test("is signed with Main's key and sent, when the allowlist accepts it", async () => {
    const ctx = await setUp()
    const request = approvalRequest({ id: "req-1", accountId: ctx.mainId, agent: AGENT })
    ctx.api.addRequest({ userId: ctx.user.id, request })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-1"])
    const payload = request.payload
    if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
      throw new Error("typed data expected")
    }
    const signer = await recoverTypedDataAddress({
      ...typedDataFromWire({ payload: payload.typedData }),
      signature: ctx.api.submissions[0]?.signature ?? "0x",
    })
    expect(signer).toBe(ctx.wallet.info.address)
    const signed = ctx.logs.read().filter(line => line.event === LogEvent.SIGNED)
    expect(signed).toHaveLength(1)
    expect(signed[0]).toMatchObject({
      wallet: "main",
      address: ctx.wallet.info.address,
      requestId: "req-1",
      kind: request.kind,
      venue: "hyperliquid",
    })
  })

  test("is never signed when the allowlist refuses it, and the refusal is told once, to the logs and to lebroker", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "req-2", accountId: ctx.mainId, destination: STRANGER }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.calls.filter(call => call.endsWith("/sign"))).toHaveLength(0)
    const refused = ctx.logs.read().filter(line => line.event === LogEvent.REFUSED)
    expect(refused).toHaveLength(1)
    expect(refused[0]).toMatchObject({ requestId: "req-2", reason: SignableRefusal.NOT_YOUR_ACCOUNT })
    expect(ctx.api.declines).toEqual([{ requestId: "req-2", reason: SignableRefusal.NOT_YOUR_ACCOUNT }])
  })

  test("refused, is told to lebroker again once its stream opens again, as a restarted service forgot it", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "req-13", accountId: ctx.mainId, destination: STRANGER }) })
    await ctx.signer.pass()
    expect(ctx.api.declines).toHaveLength(1)
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    await ctx.signer.pass()
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["req-13", "req-13"])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.REFUSED)).toHaveLength(1)
    await ctx.signer.stop()
  })

  test("to one of the user's own sub-accounts, read again from the service, and approved in Main's address book, is signed", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "req-3", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-3"])
    expect(ctx.api.calls).toContain("GET /api/v1/accounts")
    expect(ctx.api.calls).toContain("GET /api/v1/address-book")
  })

  test("left for later by the user, or expired, waits", async () => {
    const ctx = await setUp()
    const deferred = { ...approvalRequest({ id: "req-4", accountId: ctx.mainId, agent: AGENT }), state: SignatureRequestState.DEFERRED }
    const askedAt = Date.now() - 2 * 60 * 60 * 1000
    const expired = {
      ...approvalRequest({ id: "req-5", accountId: ctx.mainId, agent: AGENT, askedAt }),
      expiresAt: new Date(askedAt + 1000).toISOString(),
    }
    ctx.api.addRequest({ userId: ctx.user.id, request: deferred })
    ctx.api.addRequest({ userId: ctx.user.id, request: expired })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
  })

  test("is sent again after the service or its venue failed, then given up on a refusal", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-6", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 502, error: "Hyperliquid didn't answer" })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.logs.read().find(line => line.event === LogEvent.FAILED)).toMatchObject({ step: FailedStep.SEND, status: 502, retry: true })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-6"])

    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-7", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 400, error: "This signature isn't Main's" })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-7/sign")).toHaveLength(1)
    expect(
      ctx.logs
        .read()
        .filter(line => line.event === LogEvent.FAILED)
        .at(-1),
    ).toMatchObject({ status: 400, retry: false })
    // Refused, it's the browser's: declined once, in lebroker's words, rather than left silent.
    expect(ctx.api.declines).toEqual([{ requestId: "req-7", reason: `${SignerRefusal.SEND_REFUSED} This signature isn't Main's` }])
  })

  test("refused when sent as gone, settled meanwhile, or refused by its venue (404, 409, 422), is left alone: nothing to decline", async () => {
    for (const status of [404, 409, 422]) {
      const ctx = await setUp({ userId: `user-${String(status)}` })
      const id = `req-14-${String(status)}`
      ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id, accountId: ctx.mainId, agent: AGENT }) })
      ctx.api.failNextSign({ status, error: "Hyperliquid refused the approval" })
      await ctx.signer.pass()
      await ctx.signer.pass()
      expect(ctx.api.calls.filter(call => call === `POST /api/v1/signature-requests/${id}/sign`)).toHaveLength(1)
      expect(ctx.api.declines).toEqual([])
    }
  })

  test("rate limited (429), is sent again only after a wait, then signed", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-18", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 429, error: "Too many requests" })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-18/sign")).toHaveLength(1)
    expect(ctx.logs.read().find(line => line.event === LogEvent.FAILED)).toMatchObject({ step: FailedStep.SEND, status: 429, retry: true })
    clock += RATE_LIMIT_BACKOFF_MS
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-18"])
    expect(ctx.api.declines).toEqual([])
  })

  test("rate limited (429) time and again, is declined once given up, and a decline rate limited too is sent again after the wait", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-21", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 429, error: "Too many requests", times: MAX_SEND_ATTEMPTS })
    ctx.api.failNextDeclines({ status: 429, error: "Too many requests" })
    for (let attempt = 0; attempt < MAX_SEND_ATTEMPTS; attempt += 1) {
      await ctx.signer.pass()
      clock += RATE_LIMIT_BACKOFF_MAX_MS
    }
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-21/sign")).toHaveLength(MAX_SEND_ATTEMPTS)
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-21/decline")).toHaveLength(1)
    expect(ctx.api.declines).toEqual([])
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([{ requestId: "req-21", reason: `${SignerRefusal.SEND_REFUSED} Too many requests` }])
  })

  test("refused for a lapsed session time and again (401) with the stream up, counts blind: the stream goes, and the signature is tried again", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-22", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 401, error: "Sign in first", times: 2 * MAX_SEND_ATTEMPTS })
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    for (let pass = 0; pass < MAX_SEND_ATTEMPTS + MAX_BLIND_PASSES; pass += 1) {
      await ctx.signer.pass()
    }
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.RELEASED })
    expect(ctx.api.declines).toEqual([])
    // Let go, the signer holds it no longer: the next pass signs it.
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-22"])
    await ctx.signer.stop()
  })

  test("refused for a lapsed session time and again (401), is neither given up nor declined: tried again on the next stream", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-19", accountId: ctx.mainId, agent: AGENT }) })
    // Each attempt signs in again once, and is refused twice.
    ctx.api.failNextSign({ status: 401, error: "Sign in first", times: 2 * MAX_SEND_ATTEMPTS })
    for (let attempt = 0; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      await ctx.signer.pass()
    }
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-19/sign")).toHaveLength(2 * MAX_SEND_ATTEMPTS)
    expect(ctx.api.submissions).toEqual([])
    expect(ctx.api.declines).toEqual([])
    ctx.signer.start()
    await ctx.api.submitted({ requestId: "req-19" })
    await ctx.signer.stop()
  })

  test("waiting to be sent again, is sent on the next poll, a few seconds on, though the stream is up", async () => {
    const ctx = await setUp()
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    await ctx.signer.pass()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-20", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failNextSign({ status: 502, error: "Hyperliquid didn't answer" })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toEqual([])
    // Not a minute on: the poll every few seconds sends it again.
    ctx.timers.tick()
    await ctx.api.submitted({ requestId: "req-20" })
    await ctx.signer.stop()
  })

  test("failing to be sent time and again (5xx), is declined once given up, in lebroker's words", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-15", accountId: ctx.mainId, agent: AGENT }) })
    for (let attempt = 0; attempt < 3; attempt += 1) {
      ctx.api.failNextSign({ status: 502, error: "Hyperliquid didn't answer" })
      await ctx.signer.pass()
    }
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/req-15/sign")).toHaveLength(3)
    expect(ctx.api.declines).toEqual([{ requestId: "req-15", reason: `${SignerRefusal.SEND_REFUSED} Hyperliquid didn't answer` }])
  })

  test("signed, is logged signed though the service answers in a shape this signer doesn't read; a decline too", async () => {
    const ctx = await setUp()
    ctx.api.answerOddly({ odd: true })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-16", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "req-17", accountId: ctx.mainId, destination: STRANGER }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-16"])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SIGNED)).toHaveLength(1)
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["req-17"])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.FAILED)).toEqual([])
  })
})

describe("Main's address book (lebroker's D70)", () => {
  test("a transfer to a listed sub-account no entry approves is refused, told to lebroker, and left for the browser", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-1", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "book-1", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])
    expect(ctx.logs.read().find(line => line.event === LogEvent.REFUSED)).toMatchObject({
      requestId: "book-1",
      reason: SignableRefusal.NOT_IN_ADDRESS_BOOK,
    })
  })

  test("a transfer to a sub-account an entry signed by Main's own key approves is signed", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-2", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-2"])
  })

  test("a transfer to a sub-account another user shares with Main's user is signed once an entry approves it, never on the grant alone", async () => {
    const ctx = await setUp({ shared: true })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transferRequest({ id: "shared-1", accountId: ctx.mainId, destination: SHARED_SUB }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "shared-1", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])
    await approve({ ctx, recipients: [SHARED_SUB] })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transferRequest({ id: "shared-2", accountId: ctx.mainId, destination: SHARED_SUB }),
    })
    // The refused request is read again on each pass: once the entry approves it, it's signed with the new one.
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["shared-1", "shared-2"])
    expect(ctx.logs.read().find(line => line.event === LogEvent.SIGNED && line.requestId === "shared-2")).toMatchObject({
      action: SignSummaryText.TRANSFER,
    })
    // Not shared with the user, the same address is a stranger's, whatever the address book says.
    const alone = await setUp({ userId: "user-2" })
    await approve({ ctx: alone, recipients: [SHARED_SUB] })
    alone.api.addRequest({
      userId: alone.user.id,
      request: transferRequest({ id: "shared-3", accountId: alone.mainId, destination: SHARED_SUB }),
    })
    await alone.signer.pass()
    expect(alone.api.declines).toEqual([{ requestId: "shared-3", reason: SignableRefusal.NOT_YOUR_ACCOUNT }])
  })

  test("an entry another key signed, one naming another Main, or the service's word alone, approves nothing", async () => {
    const ctx = await setUp()
    const other = privateKeyToAccount(generatePrivateKey())
    // Main's own entry, signed by another key.
    await approve({ ctx, recipients: [SUB], key: generatePrivateKey() })
    // Another Main's entry, signed by that Main.
    const others = addressBookMessage({
      statement: AddressBookStatement.APPROVE,
      deployment: ctx.deployment,
      main: other.address,
      recipients: [{ address: SUB, label: "Sub-account 1" }],
      at: Date.now(),
    })
    ctx.api.addEntry({ userId: ctx.user.id, message: others, signature: await other.signMessage({ message: others }) })
    // An entry of Main's that approves another address, which the service lists as approving the sub-account.
    await approve({ ctx, recipients: [STRANGER], listed: [SUB] })
    // A signature that isn't one.
    const unsigned = addressBookMessage({
      statement: AddressBookStatement.APPROVE,
      deployment: ctx.deployment,
      main: ctx.wallet.info.address,
      recipients: [{ address: SUB, label: "Sub" }],
      at: Date.now(),
    })
    ctx.api.addEntry({ userId: ctx.user.id, message: unsigned, signature: "not hex" })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-3", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "book-3", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])
  })

  test("an entry Main signed for another deployment approves nothing here: signed on dev, never read on live", async () => {
    const ctx = await setUp({ appOrigin: LEBROKER_LIVE })
    await approve({ ctx, recipients: [SUB], deployment: "app.dev.leneutre.trade" })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-13", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([{ requestId: "book-13", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])
    await approve({ ctx, recipients: [SUB], deployment: new URL(LEBROKER_LIVE).host })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-13"])
  })

  test("one entry approves several addresses: each sub-account it names is sent to", async () => {
    const ctx = await setUp()
    const second = privateKeyToAccount(generatePrivateKey()).address
    ctx.user.accounts.push({
      id: `${ctx.user.id}-sub-2`,
      name: "Sub-account 2",
      kind: AccountKind.SUB,
      slot: 2,
      address: second,
      state: AccountState.OPEN,
      active: false,
    })
    await approve({ ctx, recipients: [SUB, second] })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-4", accountId: ctx.mainId, destination: SUB }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-5", accountId: ctx.mainId, destination: second }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-4", "book-5"])
  })

  test("a later withdrawal holds over an older approval, though the service stops listing it, and after a restart", async () => {
    const ctx = await setUp()
    const at = Date.now()
    await approve({ ctx, recipients: [SUB], at })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-14", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-14"])

    const withdrawal = await approve({ ctx, recipients: [SUB], statement: AddressBookStatement.WITHDRAW, at: at + 1 })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-15", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([{ requestId: "book-15", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])

    // The service hides the withdrawal and lists the older approval alone: what the signer saw holds.
    ctx.api.removeEntry({ userId: ctx.user.id, message: withdrawal })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-16", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-14"])

    // A signer started again on the same record, against the same service: still withdrawn.
    const restarted = createWalletSigner({
      wallet: ctx.wallet,
      client: createApiClient({ baseUrl: ctx.api.url, wallet: ctx.wallet, chainId: null, log: ctx.logs.log }),
      chainId: null,
      appOrigin: ctx.api.url.origin,
      record: await openAddressBookRecord({ path: ctx.recordPath, deployment: ctx.deployment }),
      chains: fakeChains(),
      sent: await openSentTransactions({ path: recordFile() }),
      log: ctx.logs.log,
      timers: manualTimers(),
    })
    await restarted.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-14"])

    // Approved again, later still: sent to.
    await approve({ ctx, recipients: [SUB], at: at + 2 })
    await restarted.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-14", "book-15", "book-16"])
  })

  test("an entry dated past this machine's clock by more than the skew is ignored and never kept: a later withdrawal holds over a 2100 approval", async () => {
    const ctx = await setUp()
    const at = Date.now()
    await approve({ ctx, recipients: [SUB], at: Date.UTC(2100, 0, 1) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-30", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([{ requestId: "book-30", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])

    await approve({ ctx, recipients: [SUB], at })
    await approve({ ctx, recipients: [SUB], statement: AddressBookStatement.WITHDRAW, at: at + 1 })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-31", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toEqual([])
    expect(ctx.api.declines.map(declined => declined.requestId)).toEqual(["book-30", "book-31"])
    const kept = await readFile(ctx.recordPath, "utf8")
    expect(kept).not.toContain("2100-01-01")
    expect(kept).toContain(new Date(at + 1).toISOString())
  })

  test("keeps in its record the entries it checked, as signed, and no key", async () => {
    const ctx = await setUp()
    const message = await approve({ ctx, recipients: [SUB] })
    await approve({ ctx, recipients: [STRANGER], key: generatePrivateKey() })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-17", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    const kept: unknown = JSON.parse(await readFile(ctx.recordPath, "utf8"))
    // A key's signature is the same each time over the same message (RFC 6979): the one listed.
    expect(kept).toEqual({ entries: [{ message, signature: await privateKeyToAccount(ctx.key).signMessage({ message }) }] })
    expect(JSON.stringify(kept).toLowerCase()).not.toContain(ctx.key.slice(2).toLowerCase())
  })

  test("matches an address whatever its case, in the request or in the user's accounts; an entry's own address is written checksummed", async () => {
    const ctx = await setUp()
    const lower: Address = `0x${SUB.slice(2).toLowerCase()}`
    // Asked in lower case, written checksummed in the entry.
    await approve({ ctx, recipients: [lower] })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-6", accountId: ctx.mainId, destination: lower }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-7", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-6", "book-7"])

    // An entry whose address isn't written checksummed, as lebroker never writes one, reads as no entry at all.
    const loose = await setUp({ userId: "user-2" })
    const message = addressBookMessage({
      statement: AddressBookStatement.APPROVE,
      deployment: loose.deployment,
      main: loose.wallet.info.address,
      recipients: [{ address: SUB, label: "Sub-account 1" }],
      at: Date.now(),
    }).replace(getAddress(SUB), lower)
    loose.api.addEntry({ userId: loose.user.id, message, signature: await privateKeyToAccount(loose.key).signMessage({ message }) })
    loose.api.addRequest({ userId: loose.user.id, request: transferRequest({ id: "book-8", accountId: loose.mainId, destination: SUB }) })
    await loose.signer.pass()
    expect(loose.api.declines).toEqual([{ requestId: "book-8", reason: SignableRefusal.NOT_IN_ADDRESS_BOOK }])
  })

  test("is never signed by the signer: a request for an entry, or a text that carries one, is refused and told to lebroker", async () => {
    const ctx = await setUp()
    const entry = addressBookMessage({
      statement: AddressBookStatement.APPROVE,
      deployment: ctx.deployment,
      main: ctx.wallet.info.address,
      recipients: [{ address: STRANGER, label: "Mine" }],
      at: Date.now(),
    })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: requestOf({ id: "book-9", accountId: ctx.mainId, venue: VenueId.LIGHTER, message: entry }),
    })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: requestOf({ id: "book-10", accountId: ctx.mainId, kind: SignatureRequestKind.LAMARGE_MOVE, message: `Sign in\n\n${entry}` }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([
      { requestId: "book-9", reason: SignerRefusal.ADDRESS_BOOK_ENTRY },
      { requestId: "book-10", reason: SignerRefusal.ADDRESS_BOOK_ENTRY },
    ])
  })

  test("a read that fails decides nothing: a transfer is neither signed nor declined, the rest is signed, and it's logged once", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    ctx.api.failAddressBook({ failing: true })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-11", accountId: ctx.mainId, destination: SUB }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "book-12", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-12"])
    expect(ctx.api.declines).toEqual([])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.REFUSED)).toEqual([])
    const failed = ctx.logs.read().filter(line => line.event === LogEvent.READ_FAILED)
    expect(failed).toHaveLength(1)
    expect(failed[0]).toMatchObject({ subject: ReadSubject.ADDRESS_BOOK })

    // Read again: the transfer the entry approves is signed.
    ctx.api.failAddressBook({ failing: false })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-12", "book-11"])
  })

  test("a record that can't be written is logged, and the entries checked hold for the run", async () => {
    const ctx = await setUp({ recordPath: join(tmpdir(), `main-signer-no-such-folder-${randomUUID()}`, "address-book.json") })
    await approve({ ctx, recipients: [SUB] })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "book-18", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["book-18"])
    expect(ctx.logs.read().find(line => line.event === LogEvent.FAILED)).toMatchObject({ step: FailedStep.RECORD })
  })
})

describe("Main's approval of lebroker's agents on Aster (lebroker #535)", () => {
  test("the conversion agent's, Spot only under its own name, is signed and logged in its own words, as the trading agent's is in its own", async () => {
    const ctx = await setUp()
    const main = ctx.wallet.info.address
    const convert = asterApprovalRequest({ id: "aster-1", accountId: ctx.mainId, user: main, agent: AGENT, kind: AsterAgentKind.CONVERT })
    const trading = asterApprovalRequest({ id: "aster-2", accountId: ctx.mainId, user: main, agent: AGENT, kind: AsterAgentKind.TRADING })
    ctx.api.addRequest({ userId: ctx.user.id, request: convert })
    ctx.api.addRequest({ userId: ctx.user.id, request: trading })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([])
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["aster-1", "aster-2"])
    const payload = convert.payload
    if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
      throw new Error("typed data expected")
    }
    expect(new URLSearchParams(String(payload.typedData.message.msg)).get("agentName")).toBe("leneutre-convert")
    const signer = await recoverTypedDataAddress({
      ...typedDataFromWire({ payload: payload.typedData }),
      signature: ctx.api.submissions[0]?.signature ?? "0x",
    })
    expect(signer).toBe(main)
    const signed = ctx.logs.read().filter(line => line.event === LogEvent.SIGNED)
    expect(signed.map(line => [line.requestId, line.venue, line.action, line.chainId])).toEqual([
      ["aster-1", VenueId.ASTER, SignSummaryText.APPROVE_ASTER_CONVERT_AGENT, 56],
      ["aster-2", VenueId.ASTER, SignSummaryText.APPROVE_ASTER_AGENT, 56],
    ])
  })

  test("the conversion agent's is refused with any permission but Spot alone, or under another name, and told to lebroker", async () => {
    const ctx = await setUp()
    const cases = [
      { query: { canPerpTrade: "true" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      { query: { canSpotTrade: "false" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      // The trading agent's permissions under the conversion agent's name.
      { query: { canSpotTrade: "false", canPerpTrade: "true" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      { query: { canWithdraw: "true" }, refusal: SignableRefusal.WITHDRAW_PERMISSION },
      // Spot alone, but under the trading agent's name, which Aster would replace with it.
      { query: { agentName: "leneutre" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      { query: { agentName: "leneutre-convert-2" }, refusal: SignableRefusal.NOT_LEBROKER_AGENT },
      { query: { agentName: "LaMarge" }, refusal: SignableRefusal.NOT_LEBROKER_AGENT },
    ]
    for (const [index, { query }] of cases.entries()) {
      const request = asterApprovalRequest({
        id: `convert-${String(index)}`,
        accountId: ctx.mainId,
        user: ctx.wallet.info.address,
        agent: AGENT,
        kind: AsterAgentKind.CONVERT,
        query,
      })
      ctx.api.addRequest({ userId: ctx.user.id, request })
    }
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual(cases.map(({ refusal }, index) => ({ requestId: `convert-${String(index)}`, reason: refusal })))
  })

  test("the trading agent's is refused with Spot, or under another name, and told to lebroker", async () => {
    const ctx = await setUp()
    const cases = [
      { query: { canSpotTrade: "true" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      // The conversion agent's permissions under the trading agent's name.
      { query: { canSpotTrade: "true", canPerpTrade: "false" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      // Perps alone, but under the conversion agent's name.
      { query: { agentName: "leneutre-convert" }, refusal: SignableRefusal.OTHER_PERMISSIONS },
      { query: { agentName: "leneutre-withdraw" }, refusal: SignableRefusal.NOT_LEBROKER_AGENT },
      { query: { agentName: "leneutre-referrals" }, refusal: SignableRefusal.NOT_LEBROKER_AGENT },
      { query: { agentName: "LaMarge" }, refusal: SignableRefusal.NOT_LEBROKER_AGENT },
    ]
    for (const [index, { query }] of cases.entries()) {
      const request = asterApprovalRequest({
        id: `trading-${String(index)}`,
        accountId: ctx.mainId,
        user: ctx.wallet.info.address,
        agent: AGENT,
        kind: AsterAgentKind.TRADING,
        query,
      })
      ctx.api.addRequest({ userId: ctx.user.id, request })
    }
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual(cases.map(({ refusal }, index) => ({ requestId: `trading-${String(index)}`, reason: refusal })))
  })
})

describe("Main's withdrawal straight into its own Lighter, which opens it (D56)", () => {
  /** Lighter's intent address for Main, as Lighter answers it. */
  const INTENT = privateKeyToAccount(generatePrivateKey()).address

  afterEach(() => {
    spyOn(globalThis, "fetch").mockRestore()
  })

  /** Main's withdrawal to the intent address, as `requestOf` makes it for any kind and venue. */
  function withdrawalTo({ id, accountId, kind, venue }: { id: string; accountId: string; kind: SignatureRequestKind; venue: string }) {
    const typedData = hyperliquidWithdrawRequest({
      destination: INTENT,
      amount: 6,
      time: Date.now(),
      network: Network.MAINNET,
      signatureChainId: 42161,
    }).typedData
    return requestOf({ id, accountId, kind, venue, typedData, depositVenue: VenueId.LIGHTER })
  }

  test("reads nothing from Lighter for a request of another kind or venue, whatever it names", async () => {
    const ctx = await setUp()
    const fetched = spyOn(globalThis, "fetch")
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: withdrawalTo({ id: "req-l5", accountId: ctx.mainId, kind: SignatureRequestKind.TRANSFER, venue: VenueId.HYPERLIQUID }),
    })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: withdrawalTo({ id: "req-l6", accountId: ctx.mainId, kind: SignatureRequestKind.WITHDRAWAL, venue: VenueId.ASTER }),
    })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(fetched).not.toHaveBeenCalled()
    expect(ctx.api.submissions).toHaveLength(0)
  })

  test("reuses Lighter's answer a short while, then reads it again", async () => {
    const clock = { ms: Date.now() }
    const ctx = await setUp({ now: () => clock.ms })
    const fetched = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ intent_address: INTENT }))
      .mockResolvedValueOnce(Response.json({ intent_address: INTENT }))
    for (const id of ["req-c1", "req-c2"]) {
      ctx.api.addRequest({ userId: ctx.user.id, request: lighterWithdrawalRequest({ id, accountId: ctx.mainId, destination: INTENT }) })
      await ctx.signer.pass()
    }
    expect(fetched).toHaveBeenCalledTimes(1)
    clock.ms += DEPOSIT_ADDRESS_CACHE_MS
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: lighterWithdrawalRequest({ id: "req-c3", accountId: ctx.mainId, destination: INTENT }),
    })
    await ctx.signer.pass()
    expect(fetched).toHaveBeenCalledTimes(2)
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-c1", "req-c2", "req-c3"])
  })

  test("stops reading Lighter a while after a 429, and signs nothing meanwhile", async () => {
    const clock = { ms: Date.now() }
    const ctx = await setUp({ now: () => clock.ms })
    const fetched = spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(Response.json({ code: 429 }, { status: 429 }))
      .mockResolvedValueOnce(Response.json({ intent_address: INTENT }))
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: lighterWithdrawalRequest({ id: "req-p1", accountId: ctx.mainId, destination: INTENT }),
    })
    await ctx.signer.pass()
    clock.ms += DEPOSIT_ADDRESS_PAUSE_MS - 1
    await ctx.signer.pass()
    expect(fetched).toHaveBeenCalledTimes(1)
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "req-p1", reason: SignableRefusal.DEPOSIT_UNREAD }])
    clock.ms += 1
    await ctx.signer.pass()
    expect(fetched).toHaveBeenCalledTimes(2)
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-p1"])
  })

  test("is signed to the intent address the signer read itself from Lighter, for its own wallet, just before", async () => {
    const ctx = await setUp()
    const fetched = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ intent_address: INTENT.toLowerCase() }))
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: lighterWithdrawalRequest({ id: "req-l1", accountId: ctx.mainId, destination: INTENT }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-l1"])
    const url = new URL(String(fetched.mock.calls[0]?.[0]))
    expect(`${url.origin}${url.pathname}`).toBe("https://mainnet.zklighter.elliot.ai/api/v1/createIntentAddress")
    expect(url.searchParams.get("chain_id")).toBe("42161")
    expect(url.searchParams.get("from_addr")).toBe(ctx.wallet.info.address)
    expect(ctx.logs.read().find(line => line.event === LogEvent.SIGNED)).toMatchObject({
      requestId: "req-l1",
      kind: "withdrawal",
      action: SignSummaryText.WITHDRAW_INTO_LIGHTER,
      chainId: 42161,
    })
  })

  test("is refused, and told to lebroker, when it pays another address than the one Lighter gives", async () => {
    const ctx = await setUp()
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ intent_address: INTENT }))
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: lighterWithdrawalRequest({ id: "req-l2", accountId: ctx.mainId, destination: STRANGER }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "req-l2", reason: SignableRefusal.NOT_DEPOSIT_ADDRESS }])
  })

  test("is never signed when Lighter can't be read: it fails, answers something else, or can't be reached", async () => {
    const answers = [
      { answer: Response.json({ code: 500 }, { status: 500 }) },
      { answer: Response.json({ intent_address: "not an address" }) },
      { error: new TypeError("Failed to fetch") },
    ]
    for (const [index, read] of answers.entries()) {
      const ctx = await setUp()
      const fetched = spyOn(globalThis, "fetch")
      if (read.answer === undefined) {
        fetched.mockRejectedValue(read.error)
      } else {
        fetched.mockResolvedValue(read.answer)
      }
      const id = `req-l3-${index}`
      ctx.api.addRequest({ userId: ctx.user.id, request: lighterWithdrawalRequest({ id, accountId: ctx.mainId, destination: INTENT }) })
      await ctx.signer.pass()
      expect(ctx.api.submissions).toHaveLength(0)
      expect(ctx.api.declines).toEqual([{ requestId: id, reason: SignableRefusal.DEPOSIT_UNREAD }])
      // Logged, in the read's own words, never swallowed.
      const failed = ctx.logs.read().filter(line => line.event === LogEvent.READ_FAILED)
      expect(failed).toHaveLength(1)
      expect(failed[0]).toMatchObject({ subject: ReadSubject.DEPOSIT_ADDRESS, requestId: id })
      expect(typeof failed[0]?.error).toBe("string")
      // The next wallet's client takes the runtime's fetch, not this read's.
      fetched.mockRestore()
    }
  })

  test("without a venue named, stays a withdrawal to Main's own address only, and reads nothing from Lighter", async () => {
    const ctx = await setUp()
    const fetched = spyOn(globalThis, "fetch")
    const typedData = hyperliquidWithdrawRequest({
      destination: INTENT,
      amount: 6,
      time: Date.now(),
      network: Network.MAINNET,
      signatureChainId: 42161,
    }).typedData
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: requestOf({ id: "req-l4", accountId: ctx.mainId, kind: SignatureRequestKind.WITHDRAWAL, typedData }),
    })
    await ctx.signer.pass()
    expect(fetched).not.toHaveBeenCalled()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["req-l4"])
  })
})

describe("this deployment's agents' names, as its deployment.js gives them to the web", () => {
  test("a Hyperliquid approval is signed under the name the deployment gives, refused under another deployment's", async () => {
    const ctx = await setUp({ settings: { hyperliquidAgentName: "leneutre-dev", asterAgentName: "leneutre-dev" } })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "name-1", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: approvalRequest({ id: "name-2", accountId: ctx.mainId, agent: AGENT, name: "leneutre-dev" }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["name-2"])
    expect(ctx.api.declines).toEqual([{ requestId: "name-1", reason: SignableRefusal.NOT_LEBROKER_AGENT }])
    expect(ctx.api.calls).toContain("GET /deployment.js")
  })

  test("unread, decides nothing: nothing is signed nor declined, and it's logged", async () => {
    const ctx = await setUp({ settings: null })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "name-3", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([])
    expect(ctx.logs.read().find(line => line.event === LogEvent.READ_FAILED)).toMatchObject({ subject: ReadSubject.DEPLOYMENT })
  })
})

describe("LaMarge's attestation, verified here as the web verifies it", () => {
  test("one that doesn't verify is refused, and told to lebroker", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    const transfer = transferRequest({ id: "att-1", accountId: ctx.mainId, destination: SUB })
    const request = { ...transfer, payload: { ...transfer.payload, attestation: { signature: `0x${"00".repeat(65)}` } } }
    ctx.api.addRequest({ userId: ctx.user.id, request })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "att-1", reason: SignRequestError.NOT_ATTESTED }])
  })
})

describe("Main's Lighter transfer to its own sub-account, its accounts read from Lighter itself", () => {
  afterEach(() => {
    spyOn(globalThis, "fetch").mockRestore()
  })

  /**
   * Lighter answering, in turn, the owner of the account a transfer leaves and of the one it reaches, as its public read
   * by index does; none, an account it doesn't list.
   */
  function lighterOwning({ owners }: { owners: readonly (string | null)[] }) {
    const fetched = spyOn(globalThis, "fetch")
    for (const [position, owner] of owners.entries()) {
      const index = position === 0 ? 42 : 731
      fetched.mockResolvedValueOnce(Response.json({ accounts: owner === null ? [] : [{ index, l1_address: owner.toLowerCase() }] }))
    }
    return fetched
  }

  /** Main's transfer key's owner message, from Main's Lighter account 42 to the account at 731. */
  function lighterTransfer({ id, accountId }: { id: string; accountId: string }) {
    const message = transferMessage({
      from: 42,
      apiKey: 201,
      to: 731,
      asset: USDC_ASSET,
      fromRoute: COLLATERAL_ROUTE,
      toRoute: COLLATERAL_ROUTE,
      amount: 95_310_000n,
      fee: 0n,
      memo: fromHex("ab".repeat(32)),
      expiredAt: 0,
      nonce: 3,
    })
    return requestOf({ id, accountId, kind: SignatureRequestKind.TRANSFER, venue: VenueId.LIGHTER, message })
  }

  test("is signed when Lighter says Main owns the account it leaves and an approved sub-account the one it reaches", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    const fetched = lighterOwning({ owners: [ctx.wallet.info.address, SUB] })
    ctx.api.addRequest({ userId: ctx.user.id, request: lighterTransfer({ id: "lt-1", accountId: ctx.mainId }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["lt-1"])
    // One read of each account, from Lighter itself, kept for the next pass.
    expect(fetched).toHaveBeenCalledTimes(2)
    expect(new URL(String(fetched.mock.calls[0]?.[0])).host).toBe("mainnet.zklighter.elliot.ai")
  })

  test("is refused, and told to lebroker, when Lighter says another owns the account it reaches", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    lighterOwning({ owners: [ctx.wallet.info.address, STRANGER] })
    ctx.api.addRequest({ userId: ctx.user.id, request: lighterTransfer({ id: "lt-2", accountId: ctx.mainId }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "lt-2", reason: SignableRefusal.NOT_YOUR_ACCOUNT }])
  })

  test("is refused, and told to lebroker, when Lighter can't say who owns an account it names", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    lighterOwning({ owners: [ctx.wallet.info.address, null] })
    ctx.api.addRequest({ userId: ctx.user.id, request: lighterTransfer({ id: "lt-3", accountId: ctx.mainId }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "lt-3", reason: SignableRefusal.LIGHTER_ACCOUNTS_UNREAD }])
    const failed = ctx.logs.read().filter(line => line.event === LogEvent.READ_FAILED)
    expect(failed).toHaveLength(1)
    expect(failed[0]).toMatchObject({ subject: ReadSubject.LIGHTER_ACCOUNTS, requestId: "lt-3" })
    expect(typeof failed[0]?.error).toBe("string")
  })
})

const DEPOSIT = getAddress("0x52c336060d171d2f27baa3d1d3b156fb4a79289c")

/**
 * The service's answer for Main's deposit address on `venue`: `signer`'s signature of it for Main, Main's own unless
 * said, under `signedAs`'s own type, `venue`'s unless said, naming `account`, Main's account unless said.
 */
async function venueDeposit({
  ctx,
  venue,
  signer,
  signedAs = venue,
  account,
}: {
  ctx: Awaited<ReturnType<typeof setUp>>
  venue: DepositProofVenue
  signer?: ReturnType<typeof privateKeyToAccount>
  signedAs?: DepositProofVenue
  account?: string
}) {
  const message = {
    owner: ctx.user.id,
    account: account ?? ctx.mainId,
    main: ctx.wallet.info.address,
    depositAddress: DEPOSIT,
    chainId: BigInt(ChainId.ARBITRUM),
    nonce: 1n,
    deadline: 2n,
  }
  const key = signer ?? privateKeyToAccount(ctx.key)
  const signature = await (signedAs === DepositProofVenue.BINANCE
    ? key.signTypedData({
        domain: SUB_ACCOUNT_PROOF_DOMAIN,
        types: MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
        primaryType: "MainBinanceDepositAddress",
        message,
      })
    : key.signTypedData({
        domain: SUB_ACCOUNT_PROOF_DOMAIN,
        types: MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
        primaryType: "MainBybitDepositAddress",
        message,
      }))
  ctx.api.setVenueDeposit({
    userId: ctx.user.id,
    venue,
    body: {
      deposit: {
        state: VenueDepositState.SIGNED,
        chainId: ChainId.ARBITRUM,
        read: DEPOSIT,
        signed: { ...message, chainId: ChainId.ARBITRUM, nonce: "1", deadline: "2", signature, signedAt: new Date(0).toISOString() },
      },
    },
  })
}

/** Main's CCTP send of 5 USDC from Hyperliquid's spot to the deposit address on Arbitrum, into `depositVenue`. */
function cctpSend({ id, accountId, depositVenue }: { id: string; accountId: string; depositVenue: VenueId }) {
  const typedData = hyperliquidCctpSendRequest({
    destination: DEPOSIT,
    amount: 5,
    domain: HYPERLIQUID_CCTP_DOMAINS.get(ChainId.ARBITRUM) ?? 0,
    nonce: Date.now(),
    network: Network.MAINNET,
    signatureChainId: 42161,
  }).typedData
  return requestOf({ id, accountId, kind: SignatureRequestKind.WITHDRAWAL, typedData, depositVenue })
}

/** Main's Hyperliquid `withdraw3` of 5 USDC to the deposit address, into `depositVenue`. */
function withdrawInto({ id, accountId, depositVenue }: { id: string; accountId: string; depositVenue: VenueId }) {
  const typedData = hyperliquidWithdrawRequest({
    destination: DEPOSIT,
    amount: 5,
    time: Date.now(),
    network: Network.MAINNET,
    signatureChainId: 42161,
  }).typedData
  return requestOf({ id, accountId, kind: SignatureRequestKind.WITHDRAWAL, typedData, depositVenue })
}

describe("Main's CCTP send from Hyperliquid straight into its own Bybit", () => {
  test("is signed to the deposit address Main signed, read under its own session and recovered here", async () => {
    const ctx = await setUp()
    await venueDeposit({ ctx, venue: DepositProofVenue.BYBIT })
    ctx.api.addRequest({ userId: ctx.user.id, request: cctpSend({ id: "cctp-1", accountId: ctx.mainId, depositVenue: VenueId.BYBIT }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["cctp-1"])
    expect(ctx.api.calls).toContain("GET /api/v1/bybit-key/deposit-address")
    expect(ctx.logs.read().find(line => line.event === LogEvent.SIGNED)).toMatchObject({ action: SignSummaryText.CCTP_INTO_BYBIT })
  })

  test("is refused, and told to lebroker, when another key signed the address, or the service names none", async () => {
    const ctx = await setUp()
    await venueDeposit({ ctx, venue: DepositProofVenue.BYBIT, signer: privateKeyToAccount(generatePrivateKey()) })
    ctx.api.addRequest({ userId: ctx.user.id, request: cctpSend({ id: "cctp-2", accountId: ctx.mainId, depositVenue: VenueId.BYBIT }) })
    await ctx.signer.pass()
    const other = await setUp({ userId: "user-2" })
    other.api.addRequest({
      userId: other.user.id,
      request: cctpSend({ id: "cctp-3", accountId: other.mainId, depositVenue: VenueId.BYBIT }),
    })
    await other.signer.pass()
    expect([...ctx.api.submissions, ...other.api.submissions]).toHaveLength(0)
    expect([...ctx.api.declines, ...other.api.declines]).toEqual([
      { requestId: "cctp-2", reason: SignableRefusal.DEPOSIT_UNREAD },
      { requestId: "cctp-3", reason: SignableRefusal.DEPOSIT_UNREAD },
    ])
  })
})

describe("Main's payments straight into its own Binance, which takes deposits on BSC alone: none paid on Arbitrum", () => {
  test("a Hyperliquid withdrawal into Binance is never signed: Binance takes deposits on BSC alone, Hyperliquid pays on Arbitrum", async () => {
    const ctx = await setUp()
    await venueDeposit({ ctx, venue: DepositProofVenue.BINANCE })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: withdrawInto({ id: "binance-1", accountId: ctx.mainId, depositVenue: VenueId.BINANCE }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "binance-1", reason: SignableRefusal.DEPOSIT_VENUE }])
  })

  test("is refused when the address Main signed is Bybit's, or another key signed it, and when none is signed", async () => {
    const ctx = await setUp()
    // Main's own signature, of the same address, as its Bybit one: it binds Bybit's address alone.
    await venueDeposit({ ctx, venue: DepositProofVenue.BINANCE, signedAs: DepositProofVenue.BYBIT })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: withdrawInto({ id: "binance-2", accountId: ctx.mainId, depositVenue: VenueId.BINANCE }),
    })
    await ctx.signer.pass()
    const stranger = await setUp({ userId: "user-2" })
    await venueDeposit({ ctx: stranger, venue: DepositProofVenue.BINANCE, signer: privateKeyToAccount(generatePrivateKey()) })
    stranger.api.addRequest({
      userId: stranger.user.id,
      request: withdrawInto({ id: "binance-3", accountId: stranger.mainId, depositVenue: VenueId.BINANCE }),
    })
    await stranger.signer.pass()
    const unsigned = await setUp({ userId: "user-3" })
    // Only Bybit's is signed: Binance's is read from its own route, which answers none.
    await venueDeposit({ ctx: unsigned, venue: DepositProofVenue.BYBIT })
    unsigned.api.addRequest({
      userId: unsigned.user.id,
      request: withdrawInto({ id: "binance-4", accountId: unsigned.mainId, depositVenue: VenueId.BINANCE }),
    })
    await unsigned.signer.pass()
    expect([...ctx.api.submissions, ...stranger.api.submissions, ...unsigned.api.submissions]).toHaveLength(0)
    expect([...ctx.api.declines, ...stranger.api.declines, ...unsigned.api.declines]).toEqual([
      { requestId: "binance-2", reason: SignableRefusal.DEPOSIT_VENUE },
      { requestId: "binance-3", reason: SignableRefusal.DEPOSIT_VENUE },
      { requestId: "binance-4", reason: SignableRefusal.DEPOSIT_VENUE },
    ])
  })

  test("is refused when Main's signature names another of the user's accounts than Main's", async () => {
    const ctx = await setUp()
    await venueDeposit({ ctx, venue: DepositProofVenue.BINANCE, account: "sub-1" })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: withdrawInto({ id: "binance-7", accountId: ctx.mainId, depositVenue: VenueId.BINANCE }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.calls).toContain("GET /api/v1/accounts")
    expect(ctx.api.declines).toEqual([{ requestId: "binance-7", reason: SignableRefusal.DEPOSIT_VENUE }])
  })

  test("a CCTP send into Binance is refused: Binance credits no CCTP mint", async () => {
    const ctx = await setUp()
    await venueDeposit({ ctx, venue: DepositProofVenue.BINANCE })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: cctpSend({ id: "binance-5", accountId: ctx.mainId, depositVenue: VenueId.BINANCE }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "binance-5", reason: SignableRefusal.DEPOSIT_VENUE }])
  })

  test("a Binance key's proof asked as a setup request is still refused: the browser signs it in Binance's setup", async () => {
    const ctx = await setUp()
    const typedData = {
      domain: SUB_ACCOUNT_PROOF_DOMAIN,
      types: {
        MainBinanceAccount: [
          { name: "owner", type: "string" },
          { name: "account", type: "string" },
          { name: "main", type: "address" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "MainBinanceAccount",
      message: { owner: ctx.user.id, account: ctx.mainId, main: ctx.wallet.info.address, nonce: 1n, deadline: 2n },
    }
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: requestOf({ id: "binance-6", accountId: ctx.mainId, venue: VenueId.BINANCE, typedData }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "binance-6", reason: SignableRefusal.UNKNOWN_VENUE }])
  })
})

describe("the session", () => {
  test("is opened again when the service ends it (401), and the pass goes on", async () => {
    const ctx = await setUp()
    await ctx.signer.pass()
    ctx.api.expireSessions()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-8", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    expect(ctx.api.signIns).toHaveLength(2)
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-8"])
    expect(
      ctx.logs
        .read()
        .filter(line => line.event === LogEvent.SESSION)
        .map(line => line.stage),
    ).toEqual([SessionStage.SIGNED_IN, SessionStage.RENEWED])
  })
})

describe("the event stream", () => {
  test("starts a pass when the service tells a request was asked", async () => {
    const ctx = await setUp()
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    // The pass the stream starts as it opens, for what was asked while it was down: done before the request is.
    await ctx.signer.pass()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-9", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.push({ userId: ctx.user.id })
    const submission = await ctx.api.submitted({ requestId: "req-9" })
    expect(submission.address).toBe(ctx.wallet.info.address)
    await ctx.signer.stop()
  })

  test("polling reads the requests while the stream is down", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-10", accountId: ctx.mainId, agent: AGENT }) })
    ctx.timers.tick()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["req-10"])
  })
})

describe("several wallets", () => {
  test("each signs its own requests, under its own session, and the logs name it", async () => {
    const keys = [generatePrivateKey(), generatePrivateKey()]
    const wallets = keys.map((key, index) => new WalletKey({ key, label: `wallet-${index + 1}` }))
    const users = wallets.map((wallet, index) => fakeUserOf({ id: `user-${index + 1}`, address: wallet.info.address, subAddress: SUB }))
    const api = createFakeApi({ users })
    opened.push(api)
    const logs = logCollector()
    // One record for every wallet, as the process keeps it.
    const record = await openAddressBookRecord({ path: recordFile(), deployment: api.url.host })
    const sent = await openSentTransactions({ path: recordFile() })
    const signers = wallets.map(wallet =>
      createWalletSigner({
        wallet,
        client: createApiClient({ baseUrl: api.url, wallet, chainId: null, log: logs.log }),
        chainId: null,
        appOrigin: api.url.origin,
        record,
        chains: fakeChains(),
        sent,
        log: logs.log,
        timers: manualTimers(),
      }),
    )
    users.forEach((user, index) => {
      api.addRequest({ userId: user.id, request: approvalRequest({ id: `req-w${index + 1}`, accountId: `${user.id}-main`, agent: AGENT }) })
    })
    await Promise.all(signers.map(signer => signer.pass()))
    expect(api.submissions.map(own => [own.requestId, own.address]).sort()).toEqual([
      ["req-w1", wallets[0]?.info.address ?? ""],
      ["req-w2", wallets[1]?.info.address ?? ""],
    ])
    expect(
      logs
        .read()
        .filter(line => line.event === LogEvent.SIGNED)
        .map(line => [line.wallet, line.requestId])
        .sort(),
    ).toEqual([
      ["wallet-1", "req-w1"],
      ["wallet-2", "req-w2"],
    ])
  })
})

describe("the logs", () => {
  test("hold no key and no signature", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "req-11", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "req-12", accountId: ctx.mainId, destination: STRANGER }) })
    await ctx.signer.pass()
    const text = ctx.logs.lines.join("\n").toLowerCase()
    expect(text).not.toContain(ctx.key.slice(2).toLowerCase())
    for (const submission of ctx.api.submissions) {
      expect(text).not.toContain(submission.signature.slice(2).toLowerCase())
    }
    expect(ctx.api.submissions).toHaveLength(1)
  })
})

/** Waits until `check` holds, a while at most: for what the service sees once a connection closes. */
async function eventually(check: () => boolean): Promise<void> {
  for (let tries = 0; tries < 200 && !check(); tries += 1) {
    await Bun.sleep(10)
  }
  expect(check()).toBe(true)
}

describe("what this signer doesn't read", () => {
  test("a request of a kind lebroker added since is never signed, declined with the fields that didn't read, and the rest is signed", async () => {
    const ctx = await setUp()
    ctx.api.addRawRequest({
      userId: ctx.user.id,
      item: { ...approvalRequest({ id: "odd-1", accountId: ctx.mainId, agent: AGENT }), kind: FAKE_FUTURE_KIND },
    })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "odd-2", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["odd-2"])
    expect(ctx.api.declines).toEqual([{ requestId: "odd-1", reason: `${SignerRefusal.UNREADABLE} kind:invalid_value` }])
    const unread = ctx.logs.read().filter(line => line.event === LogEvent.UNREADABLE)
    expect(unread).toHaveLength(1)
    expect(unread[0]).toMatchObject({
      requestId: "odd-1",
      kind: FAKE_FUTURE_KIND,
      subject: ReadSubject.REQUESTS,
      issues: "kind:invalid_value",
    })
  })

  test("a request too unreadable to name is logged once, by paths and codes only, and holds nothing else back", async () => {
    const ctx = await setUp()
    const value = "0x5ec2e7000000000000000000000000000000000000000000000000000000beef"
    ctx.api.addRawRequest({ userId: ctx.user.id, item: { id: 7, payload: value } })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "odd-3", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["odd-3"])
    expect(ctx.api.declines).toEqual([])
    const unread = ctx.logs.read().filter(line => line.event === LogEvent.UNREADABLE)
    expect(unread).toHaveLength(1)
    expect(unread[0]).toMatchObject({ subject: ReadSubject.REQUESTS })
    expect(String(unread[0]?.issues)).toContain("id:invalid_type")
    expect(ctx.logs.lines.join("\n")).not.toContain("5ec2e7")
  })

  test("a request that doesn't read, put off by the user or expired, is left alone", async () => {
    const ctx = await setUp()
    const asked = approvalRequest({ id: "odd-4", accountId: ctx.mainId, agent: AGENT })
    ctx.api.addRawRequest({ userId: ctx.user.id, item: { ...asked, kind: FAKE_FUTURE_KIND, state: SignatureRequestState.DEFERRED } })
    ctx.api.addRawRequest({
      userId: ctx.user.id,
      item: { ...asked, id: "odd-5", kind: FAKE_FUTURE_KIND, expiresAt: new Date(Date.now() - 1000).toISOString() },
    })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([])
  })

  test("an account of a shape this signer doesn't read is no destination, the rest read, and a grant's new feature hides nothing", async () => {
    const ctx = await setUp({ shared: true })
    const oddSub = privateKeyToAccount(generatePrivateKey()).address
    const sharedTwo = privateKeyToAccount(generatePrivateKey()).address
    await approve({ ctx, recipients: [SUB, SHARED_SUB, oddSub, sharedTwo] })
    ctx.api.addRawAccount({
      userId: ctx.user.id,
      item: { id: "odd-sub", name: "Sub-account 2", kind: AccountKind.SUB, slot: 2, address: oddSub, state: "closing", active: false },
    })
    const listed = ctx.user.shared?.[0]
    if (listed === undefined) {
      throw new Error("a shared sub-account expected")
    }
    ctx.api.addRawAccount({
      userId: ctx.user.id,
      shared: true,
      item: { ...listed, id: "shared-2", address: sharedTwo, policies: { ...listed.policies, futureFeature: "admin" } },
    })
    for (const [id, destination] of [
      ["acc-1", SUB],
      ["acc-2", oddSub],
      ["acc-3", sharedTwo],
    ] as const) {
      ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id, accountId: ctx.mainId, destination }) })
    }
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["acc-1", "acc-3"])
    expect(ctx.api.declines).toEqual([{ requestId: "acc-2", reason: SignableRefusal.NOT_YOUR_ACCOUNT }])
    const unread = ctx.logs.read().filter(line => line.event === LogEvent.UNREADABLE)
    expect(unread).toHaveLength(1)
    expect(unread[0]).toMatchObject({
      subject: ReadSubject.ACCOUNTS,
      list: "accounts",
      accountId: "odd-sub",
      issues: "state:invalid_value",
    })
  })

  test("with Main's own account unread, nothing is signed nor declined, and it's logged", async () => {
    const ctx = await setUp()
    const main = ctx.user.accounts.shift()
    ctx.api.addRawAccount({ userId: ctx.user.id, item: { ...main, state: "migrating" } })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "odd-6", accountId: ctx.mainId, agent: AGENT }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toEqual([])
    expect(ctx.api.declines).toEqual([])
    expect(ctx.logs.read().find(line => line.event === LogEvent.READ_FAILED)).toMatchObject({
      subject: ReadSubject.ACCOUNTS,
      error: ReadFailure.NO_MAIN,
    })
  })

  test("an address-book entry's fields besides its message and signature are never read: new ones hide nothing", async () => {
    const ctx = await setUp()
    const message = addressBookMessage({
      statement: AddressBookStatement.APPROVE,
      deployment: ctx.deployment,
      main: ctx.wallet.info.address,
      recipients: [{ address: SUB, label: "Sub-account 1" }],
      at: Date.now(),
    })
    const signature = await privateKeyToAccount(ctx.key).signMessage({ message })
    ctx.api.addRawEntry({
      userId: ctx.user.id,
      item: { id: "entry-x", statement: "future-statement", deployment: 42, message, signature, recipients: "changed", added: true },
    })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "odd-7", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["odd-7"])
  })

  test("an address-book entry without its signature makes the whole book unread: nothing it approves is signed nor declined", async () => {
    const ctx = await setUp()
    await approve({ ctx, recipients: [SUB] })
    ctx.api.addRawEntry({ userId: ctx.user.id, item: { id: "entry-y", message: "lebroker address book" } })
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "odd-8", accountId: ctx.mainId, destination: SUB }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toEqual([])
    expect(ctx.api.declines).toEqual([])
    // Where it didn't read, by path and code alone.
    expect(ctx.logs.read().find(line => line.event === LogEvent.READ_FAILED)).toMatchObject({
      subject: ReadSubject.ADDRESS_BOOK,
      error: `${ApiErrorText.UNEXPECTED}: entries.1.signature:invalid_type`,
    })
  })
})

describe("passes that can't read what deciding needs", () => {
  test("let the stream go after a few in a row, so lebroker no longer counts the signer connected; it opens again once a pass reads", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "blind-1", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failAccounts({ failing: true })
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    expect(ctx.api.connected({ userId: ctx.user.id })).toBe(true)
    for (let blind = 0; blind < MAX_BLIND_PASSES; blind += 1) {
      await ctx.signer.pass()
    }
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.RELEASED })
    await eventually(() => !ctx.api.connected({ userId: ctx.user.id }))
    expect(ctx.logs.read().filter(line => line.event === LogEvent.STREAM && line.stage === StreamStage.DROPPED)).toEqual([])
    expect(ctx.api.declines).toEqual([])
    expect(ctx.api.submissions).toEqual([])

    // Still blind: the stream stays closed, whatever its backoff says.
    ctx.timers.wake()
    ctx.timers.tick()
    await ctx.signer.pass()
    ctx.timers.wake()
    expect(ctx.api.connected({ userId: ctx.user.id })).toBe(false)

    // A pass that reads: the request is signed, and the stream opens again after its backoff.
    ctx.api.failAccounts({ failing: false })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["blind-1"])
    await eventually(() => {
      ctx.timers.wake()
      return ctx.api.connected({ userId: ctx.user.id })
    })
    expect(ctx.logs.read().filter(line => line.event === LogEvent.STREAM && line.stage === StreamStage.CONNECTED)).toHaveLength(2)
    await ctx.signer.stop()
  })

  test("a single failed read keeps the stream", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "blind-2", accountId: ctx.mainId, agent: AGENT }) })
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    await ctx.signer.pass()
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "blind-3", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failAccounts({ failing: true })
    await ctx.signer.pass()
    ctx.api.failAccounts({ failing: false })
    for (let read = 0; read < MAX_BLIND_PASSES; read += 1) {
      await ctx.signer.pass()
    }
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["blind-2", "blind-3"])
    expect(ctx.logs.read().filter(line => line.stage === StreamStage.RELEASED)).toEqual([])
    expect(ctx.api.connected({ userId: ctx.user.id })).toBe(true)
    await ctx.signer.stop()
  })
})

describe("declines lebroker doesn't take", () => {
  test("are told again on the next pass, and, refused as not the Main signer's (403) pass after pass, let the stream go", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "dec-1", accountId: ctx.mainId, destination: STRANGER }) })
    ctx.api.failNextDeclines({ status: 403, error: "Only your Main signer reports a request it won't sign", times: 100 })
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    for (let blind = 0; blind < MAX_BLIND_PASSES + 1; blind += 1) {
      await ctx.signer.pass()
    }
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.RELEASED })
    await eventually(() => !ctx.api.connected({ userId: ctx.user.id }))
    expect(ctx.api.calls.filter(call => call === "POST /api/v1/signature-requests/dec-1/decline").length).toBeGreaterThan(MAX_BLIND_PASSES)
    await ctx.signer.stop()
  })

  test("failing once (5xx), are told again on the next pass, and the stream holds", async () => {
    const ctx = await setUp()
    ctx.api.addRequest({ userId: ctx.user.id, request: transferRequest({ id: "dec-2", accountId: ctx.mainId, destination: STRANGER }) })
    ctx.api.failNextDeclines({ status: 503, error: "The service is busy" })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([])
    await ctx.signer.pass()
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["dec-2"])
    await ctx.signer.pass()
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["dec-2"])
  })
})

describe("lebroker's rate limit", () => {
  test("a read refused 429 makes the next passes wait, longer at each in a row, then they read again", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({ userId: ctx.user.id, request: approvalRequest({ id: "rate-1", accountId: ctx.mainId, agent: AGENT }) })
    ctx.api.failAccounts({ failing: true, status: 429 })
    const reads = () => ctx.api.calls.filter(call => call === "GET /api/v1/accounts").length
    await ctx.signer.pass()
    expect(reads()).toBe(1)
    // Polling every few seconds calls nothing meanwhile.
    ctx.timers.tick()
    await ctx.signer.pass()
    expect(reads()).toBe(1)
    clock += RATE_LIMIT_BACKOFF_MS
    await ctx.signer.pass()
    expect(reads()).toBe(2)
    // Twice in a row: twice the wait.
    clock += RATE_LIMIT_BACKOFF_MS
    await ctx.signer.pass()
    expect(reads()).toBe(2)
    clock += RATE_LIMIT_BACKOFF_MS
    ctx.api.failAccounts({ failing: false })
    await ctx.signer.pass()
    expect(reads()).toBe(3)
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["rate-1"])
  })
})

describe("a request too unreadable to name", () => {
  test("put off, so far as its state reads, leaves the pass seeing: the stream holds", async () => {
    const ctx = await setUp()
    ctx.api.addRawRequest({ userId: ctx.user.id, item: { state: SignatureRequestState.DEFERRED, payload: "unread" } })
    ctx.signer.start()
    await ctx.logs.waitFor({ event: LogEvent.STREAM, stage: StreamStage.CONNECTED })
    for (let pass = 0; pass < MAX_BLIND_PASSES + 1; pass += 1) {
      await ctx.signer.pass()
    }
    expect(ctx.logs.read().filter(line => line.stage === StreamStage.RELEASED)).toEqual([])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.UNREADABLE)).toEqual([])
    await ctx.signer.stop()
  })
})

/**
 * A move's deposit approval on Polygon that the allowlist accepts: Polygon's native USDC, to LaMarge's pinned escrow,
 * of 10 USDC unless said.
 */
function approvalCall({ amount = 10_000_000n }: { amount?: bigint } = {}): TransactionCall {
  const chain = CHAINS["polymarket"]
  if (chain === undefined) {
    throw new Error("missing chain")
  }
  const data = encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [getAddress(chain.escrow), amount] })
  return { chainId: chain.id, to: getAddress(POLYGON_USDC), data }
}

/** A LaMarge move's request that Main's wallet send `transaction`. */
function transactionRequest({ id, accountId, transaction }: TransactionRequestProps): SignatureRequestView {
  const asked = requestOf({ id, accountId, kind: SignatureRequestKind.LAMARGE_MOVE, message: "unused" })
  return { ...asked, payload: { kind: SignaturePayloadKind.TRANSACTION, transaction } }
}

/** lebroker's answer to a hash its chain doesn't show it yet, for a request that still waits for it. */
const UNSEEN = { status: 409, error: "Your transaction isn't on chain yet", code: ApiRefusalCode.TRANSACTION_UNSEEN }

/**
 * A transaction request whose sending the signer gives up on, its RPC down once it signed it: its first send fails,
 * then its RPC fails everything, `MAX_SEND_ATTEMPTS` passes in all, and stays down. The request, and its hash.
 */
async function givenUpDuringOutage({ ctx, id }: { ctx: Awaited<ReturnType<typeof setUp>>; id: string }) {
  const asked = transactionRequest({ id, accountId: ctx.mainId, transaction: approvalCall() })
  ctx.api.addRequest({ userId: ctx.user.id, request: asked })
  ctx.chains.failNextBroadcasts({ times: 1 })
  await ctx.signer.pass()
  ctx.chains.setDown({ failing: true })
  for (let attempt = 2; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
    await ctx.signer.pass()
  }
  return { asked, hash: ctx.chains.broadcasts[0] ?? "0x" }
}

/** The same wallet's signer started again, on the same service, record files and clock, through `chains`. */
async function restartOf({ ctx, chains, now }: { ctx: Awaited<ReturnType<typeof setUp>>; chains: FakeChains; now: () => number }) {
  return createWalletSigner({
    wallet: ctx.wallet,
    client: createApiClient({ baseUrl: ctx.api.url, wallet: ctx.wallet, chainId: null, log: ctx.logs.log }),
    chainId: null,
    appOrigin: ctx.api.url.origin,
    record: await openAddressBookRecord({ path: ctx.recordPath, deployment: ctx.deployment }),
    chains,
    sent: await openSentTransactions({ path: ctx.sentPath }),
    log: ctx.logs.log,
    timers: manualTimers(),
    now,
  })
}

describe("a transaction Main's wallet is asked to send", () => {
  test("is sent once, exactly as asked, when the allowlist accepts it, and its hash is lebroker's answer", async () => {
    const ctx = await setUp()
    const call = approvalCall()
    ctx.api.addRequest({ userId: ctx.user.id, request: transactionRequest({ id: "tx-1", accountId: ctx.mainId, transaction: call }) })
    await ctx.signer.pass()
    expect(ctx.chains.signed).toEqual([call])
    const hash = ctx.chains.broadcasts[0]
    expect(ctx.chains.broadcasts).toHaveLength(1)
    expect(ctx.api.submissions).toEqual([{ requestId: "tx-1", address: ctx.wallet.info.address, signature: hash ?? "0x" }])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SENT)).toMatchObject([{ requestId: "tx-1", hash, chainId: call.chainId }])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SIGNED)).toMatchObject([{ requestId: "tx-1", hash }])
    // Kept on disk until its receipt is seen.
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toMatchObject({ transactions: [{ requestId: "tx-1", hash }] })
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(1)
  })

  test("is never sent when the allowlist refuses it, and the refusal is told to lebroker", async () => {
    const ctx = await setUp()
    const call = { ...approvalCall(), to: STRANGER }
    ctx.api.addRequest({ userId: ctx.user.id, request: transactionRequest({ id: "tx-2", accountId: ctx.mainId, transaction: call }) })
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(0)
    expect(ctx.api.submissions).toHaveLength(0)
    expect(ctx.api.declines.map(own => own.requestId)).toEqual(["tx-2"])
  })

  test("is left to the browser, nothing sent, when its chain has no RPC here or Main's wallet lacks its gas", async () => {
    const ctx = await setUp()
    ctx.chains.refuse({ reason: ChainRefusalReason.NO_GAS })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-3", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    expect(ctx.chains.broadcasts).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "tx-3", reason: `${ChainRefusalReason.NO_GAS} 137` }])
  })

  test("its hash lebroker doesn't see on chain yet is reported again, the same, a few seconds apart, never sent twice", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.failNextSign({ status: 409, error: "Your transaction isn't on chain yet", code: ApiRefusalCode.TRANSACTION_UNSEEN, times: 2 })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-4", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    // Too soon: not reported again before its wait ends.
    await ctx.signer.pass()
    expect(ctx.api.calls.filter(call => call.endsWith("/sign"))).toHaveLength(1)
    clock += UNSEEN_RETRY_MS
    await ctx.signer.pass()
    clock += UNSEEN_RETRY_MS
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.signature)).toEqual(ctx.chains.broadcasts)
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.api.declines).toHaveLength(0)
  })

  test("sent before a restart, its hash is reported again from the record, never a second transaction", async () => {
    const ctx = await setUp()
    ctx.api.failNextSign({ status: 503, error: "Unavailable" })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-5", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    expect(ctx.api.submissions).toHaveLength(0)
    const chains = fakeChains()
    const restarted = createWalletSigner({
      wallet: ctx.wallet,
      client: createApiClient({ baseUrl: ctx.api.url, wallet: ctx.wallet, chainId: null, log: ctx.logs.log }),
      chainId: null,
      appOrigin: ctx.api.url.origin,
      record: await openAddressBookRecord({ path: ctx.recordPath, deployment: ctx.deployment }),
      chains,
      sent: await openSentTransactions({ path: ctx.sentPath }),
      log: ctx.logs.log,
      timers: manualTimers(),
    })
    await restarted.pass()
    expect(chains.signed).toHaveLength(0)
    expect(ctx.api.submissions.map(own => own.signature)).toEqual(ctx.chains.broadcasts)
    // Sent again as it was signed, which a chain that has it already takes as known.
    expect(chains.broadcasts).toEqual(ctx.chains.broadcasts)
  })

  test("one at a time on a chain: the next waits until the one before is mined, which is logged and dropped from the record", async () => {
    const ctx = await setUp()
    const call = approvalCall()
    ctx.api.addRequest({ userId: ctx.user.id, request: transactionRequest({ id: "tx-6", accountId: ctx.mainId, transaction: call }) })
    ctx.api.addRequest({ userId: ctx.user.id, request: transactionRequest({ id: "tx-7", accountId: ctx.mainId, transaction: call }) })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["tx-6"])
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(1)
    ctx.chains.setReceipt({ hash: ctx.chains.broadcasts[0] ?? "0x", receipt: { reverted: false } })
    await ctx.signer.pass()
    expect(ctx.api.submissions.map(own => own.requestId)).toEqual(["tx-6", "tx-7"])
    expect(ctx.logs.read().filter(line => line.event === LogEvent.MINED)).toMatchObject([{ requestId: "tx-6" }])
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toEqual({ transactions: [expect.objectContaining({ requestId: "tx-7" })] })
  })

  test("its hash refused, it's left to the browser with its hash, told it failed on chain when it reverted, never sent again", async () => {
    const ctx = await setUp()
    // tx-8's hash, refused, then again when it's reported once mined; tx-9's.
    ctx.api.failNextSign({ status: 400, error: "This signature isn't Main's", times: 3 })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-8", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    expect(ctx.api.declines).toEqual([{ requestId: "tx-8", reason: `${SignerRefusal.SENT_UNTAKEN} ${hash}: This signature isn't Main's` }])

    // Mined and reverted by its chain before lebroker read it: told so, rather than in lebroker's words.
    ctx.chains.setReceiptOnSign({ receipt: { reverted: true } })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-9", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    ctx.chains.setReceipt({ hash, receipt: { reverted: false } })
    await ctx.signer.pass()
    const reverted = ctx.chains.broadcasts[1] ?? "0x"
    expect(ctx.api.declines.at(-1)).toEqual({ requestId: "tx-9", reason: `${SignerRefusal.REVERTED} ${reverted}` })
    await ctx.signer.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.REVERTED)).toMatchObject([{ requestId: "tx-9", hash: reverted }])
    expect(ctx.chains.signed).toHaveLength(2)
  })

  test("its RPC down once signed: declined naming its hash, kept, sent again while lebroker waits for it, its hash reported once mined", async () => {
    const ctx = await setUp()
    const hash = (await givenUpDuringOutage({ ctx, id: "tx-10" })).hash
    // Signed once, and sent as signed each time: its chain may have taken it, though its RPC failed.
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.chains.broadcasts).toEqual(Array.from({ length: MAX_SEND_ATTEMPTS }, () => hash))
    expect(ctx.api.submissions).toHaveLength(0)
    // Its hash named, lebroker keeps its send this signer's: no window sends a second.
    expect(ctx.api.declines).toEqual([{ requestId: "tx-10", reason: `${SignerRefusal.SENT_UNCONFIRMED} ${hash}` }])
    expect(ctx.logs.read().filter(line => line.step === FailedStep.BROADCAST)).toMatchObject([
      { requestId: "tx-10", hash, attempt: 1, retry: true },
      { requestId: "tx-10", hash, attempt: 2, retry: true },
      { requestId: "tx-10", hash, attempt: 3, retry: false },
    ])
    expect(ctx.logs.read().filter(line => line.step === FailedStep.RECEIPT).length).toBeGreaterThan(0)
    // Never dropped from the record on its RPC's failures alone, nor sent or reported while it's down.
    await ctx.signer.pass()
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toMatchObject({ transactions: [{ requestId: "tx-10", hash }] })
    expect(ctx.chains.broadcasts).toHaveLength(MAX_SEND_ATTEMPTS)
    expect(ctx.api.calls.filter(call => call.endsWith("/sign"))).toHaveLength(0)

    // Its RPC answers again, and lebroker, asked first, still waits for it, unseen on chain: the same one is sent, once.
    ctx.chains.setDown({ failing: false })
    ctx.api.failNextSign(UNSEEN)
    await ctx.signer.pass()
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.chains.broadcasts).toEqual(Array.from({ length: MAX_SEND_ATTEMPTS + 1 }, () => hash))
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SENT)).toMatchObject([{ requestId: "tx-10", hash }])
    expect(ctx.api.declines).toHaveLength(1)

    // Mined: its hash goes to lebroker, though no longer listed to the signer, and leaves the record once taken.
    ctx.chains.setReceipt({ hash, receipt: { reverted: false } })
    await ctx.signer.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.MINED)).toMatchObject([{ requestId: "tx-10", hash }])
    expect(ctx.api.submissions.map(own => own.signature)).toEqual([hash])
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toEqual({ transactions: [] })
  })

  test("asked while its RPC is down, it's never signed, and declined as nothing sent", async () => {
    const ctx = await setUp()
    ctx.chains.setDown({ failing: true })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-21", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    for (let attempt = 1; attempt <= MAX_SEND_ATTEMPTS; attempt += 1) {
      await ctx.signer.pass()
    }
    expect(ctx.chains.signed).toHaveLength(0)
    expect(ctx.chains.broadcasts).toHaveLength(0)
    expect(ctx.api.declines).toEqual([{ requestId: "tx-21", reason: SignerRefusal.TRANSACTION_FAILED }])
  })

  test("declined while its RPC was down, then cancelled: never sent again, and dropped once its chain doesn't know it", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    const outage = await givenUpDuringOutage({ ctx, id: "tx-11" })
    const asked = outage.asked
    const hash = outage.hash
    expect(ctx.api.declines).toEqual([{ requestId: "tx-11", reason: `${SignerRefusal.SENT_UNCONFIRMED} ${hash}` }])
    // Main cancels it meanwhile; another transaction is asked on the same chain; the signer restarts, its RPC back.
    asked.state = SignatureRequestState.CANCELLED
    const next = approvalCall({ amount: 20_000_000n })
    ctx.api.addRequest({ userId: ctx.user.id, request: transactionRequest({ id: "tx-12", accountId: ctx.mainId, transaction: next }) })
    const chains = fakeChains()
    const restarted = await restartOf({ ctx, chains, now: () => clock })
    await restarted.pass()
    // lebroker answers it settled: never sent again, and its chain held until it's read as never to be mined.
    expect(chains.broadcasts).toHaveLength(0)
    expect(chains.signed).toHaveLength(0)
    clock += DROP_CONFIRM_MS
    await restarted.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toMatchObject([
      { requestId: "tx-11", hash, cause: DropCause.SETTLED },
    ])
    // Its chain freed: the next transaction there is signed and sent.
    expect(chains.signed).toEqual([next])
    expect(chains.broadcasts).toHaveLength(1)
    expect(chains.broadcasts).not.toContain(hash)
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toEqual({ transactions: [expect.objectContaining({ requestId: "tx-12" })] })
  })

  test("its nonce taken by another transaction: dropped once its chain doesn't know it, though lebroker still waits, freeing its chain", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    const hash = (await givenUpDuringOutage({ ctx, id: "tx-13" })).hash
    // Back up, the wallet's next nonce taken meanwhile in the browser.
    ctx.chains.setDown({ failing: false })
    ctx.chains.takeNonce({ hash })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-14", accountId: ctx.mainId, transaction: approvalCall({ amount: 20_000_000n }) }),
    })
    await ctx.signer.pass()
    // Read once as never to be mined: kept, its chain held, until read so again later; never sent again meanwhile.
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.chains.broadcasts).toHaveLength(MAX_SEND_ATTEMPTS)
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toEqual([])
    clock += DROP_CONFIRM_MS
    await ctx.signer.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toMatchObject([
      { requestId: "tx-13", hash, cause: DropCause.NONCE_USED },
    ])
    expect(ctx.chains.signed).toHaveLength(2)
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toEqual({ transactions: [expect.objectContaining({ requestId: "tx-14" })] })
  })

  test("its hash taken while it waited to be mined, then let go by its chain: sent again as signed, after a restart too; its nonce taken, dropped", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-17", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    expect(ctx.api.submissions.map(own => own.signature)).toEqual([hash])
    // Its chain lets it go, unmined: lebroker holds its hash, so the same transaction is sent again, never another.
    ctx.chains.evict({ hash })
    await ctx.signer.pass()
    expect(ctx.chains.broadcasts).toEqual([hash, hash])
    // After a restart, lebroker answers its hash again as the request's: sent again so.
    ctx.chains.evict({ hash })
    const restarted = await restartOf({ ctx, chains: ctx.chains, now: () => clock })
    await restarted.pass()
    expect(ctx.chains.broadcasts).toEqual([hash, hash, hash])
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.api.submissions).toHaveLength(1)
    // Its nonce taken by another transaction: dropped as never to be mined, read so no sooner than a minute after the
    // last read, then again five minutes after; the next one on its chain goes.
    ctx.chains.takeNonce({ hash })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-18", accountId: ctx.mainId, transaction: approvalCall({ amount: 20_000_000n }) }),
    })
    clock += LOOKUP_WAIT_FIRST_MS
    await restarted.pass()
    expect(ctx.chains.signed).toHaveLength(1)
    clock += DROP_CONFIRM_MS
    await restarted.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toMatchObject([
      { requestId: "tx-17", hash, cause: DropCause.NONCE_USED },
    ])
    expect(ctx.chains.signed).toHaveLength(2)
  })

  test("put off while sending, its hash refused not for good (403): never dropped as settled, nor signed a second time", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    const asked = transactionRequest({ id: "tx-19", accountId: ctx.mainId, transaction: approvalCall() })
    ctx.api.addRequest({ userId: ctx.user.id, request: asked })
    ctx.chains.failNextBroadcasts({ times: 1 })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    // Put off by the user: no longer this signer's to send, its hash refused meanwhile, though not as settled.
    asked.state = SignatureRequestState.DEFERRED
    ctx.api.failNextSign({ status: 403, error: "Your access is suspended", times: 2 })
    await ctx.signer.pass()
    clock += DROP_CONFIRM_MS
    await ctx.signer.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toEqual([])
    // Back: its own transaction, sent and reported, never a second one signed.
    asked.state = SignatureRequestState.WAITING
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.api.submissions.map(own => own.signature)).toEqual([hash])
  })

  test("mined after it was given up, its hash lebroker doesn't take yet is reported a few seconds apart, then less and less often", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    const hash = (await givenUpDuringOutage({ ctx, id: "tx-20" })).hash
    ctx.chains.setDown({ failing: false })
    ctx.chains.setReceipt({ hash, receipt: { reverted: false } })
    ctx.api.failNextSign({ ...UNSEEN, times: 1_000 })
    for (let pass = 1; pass <= 30; pass += 1) {
      await ctx.signer.pass()
      clock += UNSEEN_RETRY_MS
    }
    // `UNSEEN_TRIES` reports `UNSEEN_RETRY_MS` apart, then 6, 12 and 24 seconds after: 13 in 90 seconds.
    expect(ctx.api.calls.filter(call => call.endsWith("/sign"))).toHaveLength(UNSEEN_TRIES + 3)
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toMatchObject({ transactions: [{ requestId: "tx-20", hash }] })
  })

  test("its hash taken, then let go by its chain, which refuses it for good: the next one on its chain is declined, and it's dropped as stale after a day", async () => {
    let clock = Date.now()
    const start = clock
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-21", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    expect(ctx.api.submissions.map(own => own.signature)).toEqual([hash])
    // Let go by its chain, which refuses it since, its nonce free: Main's gas gone, or its fee cap under the base fee.
    ctx.chains.evict({ hash })
    ctx.chains.failNextBroadcasts({ times: 1_000_000 })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-22", accountId: ctx.mainId, transaction: approvalCall({ amount: 20_000_000n }) }),
    })
    // Unknown to its chain for a while only: the next one there waits for it.
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([])
    // Unknown for `DROP_CONFIRM_MS`: the next one is declined, the browser's, its words naming no hash lebroker reads.
    clock += DROP_CONFIRM_MS
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([{ requestId: "tx-22", reason: `${SignerRefusal.CHAIN_HELD} ${shortAddress({ address: hash })}` }])
    const words = ctx.api.declines.flatMap(own => own.reason.split(/[^0-9a-zA-Z]/))
    expect(words.filter(word => /^0x[0-9a-fA-F]{64}$/.test(word))).toEqual([])
    // A day of passes a minute apart: read on chain and sent again less and less often, then dropped as stale.
    const lookups = spyOn(ctx.chains, "lookup")
    const sends = ctx.chains.broadcasts.length
    while (clock - start < STALE_AFTER_MS) {
      clock += 60_000
      await ctx.signer.pass()
    }
    expect(lookups.mock.calls.length).toBeLessThanOrEqual(STALE_AFTER_MS / (30 * 60_000) + 6)
    expect(ctx.chains.broadcasts.length - sends).toBeLessThanOrEqual(STALE_AFTER_MS / (30 * 60_000) + 6)
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toMatchObject([
      { requestId: "tx-21", hash, cause: DropCause.STALE },
    ])
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toMatchObject({ transactions: [] })
    // Its chain free: the next one there is signed, and takes its nonce.
    ctx.chains.failNextBroadcasts({ times: 0 })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-23", accountId: ctx.mainId, transaction: approvalCall({ amount: 30_000_000n }) }),
    })
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(2)
  })

  test("its hash taken, unknown to its chain for a while, then sent again and taken: its chain is no longer held, the next one there waits", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-26", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    ctx.chains.evict({ hash })
    ctx.chains.failNextBroadcasts({ times: 1_000_000 })
    await ctx.signer.pass()
    clock += DROP_CONFIRM_MS
    await ctx.signer.pass()
    // Its chain takes it again: it no longer holds its chain for nothing the chain knows.
    ctx.chains.failNextBroadcasts({ times: 0 })
    clock += 2 * LOOKUP_WAIT_FIRST_MS
    await ctx.signer.pass()
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SENT)).toHaveLength(2)
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-27", accountId: ctx.mainId, transaction: approvalCall({ amount: 20_000_000n }) }),
    })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([])
    expect(ctx.chains.signed).toHaveLength(1)
  })

  test("its hash taken, its chain taking it again and letting it go time and again: never dropped as stale", async () => {
    let clock = Date.now()
    const start = clock
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-28", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    // Let go before each read, taken again at each send: unknown at every read, a day and more.
    while (clock - start <= STALE_AFTER_MS + DROP_CONFIRM_MS) {
      ctx.chains.evict({ hash })
      await ctx.signer.pass()
      clock += 60_000
    }
    expect(ctx.logs.read().filter(line => line.event === LogEvent.DROPPED)).toEqual([])
    // Sent again at least once an hour, the reads up to 30 minutes apart.
    expect(ctx.logs.read().filter(line => line.event === LogEvent.SENT).length).toBeGreaterThan(STALE_AFTER_MS / 3_600_000)
    expect(JSON.parse(await readFile(ctx.sentPath, "utf8"))).toMatchObject({ transactions: [{ requestId: "tx-28", hash }] })
  })

  test("its hash taken while it waits to be mined, the next one on its chain waiting: read on chain less and less often, never declined", async () => {
    let clock = Date.now()
    const ctx = await setUp({ now: () => clock })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-24", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-25", accountId: ctx.mainId, transaction: approvalCall({ amount: 20_000_000n }) }),
    })
    const lookups = spyOn(ctx.chains, "lookup")
    const receipts = spyOn(ctx.chains, "receipt")
    // An hour of passes 5 seconds apart, as while a request waits: its receipt read at each, its chain a minute after
    // the first read, then twice as long after each: 0, 1, 3, 7, 15 and 31 minutes.
    for (let pass = 1; pass <= 720; pass += 1) {
      await ctx.signer.pass()
      clock += 5_000
    }
    expect(lookups.mock.calls).toHaveLength(6)
    expect(receipts.mock.calls).toHaveLength(720)
    expect(ctx.api.declines).toEqual([])
    // Mined: the next one goes.
    ctx.chains.setReceipt({ hash, receipt: { reverted: false } })
    await ctx.signer.pass()
    expect(ctx.chains.signed).toHaveLength(2)
  })

  test("signing's failures and sending's are counted apart: two failed signatures and a failed send give nothing up", async () => {
    const ctx = await setUp()
    ctx.chains.failNextSigns({ times: MAX_SEND_ATTEMPTS - 1 })
    ctx.chains.failNextBroadcasts({ times: MAX_SEND_ATTEMPTS - 1 })
    ctx.api.addRequest({
      userId: ctx.user.id,
      request: transactionRequest({ id: "tx-15", accountId: ctx.mainId, transaction: approvalCall() }),
    })
    for (let pass = 1; pass <= 2 * MAX_SEND_ATTEMPTS - 1; pass += 1) {
      await ctx.signer.pass()
    }
    expect(ctx.api.declines).toEqual([])
    expect(ctx.chains.signed).toHaveLength(1)
    expect(ctx.api.submissions.map(own => own.signature)).toEqual([ctx.chains.broadcasts[0] ?? "0x"])
  })

  test("every decline of a request it signed a transaction for names its hash: one lebroker lists in a shape it doesn't read too", async () => {
    const ctx = await setUp()
    ctx.api.failNextSign({ status: 503, error: "Unavailable" })
    const asked = transactionRequest({ id: "tx-16", accountId: ctx.mainId, transaction: approvalCall() })
    ctx.api.addRequest({ userId: ctx.user.id, request: asked })
    await ctx.signer.pass()
    const hash = ctx.chains.broadcasts[0] ?? "0x"
    expect(ctx.api.submissions).toHaveLength(0)
    // Listed again in a shape this signer doesn't read: declined so, its hash named all the same.
    asked.state = SignatureRequestState.CANCELLED
    ctx.api.addRawRequest({ userId: ctx.user.id, item: { ...asked, state: SignatureRequestState.WAITING, kind: FAKE_FUTURE_KIND } })
    await ctx.signer.pass()
    expect(ctx.api.declines).toEqual([
      { requestId: "tx-16", reason: `${SignerRefusal.UNREADABLE} kind:invalid_value ${DeclineNote.SIGNED_TRANSACTION} ${hash}` },
    ])
  })
})

describe("a decline's words", () => {
  const hash = `0x${"ab".repeat(32)}` as const
  const loneHalf = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/

  test("are cut to what lebroker takes, a transaction's hash kept whole at their end", () => {
    const words = declineWords({ reason: "x".repeat(2 * MAX_DECLINE_REASON), hash })
    expect(words.length).toBeLessThanOrEqual(MAX_DECLINE_REASON)
    expect(words.startsWith("xxx")).toBe(true)
    expect(words.endsWith(` ${DeclineNote.SIGNED_TRANSACTION} ${hash}`)).toBe(true)
    expect(declineWords({ reason: "x".repeat(2 * MAX_DECLINE_REASON), hash: undefined })).toBe("x".repeat(MAX_DECLINE_REASON))
  })

  test("are never cut inside a character that takes two UTF-16 units", () => {
    const alone = declineWords({ reason: `${"x".repeat(MAX_DECLINE_REASON - 1)}😀y`, hash: undefined })
    expect(alone).toBe("x".repeat(MAX_DECLINE_REASON - 1))
    const note = ` ${DeclineNote.SIGNED_TRANSACTION} ${hash}`
    const named = declineWords({ reason: `${"x".repeat(MAX_DECLINE_REASON - note.length - 1)}😀${"y".repeat(50)}`, hash })
    expect(loneHalf.test(named)).toBe(false)
    expect(named).toBe(`${"x".repeat(MAX_DECLINE_REASON - note.length - 1)}${note}`)
  })
})
