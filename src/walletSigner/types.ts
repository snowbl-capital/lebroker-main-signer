import type { Hex } from "viem"
import type { AddressBookRecord } from "../addressBookRecord/types"
import type { AddressBookList, AgentNames, ApiClient, Session, UnreadableAccount, UnreadableRequest } from "../api/types"
import type { ItemIssue } from "../helpers/readItems/types"
import type { LoggedRequest, Logger } from "../log/types"
import type { SignatureRequestView } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import type { AccountView, SharedAccountView } from "../lebroker/web/types"
import type { ReadDepositAddress } from "../signableRequest/types"
import type { SentTransaction, SentTransactions } from "../sentTransactions/types"
import type { TransactionCall, WalletChains } from "../walletChains/types"
import type { WalletKey } from "../wallets/wallets"
import type { DropCause, FailedStep, PassOutcome, ReadSubject } from "./enums"

type EveryProps = { ms: number; run: () => void }

type SleepProps = { ms: number; signal: AbortSignal }

/** The waits the signer makes: the runtime's by default, a test's own so no test waits on a clock. */
type Timers = {
  /** Runs `run` every `ms`; the answer stops it. */
  every: (props: EveryProps) => () => void
  /** Resolves after `ms`, or as soon as `signal` aborts. */
  sleep: (props: SleepProps) => Promise<void>
}

type CreateWalletSignerProps = {
  wallet: WalletKey
  client: ApiClient
  /** MAIN_CHAIN_ID: the chain the allowlist reads as the wallet's own; null for none. */
  chainId: number | null
  /**
   * The origin of the lebroker deployment it signs for, LEBROKER_URL's, never a request's word: its host is the
   * deployment Main's address-book entries must name (D70), as the web writes its page's own.
   */
  appOrigin: string
  /**
   * The address-book entries this machine checked, kept across restarts (lebroker's D70): the service's list adds to
   * them, never takes from them. Shared by every wallet's signer.
   */
  record: AddressBookRecord
  /** Main's wallet on the chains its transactions go to: signed with its key, sent, followed to their receipt. */
  chains: WalletChains
  /** The transactions this signer sent for Main, kept across restarts so none is sent twice. Shared by every wallet's signer. */
  sent: SentTransactions
  log: Logger
  timers?: Timers
  now?: () => number
}

/** One Main wallet's signer: its passes over the waiting requests, its event stream and its polling. */
type WalletSigner = {
  /** Signs in, then watches the stream and polls, until stopped. */
  start: () => void
  /** One pass over the waiting requests, or the one under way and the one after it; never rejects. */
  pass: () => Promise<void>
  stop: () => Promise<void>
}

/**
 * `accounts`, `shared`: the user's own accounts and the sub-accounts other users share with them, as the service lists
 * them now. `approved`: the recipients this wallet's own key approves now in its address book, each entry checked
 * here (D70); null when the address book couldn't be read, and a request that needs it waits for the next pass.
 */
type HandleProps = {
  request: SignatureRequestView
  accounts: readonly AccountView[]
  shared: readonly SharedAccountView[]
  approved: readonly string[] | null
  session: Session
  /** This deployment's agents' names, as its deployment.js gives them to the web. */
  agentNames: AgentNames
  /** The chains where a transaction this signer sent isn't mined yet: the next one there waits. Added to as one is sent. */
  busy: Set<number>
  /** The chains held by a kept transaction they don't know, for a while now: its hash. The next one there is declined. */
  heldBy: ReadonlyMap<number, Hex>
}

/** A request's transaction, as the allowlist accepted it, and the chains where one sent before isn't mined yet. */
type TransactionOfProps = {
  request: SignatureRequestView
  transaction: TransactionCall
  logged: LoggedRequest
  busy: Set<number>
  heldBy: ReadonlyMap<number, Hex>
}

/** The chains a kept transaction holds after a pass's reads (`busy`), and those held by one they don't know (`heldBy`). */
type HeldChains = { busy: Set<number>; heldBy: Map<number, Hex> }

/** A request whose kept transaction's reads are forgotten: what was learned of it on chain, and when to read it next. */
type ForgetFollowingProps = { id: string }

/** The number of tries so far, and the first and longest wait: twice as long after each try. */
type DoublingWaitProps = { tries: number; first: number; max: number }

/** `step`: signing the transaction, or sending it to its chain. */
type FailedTransactionProps = { id: string; error: unknown; logged: LoggedRequest; step: FailedStep }

/** A transaction's hash lebroker didn't take, and its refusal. */
type PostRefusedProps = { id: string; hash: Hex; error: unknown; logged: LoggedRequest }

type WaitsStillProps = { id: string }

/** The requests lebroker lists as waiting now, by id. */
type FollowSentProps = { waiting: ReadonlySet<string> }

/** A kept transaction whose hash no pass of a waiting request reports: given up on, or no longer listed to this signer. */
type KeptProps = { kept: SentTransaction; logged: LoggedRequest }

/** A kept transaction read as never to be mined nor sent, and why. */
type DropConfirmedProps = KeptProps & { cause: DropCause }

/**
 * The entries as the service lists them; the wallet's own address, the Main each must name and be signed by; and the
 * deployment's host, which each must name.
 */
