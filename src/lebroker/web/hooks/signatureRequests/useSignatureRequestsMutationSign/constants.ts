import { SignableRefusal, SignSummaryText } from "../../../../../signableRequest/enums"

/**
 * What the allowlist reads as a LaMarge take's payment, which both LaMarge deployments attest (their attesters pinned in
 * LaMarge's SDK): Main's wallet signs one only with its attestation verified.
 */
const ATTESTED_TAKE_ACTIONS: ReadonlySet<string> = new Set([
  SignSummaryText.LAMARGE_PAYMENT,
  SignSummaryText.LAMARGE_ASTER_TAKE,
  SignSummaryText.LAMARGE_LIGHTER_TAKE,
])

/**
 * The browser's refusals the service is told of: those raised from the request's own fields alone, which no app
 * version, read or wallet changes. It names another Main than the session's, gives an agent withdrawal, or doesn't name
 * the proxy its deletion deletes. Never one weighed against the app's own build (an agent's name, a lifetime, a fee cap,
 * an index, a contract, a hash the app computes), against what the browser read (its accounts, a venue, the wallet's
 * chain, the address book), a request an older app doesn't know (an unknown kind, venue or shape, also the allowlist's
 * catch-all for its own failures), nor any refusal of a LaMarge move's, whose checks run on a browser SDK that can lag
 * the service's.
 */
const REPORTED_REFUSALS: ReadonlySet<string> = new Set([
  SignableRefusal.OTHER_MAIN,
  SignableRefusal.WITHDRAW_PERMISSION,
  SignableRefusal.NO_DELETED_PROXY,
])

/** How many times a transaction's hash the service doesn't see on chain yet is reported, and how far apart. */
const UNSEEN_TRIES = 10

const UNSEEN_RETRY_MS = 3_000

export { ATTESTED_TAKE_ACTIONS, REPORTED_REFUSALS, UNSEEN_TRIES, UNSEEN_RETRY_MS }
