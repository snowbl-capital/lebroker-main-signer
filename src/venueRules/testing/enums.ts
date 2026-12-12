/** What this signer does with a request of Main's that names a venue. */
enum MainVenueRule {
  /** Main's requests there have rules of their own: a setup at least, read and signed or refused by those rules. */
  ALLOWED = "allowed",
  /** Main signs nothing there: every request naming the venue is refused, and left to the browser. */
  REFUSED = "refused",
}

export { MainVenueRule }