type VerifiedEntriesProps = { entries: AddressBookList["entries"]; main: string; deployment: string }

type AsksAddressBookEntryProps = { request: SignatureRequestView }

/** `reason`: the allowlist's refusal, or this signer's. `logged`: the request as the logs name it. */
type DeclineProps = { id: string; reason: string; logged: LoggedRequest }

/** `reason`: why it's declined. `hash`: the transaction this signer signed for the request, kept in its record; none else. */
type DeclineWordsProps = { reason: string; hash: Hex | undefined }

type CutTextProps = { text: string; max: number }

/** What reporting a kept transaction's hash again threw; null when lebroker took it. */
type KeptAnswerOfProps = { error: unknown }

/** The requests that didn't read, as the service listed them. */
type DeclineUnreadableProps = { unreadable: readonly UnreadableRequest[] }

/** The accounts that didn't read, as the service listed them. */
type LogUnreadableAccountsProps = { unreadable: readonly UnreadableAccount[] }

type StatusOfProps = { error: unknown }

/** A call's status; null when nothing answered. */
type TransientStatusProps = { status: number | null }

/** A request whose sending ended, signed, settled or given up: what was kept to send it again goes. */
type ForgetProps = { id: string }

/** A call that failed: noted when lebroker rate limited it. */
type NoteRateLimitProps = { error: unknown }

/** Whether a pass was blind, so far as its reads go. */
type OutcomeOfProps = { blind: boolean }

/** Whether a pass read what deciding needs. */
type AfterPassProps = { outcome: PassOutcome }

/** Why a read failed, and which. */
type LogReadFailedProps = { subject: ReadSubject; error: unknown }

/** A request this signer won't take further, declined with its reason on this pass and after. */
type GiveUpProps = DeclineProps

/** A request that didn't read: whether it still waits for a signature, so far as its state and expiry read. */
type StillWaitsProps = { request: UnreadableRequest; now: number }

/** The reason a request that didn't read is declined with: the fields that didn't, paths only. */
type UnreadableReasonProps = { issues: readonly ItemIssue[] }

type ErrorTextProps = { error: unknown }

type RequestReadProps = { request: SignatureRequestView }

/** `keepMs`: how long an answer is kept; `pauseMs`: how long the reads stop once one fails. */
type CreateKeptReadsProps = { now: () => number; keepMs: number; pauseMs: number }

type KeptReadFailureProps = { error: unknown }

/** What a kept read reads (`key`), the reads a failure of it stops (`pause`), how, and who's told when it fails. */
type KeptReadProps<T> = {
  key: string
  pause: string
  read: () => Promise<T | undefined>
  onFailure: (props: KeptReadFailureProps) => void
}

/** A read for a request that failed, as its reader tells it: the request, and the error, for its words alone. */
type ReadFailureProps = { request: SignatureRequestView; error: unknown }

type OnReadFailure = (props: ReadFailureProps) => void

type KeptReads<T> = (props: KeptReadProps<T>) => Promise<T | undefined>

/**
 * `address`: the signing wallet's own, the L1 address the venue's deposit address must credit; `client`: its session,
 * which Bybit's and Binance's signed addresses are read under.
 */
type CreateDepositAddressReaderProps = { address: string; client: ApiClient; now: () => number; onFailure: OnReadFailure }

/** The deposit address a request pays, as read from its venue; none for another request, or when it can't be read. */
type DepositAddressReader = (props: RequestReadProps) => Promise<ReadDepositAddress | undefined>

type CreateLighterAccountsReaderProps = { now: () => number; onFailure: OnReadFailure }

/** The owners of the Lighter accounts a transfer names, by index; none for another request, or when they can't be read. */
type LighterAccountsReader = (props: RequestReadProps) => Promise<ReadonlyMap<number, string> | undefined>

export type {
  AfterPassProps,
  AsksAddressBookEntryProps,
  CreateDepositAddressReaderProps,
  CreateKeptReadsProps,
  CreateLighterAccountsReaderProps,
  CreateWalletSignerProps,
  CutTextProps,
  DeclineProps,
  DeclineUnreadableProps,
  DeclineWordsProps,
  DoublingWaitProps,
  DropConfirmedProps,
  FailedTransactionProps,
  FollowSentProps,
  DepositAddressReader,
  GiveUpProps,
  KeptAnswerOfProps,
  KeptProps,
  KeptReadFailureProps,
  KeptReadProps,
  KeptReads,
  LighterAccountsReader,
  LogReadFailedProps,
  LogUnreadableAccountsProps,
  ForgetProps,
  ForgetFollowingProps,
  NoteRateLimitProps,
  OnReadFailure,
  OutcomeOfProps,
  PostRefusedProps,
  TransactionOfProps,
  WaitsStillProps,
  ReadFailureProps,
  RequestReadProps,
  StatusOfProps,
  StillWaitsProps,
  TransientStatusProps,
  UnreadableReasonProps,
  ErrorTextProps,
  EveryProps,
  HandleProps,
  HeldChains,
  SleepProps,
  Timers,
  VerifiedEntriesProps,
  WalletSigner,
}
