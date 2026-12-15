import { VenueId } from "../lebroker/core/model"
import { HttpStatus, LebrokerRefusalCode } from "./enums"

/** The event the service pushes when one of the user's signature requests is asked or settled (D37). */
const SIGNATURE_REQUESTS_EVENT = "signature-requests"

/** How often the requests are read while the event stream is down: every few seconds. */
const POLL_MS = 5_000

/** How often they're read with the stream up too, in case an event was missed: the web's banner reads them every minute. */
const SAFETY_POLL_MS = 60_000

/** After the stream drops, it's opened again after this long, doubled at each failure up to the most. */
const STREAM_RETRY_FIRST_MS = 1_000
const STREAM_RETRY_MAX_MS = 30_000

/**
 * A signature the service couldn't take for now (it didn't answer, its venue failed: 5xx, it's rate limited: 429, or the
 * session lapsed again: 401) is sent again on the next passes, a pass every few seconds meanwhile, this many times in
 * all. Any other refusal of the signature itself (4xx) is final: the request is declined, for the browser, its reason
 * said.
 */
const MAX_SEND_ATTEMPTS = 3

/**
 * The first wait after lebroker rate limits this signer (429), in ms: a signature it refused so is sent again no sooner,
 * and every pass waits as long, doubled at each pass in a row it rate limits, up to the most.
 */
const RATE_LIMIT_BACKOFF_MS = 10_000
const RATE_LIMIT_BACKOFF_MAX_MS = 120_000

/**
 * The refusals of a signature that say the request is gone or already settled: not found, conflict, or refused by its
 * venue (422 `REFUSED`, which settles it as failed). Nothing is left to decline. Any other refusal of a signature
 * declines the request, its reason said, for the browser.
 */
const SETTLED_STATUSES: ReadonlySet<number> = new Set([HttpStatus.NOT_FOUND, HttpStatus.CONFLICT, HttpStatus.UNPROCESSABLE])

/**
 * How many passes in a row may fail to read what deciding needs (the requests, the accounts, the deployment, the
 * address book a request waits on, a request too unreadable to decline, or a decline lebroker didn't take) before the
 * signer lets its event stream go: lebroker then no longer counts it as connected, and the user's pages offer the
 * requests in the browser at once (a change of the signer's presence reaches the pages only, not Main's channels). With
 * a pass every few seconds while a read fails (`POLL_MS`), the stream goes after about ten seconds of failures, past a
 * single failed read. It's opened again once a pass reads, after the stream's own backoff.
 */
const MAX_BLIND_PASSES = 3

/** The kind a log line names for a request whose kind doesn't read. */
const UNKNOWN_KIND = "unknown"

/** The longest refusal lebroker takes, in characters as JavaScript counts them: the rest of a longer one is cut. */
const MAX_DECLINE_REASON = 300

/** The first and last UTF-16 code units that open a surrogate pair: a cut never falls between the two halves. */
const HIGH_SURROGATE_FIRST = 0xd800
const HIGH_SURROGATE_LAST = 0xdbff

/**
 * How long a kept transaction must read as never to be mined, the chain not knowing it, before it leaves the record,
 * in ms: read so on two passes this far apart, as a chain's latest block may yet be replaced.
 */
const DROP_CONFIRM_MS = 300_000

/**
 * lebroker's answers to a kept transaction's hash that say it's never this signer's to send or report again: its
 * request settled, gone, no longer awaited, declined by Main, or another wallet's. Any other waits for a later pass.
 */
const FINAL_REFUSALS: ReadonlySet<string> = new Set([
  LebrokerRefusalCode.SETTLED,
  LebrokerRefusalCode.NOT_FOUND,
  LebrokerRefusalCode.NOT_AWAITED,
  LebrokerRefusalCode.DECLINED,
  LebrokerRefusalCode.OTHER_TRANSACTION,
  LebrokerRefusalCode.SEND_CLAIMED,
])

/**
 * A mined transaction's hash reported again while lebroker doesn't take it nor refuse it for good: `UNSEEN_TRIES`
 * times `UNSEEN_RETRY_MS` apart, as a request's own report, then twice as long after each, up to this, in ms.
 */
