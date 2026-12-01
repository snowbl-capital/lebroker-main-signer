import { VenueId } from "../lebroker/core/model"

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

/** Too many calls: the signature is sent again after a wait, doubled at each attempt. */
const RATE_LIMITED_STATUS = 429

/** The first wait after a 429, in ms. */
const RATE_LIMIT_BACKOFF_MS = 10_000

/**
 * The session lapsed though it was opened again once: a signature refused so many times is tried again on the next
 * stream, never given up for good, and a decline is told again on the next pass.
 */
const UNAUTHORIZED_STATUS = 401

/**
 * A decline refused as not the Main signer's (`NOT_MAIN_SIGNER`): lebroker no longer takes this session as its signer's,
 * so the pass counts as blind, and the decline is told again on the next pass.
 */
const FORBIDDEN_STATUS = 403

/**
 * The refusals of a signature that say the request is gone or already settled: not found, conflict, or refused by its
 * venue (422 `REFUSED`, which settles it as failed). Nothing is left to decline. Any other refusal of a signature
 * declines the request, its reason said, for the browser.
 */
const SETTLED_STATUSES: ReadonlySet<number> = new Set([404, 409, 422])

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

/** The status from which a refusal is the service's or its venue's trouble, not the signature's. */
const SERVER_ERROR_STATUS = 500

/** The longest refusal lebroker takes, in characters: the rest of a longer one is cut. */
const MAX_DECLINE_REASON = 300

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
  LIGHTER_ACCOUNTS_CACHE_MS,
  LIGHTER_ACCOUNTS_PAUSE_MS,
  LIGHTER_READS,
  MAX_BLIND_PASSES,
  MAX_DECLINE_REASON,
  MAX_SEND_ATTEMPTS,
  FORBIDDEN_STATUS,
  POLL_MS,
  RATE_LIMIT_BACKOFF_MS,
  RATE_LIMITED_STATUS,
  UNAUTHORIZED_STATUS,
  SAFETY_POLL_MS,
  SERVER_ERROR_STATUS,
  SETTLED_STATUSES,
  SIGNATURE_REQUESTS_EVENT,
  STREAM_RETRY_FIRST_MS,
  STREAM_RETRY_MAX_MS,
  UNKNOWN_KIND,
}
