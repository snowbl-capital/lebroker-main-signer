// What the signer's tests build on: users of the fake service, their requests as the service lists them, timers that
// never fire on their own, and a log read back. Tests only.
import {
  AccountKind,
  AccountState,
  GrantAccess,
  GrantFeature,
  SignatureRequestKind,
  SignatureRequestReason,
  SignatureRequestState,
  SignaturePayloadKind,
} from "../../lebroker/accounts/model"
import { DeploymentEnvironment, Network, VenueId } from "../../lebroker/core/model"
import { HYPERLIQUID_SEND_DEX, HYPERLIQUID_USDC, hyperliquidAgentName } from "../../lebroker/venues/model"
import type { SignatureRequestView } from "../../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import { keccak256, toHex, type Hex } from "viem"
import { createLogger } from "../../log/log"
import { ChainRefusal } from "../../walletChains/errors"
import type { ChainRefusalReason } from "../../walletChains/enums"
import type { ReceiptRead, TransactionCall } from "../../walletChains/types"
import { wire } from "../../signableRequest/testing/fixtures"
import {
  asterAgentApprovalRequest,
  hyperliquidApproveAgentRequest,
  hyperliquidSendAssetRequest,
  hyperliquidWithdrawRequest,
} from "../../signableRequest/testing/builders/builders"
import type { FakeUser } from "../fakeApi/types"
import type {
  ApprovalProps,
  AsterApprovalProps,
  FakeChains,
  FakeUserOfProps,
  LogCollector,
  LoggedLine,
  MatchesProps,
  ManualTimers,
  RequestProps,
  TransferProps,
  WaitForProps,
} from "./types"

const DAY_MS = 24 * 60 * 60 * 1000

/** A user with Main and one open sub-account, as the service lists them, and a sub-account shared with them when said. */
function fakeUserOf({ id, address, subAddress, sharedAddress, ownerAddress }: FakeUserOfProps): FakeUser {
  const shared =
    sharedAddress === undefined || ownerAddress === undefined
      ? []
      : [
          {
            id: `${id}-shared-1`,
            name: "Hedges",
            kind: AccountKind.SUB,
            slot: 1,
            address: sharedAddress,
            state: AccountState.OPEN,
            active: false,
            ownerAddress,
            ownerMainId: `${id}-owner-main`,
            policies: {
              [GrantFeature.STRATEGIES]: GrantAccess.READ,
              [GrantFeature.EXECUTOR_RULES]: GrantAccess.READ,
              [GrantFeature.MARGIN_KEEPER]: GrantAccess.READ,
              [GrantFeature.MARGIN_MOVES]: GrantAccess.READ,
              [GrantFeature.VENUES]: GrantAccess.READ,
              [GrantFeature.NOTIFICATIONS]: GrantAccess.READ,
              [GrantFeature.MOVE_FUNDS_TO_MAIN]: GrantAccess.READ,
              [GrantFeature.MEMBERS]: GrantAccess.READ,
            },
          },
        ]
  return {
    id,
    address,
    accounts: [
      { id: `${id}-main`, name: "Main", kind: AccountKind.MAIN, slot: null, address, state: AccountState.OPEN, active: true },
      {
        id: `${id}-sub-1`,
        name: "Sub-account 1",
        kind: AccountKind.SUB,
        slot: 1,
        address: subAddress,
        state: AccountState.OPEN,
        active: false,
      },
    ],
    shared,
  }
}

/** A request of Main's as the banner reads it. */
function requestOf({
  id,
  accountId,
  kind = SignatureRequestKind.VENUE_SETUP,
  venue = VenueId.HYPERLIQUID,
  typedData,
  message,
  depositVenue,
  state = SignatureRequestState.WAITING,
  createdAt = Date.now(),
  expiresAt = createdAt + DAY_MS,
}: RequestProps): SignatureRequestView {
  return {
    id,
    accountId,
    accountName: "Main",
    kind,
    reason: SignatureRequestReason.SETUP,
    venue,
    subject: "A subject the service wrote",
    why: null,
    consequence: "What happens without it",
    deadline: null,
    expiresAt: new Date(expiresAt).toISOString(),
    createdAt: new Date(createdAt).toISOString(),
    state,
    deferredUntil: null,
    signerDeclined: null,
    payload:
      message === undefined
        ? {
            kind: SignaturePayloadKind.TYPED_DATA,
            typedData: wire({ typedData }),
            ...(depositVenue === undefined ? {} : { depositVenue }),
          }
        : { kind: SignaturePayloadKind.PERSONAL_MESSAGE, message },
  }
}