const REPORT_BACKOFF_MAX_MS = 600_000

/**
 * A kept transaction its chain doesn't know, sent again: the next time no sooner than this after, in ms, twice as
 * long after each, up to the most. One its RPC took and later let go is sent again so, never signed afresh.
 */
const RESEND_WAIT_FIRST_MS = 60_000
const RESEND_WAIT_MAX_MS = 1_800_000

/**
 * A kept transaction no pass sends, read pending or unknown on its chain: read again no sooner than this after, in ms,
 * twice as long after each such read, up to the most. Its receipt is still read at each pass, so a mined one is seen
 * at once.
 */
const LOOKUP_WAIT_FIRST_MS = 60_000
const LOOKUP_WAIT_MAX_MS = 1_800_000

/**
 * How long a kept transaction may read unknown to its chain, its nonce free, before it leaves the record, in ms: its
 * chain refuses it for good (its fee cap under the base fee, Main's gas gone). The next transaction there takes its
 * nonce, so the two can't both land.
 */
const STALE_AFTER_MS = 86_400_000

/**
 * How long a venue's deposit address for the wallet is kept once read, in ms: a pass every few seconds would otherwise
 * call the venue each time, well past what its rate limit allows. Short, as the address is read just before signing.
 */
const DEPOSIT_ADDRESS_CACHE_MS = 30_000

/**
 * How long the reads of a venue's deposit address stop after one fails, in ms: a 429 or a 418 among them, which the
 * read doesn't tell apart. Meanwhile the withdrawal into the venue is refused, never signed.
 */
const DEPOSIT_ADDRESS_PAUSE_MS = 120_000

/**
 * The venues whose withdrawal straight into another venue's deposit address the allowlist reads that address for:
 * Hyperliquid's `withdraw3` and CCTP send, Polymarket's bridge, Lighter's fast withdrawal. A withdrawal from another
 * venue is refused before it's read, so it reads nothing.
 */
const DEPOSIT_WITHDRAWAL_VENUES: ReadonlySet<string> = new Set([VenueId.HYPERLIQUID, VenueId.POLYMARKET_PERPS, VenueId.LIGHTER])

/** How long the owners of the Lighter accounts a transfer names are kept once read, in ms: as a deposit address. */
const LIGHTER_ACCOUNTS_CACHE_MS = 30_000

/** How long the reads of Lighter's accounts stop after one fails, in ms: a 429 or a 418 among them, as a deposit address's. */
const LIGHTER_ACCOUNTS_PAUSE_MS = 120_000

/** What a failed read of Lighter's accounts pauses: every one of them, all asked of the same host. */
const LIGHTER_READS = "lighter-accounts"

export {
  DEPOSIT_ADDRESS_CACHE_MS,
  DEPOSIT_ADDRESS_PAUSE_MS,
  DEPOSIT_WITHDRAWAL_VENUES,
  DROP_CONFIRM_MS,
  FINAL_REFUSALS,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LIGHTER_ACCOUNTS_CACHE_MS,
  LIGHTER_ACCOUNTS_PAUSE_MS,
  LIGHTER_READS,
  LOOKUP_WAIT_FIRST_MS,
  LOOKUP_WAIT_MAX_MS,
  MAX_BLIND_PASSES,
  MAX_DECLINE_REASON,
  MAX_SEND_ATTEMPTS,
  POLL_MS,
  RATE_LIMIT_BACKOFF_MAX_MS,
  RATE_LIMIT_BACKOFF_MS,
  REPORT_BACKOFF_MAX_MS,
  RESEND_WAIT_FIRST_MS,
  RESEND_WAIT_MAX_MS,
  SAFETY_POLL_MS,
  SETTLED_STATUSES,
  SIGNATURE_REQUESTS_EVENT,
  STALE_AFTER_MS,
  STREAM_RETRY_FIRST_MS,
  STREAM_RETRY_MAX_MS,
  UNKNOWN_KIND,
}
