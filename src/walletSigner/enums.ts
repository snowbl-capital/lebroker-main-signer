/** Which step failed, as its log line says: a request's, or keeping the address book's record. */
enum FailedStep {
  SIGN = "sign",
  SEND = "send",
  /** Telling lebroker the allowlist refused the request. */
  DECLINE = "decline",
  /** Writing a file this signer keeps: the address-book entries it checked (lebroker's D70), or the transactions it sent. */
  RECORD = "record",
  /** Signing Main's transaction: its nonce, gas and fees read from its chain. */
  TRANSACTION = "transaction",
  /** Sending Main's signed transaction to its chain. */
  BROADCAST = "broadcast",
  /** Reading a sent transaction's receipt. */
  RECEIPT = "receipt",
  /** Reading a kept transaction's nonce and presence on its chain, to tell whether it can still be mined. */
  LOOKUP = "lookup",
}

/** What a failed read was reading, as its log line says. */
enum ReadSubject {
  SIGN_IN = "sign-in",
  REQUESTS = "signature-requests",
  ACCOUNTS = "accounts",
  ADDRESS_BOOK = "address-book",
  /** The deployment's settings, its agents' names: deployment.js. */
  DEPLOYMENT = "deployment",
  EVENTS = "events",
  /** A venue's deposit address for Main, read by this signer itself. */
  DEPOSIT_ADDRESS = "deposit-address",
  /** The owners of the Lighter accounts a transfer names, read from Lighter itself. */
  LIGHTER_ACCOUNTS = "lighter-accounts",
}

/** Why a read failed, in this signer's words, where the service's answer reads but can't be used. */
enum ReadFailure {
  /** Some accounts don't read, Main's among them: no request can be checked against Main's account. */
  NO_MAIN = "lebroker listed Main's account in a shape this signer doesn't read",
}

/**
 * What a pass came to: it read what deciding needs, or it was blind (a read failed, a request waits on the address book
 * unread, or a request doesn't read enough to be declined). Blind passes in a row let the event stream go.
 */
enum PassOutcome {
  READ = "read",
  BLIND = "blind",
  /** Not run: lebroker rate limited this signer, and the passes wait (`RATE_LIMIT_BACKOFF_MS`). Counts neither way. */
  WAITED = "waited",
}

/** The statuses of lebroker's answers this signer acts on. */
enum HttpStatus {
  /** The session lapsed, though it was opened again once. */
  UNAUTHORIZED = 401,
  /** A decline refused as not the Main signer's (`NOT_MAIN_SIGNER`): lebroker no longer takes this session as its signer's. */
  FORBIDDEN = 403,
  NOT_FOUND = 404,
  CONFLICT = 409,
  /** A signature its venue refused (`REFUSED`), which settles the request as failed. */
  UNPROCESSABLE = 422,
  /** Too many calls: lebroker's rate limit. */
  RATE_LIMITED = 429,
  /** From this status on, the service's or its venue's trouble, not the call's. */
  SERVER_ERROR = 500,
}