/** lebroker's Hyperliquid agent, approved for 180 days on Arbitrum: a setup the allowlist signs. */
function approvalRequest({
  id,
  accountId,
  agent,
  askedAt = Date.now(),
  name = hyperliquidAgentName({ environment: DeploymentEnvironment.PROD }),
}: ApprovalProps): SignatureRequestView {
  const typedData = hyperliquidApproveAgentRequest({
    agentAddress: agent,
    name,
    validUntil: askedAt + 180 * DAY_MS,
    nonce: askedAt,
    network: Network.MAINNET,
    signatureChainId: 42161,
  }).typedData
  return requestOf({ id, accountId, typedData, createdAt: askedAt })
}

/** A Hyperliquid transfer of Main's USDC to an address, on Arbitrum. */
function transferRequest({ id, accountId, destination, askedAt = Date.now() }: TransferProps): SignatureRequestView {
  const typedData = hyperliquidSendAssetRequest({
    destination,
    sourceDex: HYPERLIQUID_SEND_DEX,
    destinationDex: HYPERLIQUID_SEND_DEX,
    token: HYPERLIQUID_USDC,
    amount: 25,
    nonce: askedAt,
    network: Network.MAINNET,
    signatureChainId: 42161,
  }).typedData
  return requestOf({ id, accountId, kind: SignatureRequestKind.TRANSFER, typedData, createdAt: askedAt })
}

/**
 * Main's approval of one of lebroker's Aster agents for 180 days, as the executor asks it, the query's own order kept:
 * `query` changes some of its fields in what's signed, as a service gone wrong would.
 */
function asterApprovalRequest({
  id,
  accountId,
  user,
  agent,
  kind,
  query = {},
  askedAt = Date.now(),
}: AsterApprovalProps): SignatureRequestView {
  const typedData = asterAgentApprovalRequest({
    kind,
    user,
    agent,
    nonce: String(askedAt * 1000),
    expiry: askedAt + 180 * DAY_MS,
    now: askedAt,
  }).typedData
  const params = new URLSearchParams(typedData.message.msg)
  for (const [name, value] of Object.entries(query)) {
    params.set(name, value)
  }
  return requestOf({
    id,
    accountId,
    venue: VenueId.ASTER,
    typedData: { ...typedData, message: { msg: params.toString() } },
    createdAt: askedAt,
  })
}

/** Main's Hyperliquid withdrawal of 6 USDC on Arbitrum, said to pay Main's own Lighter intent address (D49). */
function lighterWithdrawalRequest({ id, accountId, destination, askedAt = Date.now() }: TransferProps): SignatureRequestView {
  const typedData = hyperliquidWithdrawRequest({
    destination,
    amount: 6,
    time: askedAt,
    network: Network.MAINNET,
    signatureChainId: 42161,
  }).typedData
  return requestOf({
    id,
    accountId,
    kind: SignatureRequestKind.WITHDRAWAL,
    typedData,
    depositVenue: VenueId.LIGHTER,
    createdAt: askedAt,
  })
}

function logCollector(): LogCollector {
  const lines: string[] = []
  const waiting: { props: WaitForProps; resolve: () => void }[] = []
  function matches({ line, props }: MatchesProps): boolean {
    return line.event === props.event && (props.stage === undefined || line.stage === props.stage)
  }
  function parse(line: string): LoggedLine {
    const parsed: unknown = JSON.parse(line)
    return typeof parsed === "object" && parsed !== null ? Object.fromEntries(Object.entries(parsed)) : {}
  }
  const log = createLogger({
    write: line => {
      lines.push(line)
      const read = parse(line)
      for (const entry of waiting.filter(own => matches({ line: read, props: own.props }))) {
        waiting.splice(waiting.indexOf(entry), 1)
        entry.resolve()
      }
    },
  })
  return {
    log,
    lines,
    read: () => lines.map(parse),
    waitFor: props =>
      new Promise(resolve => {
        if (lines.map(parse).some(line => matches({ line, props }))) {
          resolve()
          return
        }
        waiting.push({ props, resolve })
      }),
  }
}

