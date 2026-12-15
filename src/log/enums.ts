/** What a log line tells: one JSON line each. */
enum LogEvent {
  STARTED = "started",
  STOPPED = "stopped",
  /** A wallet signed in to lebroker, or signed in again after its session ended. */
  SESSION = "session",
  /** The sign-in was refused or failed: retried later. */
  SESSION_FAILED = "session-failed",
  /** The event stream opened or dropped; polling covers the time it's down. */
  STREAM = "stream",
  /** Reading the waiting requests failed: tried again on the next pass. */
  READ_FAILED = "read-failed",
  SIGNED = "signed",
  /** Main's transaction sent to its chain: its hash, reported to lebroker next. */
  SENT = "sent",
  /** Main's transaction mined: its receipt says it went through. */
  MINED = "mined",
  /** Main's transaction mined, and reverted by its chain: nothing moved. Never sent again. */
  REVERTED = "reverted",
  /**
   * Main's transaction dropped from the record unmined: its chain doesn't know it, and another transaction took its
   * nonce or lebroker settled its request. Never sent again.
   */
  DROPPED = "dropped",
  /** The allowlist refused a request: told once, left for the user to sign or not in the browser. */
  REFUSED = "refused",
  /**
   * A request or an account of a shape this signer doesn't read, told once with the fields that didn't (paths and
   * codes only): the request is never signed, and declined; the account is no destination.
   */
  UNREADABLE = "unreadable",
  /** Signing or sending a signature failed. */
  FAILED = "failed",
}

enum SessionStage {
  SIGNED_IN = "signed-in",
  RENEWED = "renewed",
}

enum StreamStage {
  CONNECTED = "connected",
  DROPPED = "dropped",
  /** Let go by the signer itself after passes in a row it couldn't read: lebroker no longer counts it as connected. */
  RELEASED = "released",
}

export { LogEvent, SessionStage, StreamStage }