/** Why this signer refuses a request before its allowlist runs. */
enum SignerRefusal {
  /** Only the user approves a recipient, in their wallet (lebroker's D70): never this signer, whatever the request says. */
  ADDRESS_BOOK_ENTRY = "This request asks Main to sign an address book entry: only you approve a recipient, in your wallet.",
  /**
   * A request of a shape this signer doesn't read: a kind, a field or a value lebroker added since. Never signed; the
   * fields that didn't read follow, paths only.
   */
  UNREADABLE = "This signer can't read this request, so it's yours to sign or not in your browser. Unread:",
  /** Main's key couldn't sign what the request asks: the browser's wallet may. */
  SIGN_FAILED = "This signer couldn't sign this request, so it's yours to sign or not in your browser.",
  /** lebroker refused the signature, or failed to take it time and again: its words follow. */
  SEND_REFUSED = "lebroker didn't take this signer's signature, so it's yours to sign or not in your browser:",
  /** Main's transaction couldn't be signed, time and again (its nonce, gas or fees unread): nothing was sent. */
  TRANSACTION_FAILED = "This signer couldn't send this transaction, so it's yours to send in your wallet: nothing was sent.",
  /**
   * Main's transaction signed, then sent to its chain time and again without its RPC saying it took it or knows it: it
   * may have reached its chain all the same. Its hash follows, which keeps its send this signer's on lebroker: no
   * window sends it meanwhile, and the signer sends the same one again while lebroker still waits for it.
   */
  SENT_UNCONFIRMED = "This signer tried to send this transaction, but its RPC didn't say the chain took it. It sends this same one again while the request waits, and no other wallet may send it. Hash:",
  /** lebroker didn't take the hash of a transaction this signer sent: the hash, then lebroker's words, follow. */
  SENT_UNTAKEN = "This signer sent this transaction, but lebroker didn't take its hash: check it on chain before you send another. Hash:",
  /** The chain reverted the transaction this signer sent: nothing moved. Its hash follows. */
  REVERTED = "This signer's transaction failed on chain: nothing was moved. Sign it again in your browser to retry. Hash:",
  /**
   * Main's transaction for another request, on the same chain, is unknown to its chain for a while, its nonce free: the
   * next one there waits for it, so this request is the browser's rather than left to lapse. Nothing was signed for it,
   * so its words name no hash: the earlier transaction's follows, cut short (`shortAddress`), never whole.
   */
  CHAIN_HELD = "An earlier transaction from Main on this chain isn't through yet, so this signer sends nothing more there: it's yours to send in your wallet. Earlier transaction:",
}

/** What a decline's words gain where they don't name the hash of the transaction this signer signed for the request. */
enum DeclineNote {
  /** Its hash follows: lebroker keeps its send this signer's while its chain doesn't show it reverted. */
  SIGNED_TRANSACTION = "This signer may have sent its transaction for this request, so no other wallet may send one unless it reverts. Hash:",
}

/**
 * What lebroker answers a kept transaction's hash reported again, where no pass of a waiting request reports it: given
 * up on, or no longer listed to this signer.
 */
enum KeptAnswer {
  /** Taken as the request's answer, now or before. */
  TAKEN = "taken",
  /** The request still waits for it, this signer holding its send, and the chain doesn't show it: it may be sent again. */
  UNSEEN = "unseen",
  /** Settled, gone, no longer awaited, declined, or another wallet's to send or answer (`FINAL_REFUSALS`). */
  FINAL = "final",
  /** Any other answer, or none (no answer, 5xx, 429, a lapsed session, a suspended user): asked again later. */
  LATER = "later",
}

/** lebroker's refusals of a signature request's answer this signer acts on, by their code: those that settle it. */
enum LebrokerRefusalCode {
  /** Expired, refused by its venue or replaced. */
  SETTLED = "SETTLED",
  /** Not the user's, or gone. */
  NOT_FOUND = "NOT_FOUND",
  /** What asked it no longer waits for it: cancelled, never signed. */
  NOT_AWAITED = "NOT_AWAITED",
  /** Main declined it: what asked it ended. */
  DECLINED = "DECLINED",
  /** Another transaction answers it already. */
  OTHER_TRANSACTION = "OTHER_TRANSACTION",
  /** Another window, or another signer, holds its send. */
  SEND_CLAIMED = "SEND_CLAIMED",
}

/** Why a kept transaction left the record before any receipt: its chain doesn't know it, and it can't be sent again. */
enum DropCause {
  /** Another transaction of Main's wallet was mined at its nonce: it can never be mined. */
  NONCE_USED = "nonce-used",
  /** lebroker settled its request, or another wallet answers it: nothing sends it any more. */
  SETTLED = "settled",
  /** Its chain didn't know it for `STALE_AFTER_MS`, its nonce still free: its chain refuses it for good. */
  STALE = "stale",
}

/** What a log line says was signed, where it's no allowlist's summary. */
enum SignerAction {
  /** Main's transaction for the request, sent already by this signer, its hash reported again. */
  SENT_BEFORE = "Main's transaction, sent already",
}

export {
  DeclineNote,
  DropCause,
  FailedStep,
  HttpStatus,
  KeptAnswer,
  LebrokerRefusalCode,
  PassOutcome,
  ReadFailure,
  ReadSubject,
  SignerAction,
  SignerRefusal,
}
