/** Why a venue's deposit address for Main couldn't be read: nothing is signed. */
enum VenueDepositAddressError {
  NONE = "leneutre opens no account on this venue with a withdrawal.",
  /** A signed venue's address asked without the session user and Main's account it must name: a bug of the page's. */
  NO_OWNER = "Sign in first: nothing was signed.",
  UNREAD = "The venue's deposit address for your Main couldn't be read just now: nothing was signed. Try again in a moment.",
  BYBIT_UNSIGNED = "Your Main hasn't signed its Bybit deposit address: sign it in Bybit's setup first. Nothing was signed.",
  BYBIT_CHANGED = "Bybit now shows another deposit address than the one your Main signed: sign it again in Bybit's setup. Nothing was signed.",
  BYBIT_NOT_MAIN = "Your Main didn't sign the Bybit deposit address this pays: nothing was signed.",
  BINANCE_UNSIGNED = "Your Main hasn't signed its Binance deposit address: sign it in Binance's setup first. Nothing was signed.",
  BINANCE_CHANGED = "Binance now shows another deposit address than the one your Main signed: sign it again in Binance's setup. Nothing was signed.",
  BINANCE_NOT_MAIN = "Your Main didn't sign the Binance deposit address this pays: nothing was signed.",
}

export { VenueDepositAddressError }
