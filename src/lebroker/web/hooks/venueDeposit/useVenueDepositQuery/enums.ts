/** Where Main's signed deposit address on a venue stands, against what the venue shows now, as the executor says. */
enum VenueDepositState {
  /** Main signed none: nothing is paid straight into the venue. */
  NONE = "none",
  /** Main signed the address the venue shows. */
  SIGNED = "signed",
  /** The venue shows another address than the one Main signed: Main signs it again. */
  CHANGED = "changed",
  /** The venue's address couldn't be read just now: what Main signed stands. */
  UNREAD = "unread",
  /** Main signed the address on another chain than the one leneutre now pays the venue on: Main signs it there. */
  MOVED = "moved",
}

export { VenueDepositState }
