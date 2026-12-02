/**
 * The most one bridge part moves, in whole tokens of its origin: an `approve` or a deposit the signer signs never
 * exceeds it, whatever terms the host names, so an allowance a withheld deposit leaves behind stays bounded.
 */
const MAX_BRIDGE_TOKENS = 1_000_000n

/** A Lighter account as LaMarge names a move's recipient there: its index, in decimal digits. */
const LIGHTER_ACCOUNT_INDEX = /^\d+$/

/** Relay's name for Lighter's chain: a refund there to a Lighter account is paid to it as a delivery is. */
const LIGHTER_RELAY_CHAIN = "lighter"

export { LIGHTER_ACCOUNT_INDEX, LIGHTER_RELAY_CHAIN, MAX_BRIDGE_TOKENS }