function manualTimers(): ManualTimers {
  const runs = new Set<() => void>()
  const sleeping = new Set<() => void>()
  return {
    every: ({ run }) => {
      runs.add(run)
      return () => runs.delete(run)
    },
    sleep: ({ signal }) =>
      new Promise(resolve => {
        if (signal.aborted) {
          resolve()
          return
        }
        sleeping.add(resolve)
        signal.addEventListener("abort", () => resolve())
      }),
    tick: () => {
      for (const run of runs) {
        run()
      }
    },
    wake: () => {
      for (const resolve of sleeping) {
        resolve()
      }
      sleeping.clear()
    },
  }
}

/**
 * Main's wallet on its chains, for tests: each transaction "signed" as its call's bytes, its hash theirs, and "sent" by
 * being noted, each time it's sent, though its RPC fails; known to its chain once sent or mined; a receipt is none
 * until a test sets it.
 */
function fakeChains(): FakeChains {
  const signed: TransactionCall[] = []
  const broadcasts: Hex[] = []
  const receipts = new Map<string, ReceiptRead | null>()
  let refusal: ChainRefusalReason | null = null
  let receiptOnSign: ReceiptRead | null = null
  let failuresLeft = 0
  let broadcastFailuresLeft = 0
  let down = false
  // Transactions its chain took, and those whose nonce another transaction of the wallet took.
  const taken = new Set<string>()
  const nonceTaken = new Set<string>()
  const unreachable = () => Promise.reject(new Error("The RPC didn't answer"))
  return {
    signed,
    broadcasts,
    refuse: ({ reason }) => {
      refusal = reason
    },
    failNextSigns: ({ times }) => {
      failuresLeft = times
    },
    failNextBroadcasts: ({ times }) => {
      broadcastFailuresLeft = times
    },
    setDown: ({ failing }) => {
      down = failing
    },
    takeNonce: ({ hash }) => {
      nonceTaken.add(hash)
    },
    evict: ({ hash }) => {
      taken.delete(hash)
    },
    setReceipt: ({ hash, receipt }) => {
      receipts.set(hash, receipt)
    },
    setReceiptOnSign: ({ receipt }) => {
      receiptOnSign = receipt
    },
    sign: call => {
      if (refusal !== null) {
        return Promise.reject(new ChainRefusal({ reason: refusal, chainId: call.chainId }))
      }
      // Its nonce, gas and fees are read from the chain: none while its RPC is down.
      if (down) {
        return unreachable()
      }
      if (failuresLeft > 0) {
        failuresLeft -= 1
        return Promise.reject(new Error("The RPC didn't answer"))
      }
      signed.push(call)
      const raw = toHex(`${String(call.chainId)}:${call.to}:${call.data}:${String(signed.length)}`)
      const hash = keccak256(raw)
      receipts.set(hash, receiptOnSign)
      return Promise.resolve({ hash, raw })
    },
    broadcast: ({ hash }) => {
      broadcasts.push(hash)
      if (down || broadcastFailuresLeft > 0) {
        broadcastFailuresLeft = Math.max(broadcastFailuresLeft - 1, 0)
        return unreachable()
      }
      if (nonceTaken.has(hash)) {
        return Promise.reject(new Error("nonce too low"))
      }
      taken.add(hash)
      return Promise.resolve()
    },
    receipt: ({ hash }) => (down ? unreachable() : Promise.resolve(receipts.get(hash) ?? null)),
    lookup: ({ hash }) => {
      if (down) {
        return unreachable()
      }
      const mined = (receipts.get(hash) ?? null) !== null
      return Promise.resolve({ known: mined || (taken.has(hash) && !nonceTaken.has(hash)), nonceUsed: mined || nonceTaken.has(hash) })
    },
  }
}

export {
  approvalRequest,
  asterApprovalRequest,
  fakeChains,
  fakeUserOf,
  lighterWithdrawalRequest,
  logCollector,
  manualTimers,
  requestOf,
  transferRequest,
}
