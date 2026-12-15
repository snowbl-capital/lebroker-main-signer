import type { Address, Hex } from "viem"
import type { AddressBookStatement, SignatureRequestKind } from "../../lebroker/accounts/model"
import type { SignatureRequestState } from "../../lebroker/accounts/model"
import type { VenueId } from "../../lebroker/core/model"
import type { AsterAgentKind } from "../../lebroker/venues/model"
import type { LogEvent } from "../../log/enums"
import type { Logger } from "../../log/types"
import type { ChainRefusalReason } from "../../walletChains/enums"
import type { ReceiptRead, TransactionCall, WalletChains } from "../../walletChains/types"
import type { Timers } from "../../walletSigner/types"
import type { WalletKey } from "../../wallets/wallets"
import type { FakeApi, FakeUser } from "../fakeApi/types"

/** `sharedAddress`: an open sub-account another user shares with them, `ownerAddress` its owner's Main; none by default. */
type FakeUserOfProps = { id: string; address: Address; subAddress: Address; sharedAddress?: Address; ownerAddress?: Address }

type RequestProps = {
  id: string
  /** Main's account id: the request is Main's. */
  accountId: string
  kind?: SignatureRequestKind
  venue?: string | null
  /** The typed data asked, as a venue's builder makes it; or a personal message. */
  typedData?: unknown
  message?: string
  /** The venue a withdrawal says it pays straight for Main, beside its typed data; none by default. */
  depositVenue?: VenueId
  state?: SignatureRequestState
  /** When it was asked, in ms; now by default. */
  createdAt?: number
  /** When it expires, in ms; a day after it was asked by default. */
  expiresAt?: number
}

/** `name`: the agent's name, production's by default, as the fake's deployment.js names it. */
type ApprovalProps = { id: string; accountId: string; agent: Address; askedAt?: number; name?: string }

type TransferProps = { id: string; accountId: string; destination: Address; askedAt?: number }

/**
 * Main's approval of one of lebroker's Aster agents: `user`, the Main it's for; `kind`, the agent, whose name and
 * permissions it asks as lebroker's builder writes them; `query`, fields changed after, by name.
 */
type AsterApprovalProps = {
  id: string
  accountId: string
  user: Address
  agent: Address
  kind: AsterAgentKind
  query?: Record<string, string>
  askedAt?: number
}

/** A log line as JSON, read back. */
type LoggedLine = Record<string, unknown>

type WaitForProps = { event: LogEvent; stage?: string }

type MatchesProps = { line: LoggedLine; props: WaitForProps }

/** What a test logs to: the lines written, read back, and a wait for one to come. */
type LogCollector = {
  log: Logger
  lines: string[]
  read: () => LoggedLine[]
  /** Resolves when a line of this event (and stage) is written, or at once if one was. */
  waitFor: (props: WaitForProps) => Promise<void>
}

/** Timers that never fire on their own: no test waits on a clock. `tick` runs what `every` was given. */
/** `tick` runs what runs every while; `wake` ends every sleep under way, as when its time is up. */
type ManualTimers = Timers & { tick: () => void; wake: () => void }

type RefuseProps = { reason: ChainRefusalReason | null }

type FailNextProps = { times: number }

type FailingProps = { failing: boolean }

type HashProps = { hash: Hex }

/** A LaMarge move's request that Main's wallet send a transaction, as the service lists it. */
type TransactionRequestProps = { id: string; accountId: string; transaction: TransactionCall }

type SetReceiptProps = { hash: Hex; receipt: ReceiptRead | null }

type SetReceiptOnSignProps = { receipt: ReceiptRead | null }

/**
 * Main's wallet on its chains, for tests: what it was asked to sign and send, and the receipts a test sets. `refuse`
 * makes each signature refused so, until set back to null; `failNextSigns` fails the next ones as an RPC would, and
 * `failNextBroadcasts` the next sends, each noted all the same, as an RPC that fails may have passed it on. `setDown`
 * makes its RPC fail every signature, send and read, as in an outage, until set back; `takeNonce` has another
 * transaction of the wallet mined at a transaction's nonce, which its chain then refuses and forgets; `evict` has its
 * chain forget a transaction it took, not mined, as a mempool lets one go.
 */
type FakeChains = WalletChains & {
  signed: TransactionCall[]
  broadcasts: Hex[]
  refuse: (props: RefuseProps) => void
  failNextSigns: (props: FailNextProps) => void
  failNextBroadcasts: (props: FailNextProps) => void
  setDown: (props: FailingProps) => void
  takeNonce: (props: HashProps) => void
  evict: (props: HashProps) => void
  setReceipt: (props: SetReceiptProps) => void
  /** The receipt each transaction signed from now on has at once, as one mined and read before its hash is reported. */
  setReceiptOnSign: (props: SetReceiptOnSignProps) => void
}

/**
 * One Main wallet's signer under test: `appOrigin`, the deployment it signs for, the fake service's own origin unless
 * said, as `LEBROKER_URL`'s is; `recordPath`, the file of its address book's record, a fresh one unless said;
 * `shared`, whether another user shares a sub-account with Main's user, none unless said.
 */
/** `settings`: what the service's deployment.js gives, the fake's own by default; null, none served. */
type SetUpProps = {
  label?: string
  userId?: string
  appOrigin?: string
  now?: () => number
  recordPath?: string
  shared?: boolean
  settings?: Record<string, unknown> | null
}

/** What an address-book entry of a test's Main is written and listed with: its key, wallet, user, service and deployment. */
type AddressBookContext = { key: Hex; wallet: WalletKey; user: FakeUser; api: FakeApi; deployment: string }

/**
 * Main's address-book entry naming these addresses, as the web app writes it: an approval unless said, dated now unless
 * said, for the signer's deployment unless said, signed by Main's own key unless `key` says another, and listed by the
 * service with `listed` as its word of the recipients, the recipients by default.
 */
type ApproveProps = {
  ctx: AddressBookContext
  recipients: string[]
  statement?: AddressBookStatement
  at?: number
  deployment?: string
  key?: Hex
  listed?: string[]
}

export type {
  AddressBookContext,
  FailNextProps,
  FailingProps,
  FakeChains,
  HashProps,
  RefuseProps,
  SetReceiptOnSignProps,
  SetReceiptProps,
  TransactionRequestProps,
  ApprovalProps,
  ApproveProps,
  AsterApprovalProps,
  FakeUserOfProps,
  LogCollector,
  LoggedLine,
  ManualTimers,
  MatchesProps,
  RequestProps,
  SetUpProps,
  TransferProps,
  WaitForProps,
}
