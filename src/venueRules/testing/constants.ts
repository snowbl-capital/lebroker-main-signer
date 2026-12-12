import { VenueId } from "../../lebroker/core/model"
import { MainVenueRule } from "./enums"

/**
 * Every venue lebroker knows, allowed or refused here. A `Record` over `VenueId`, so a venue `mirror:sync` copies from
 * lebroker's `VenueId` fails the typecheck until it's written here, and `venueRules.test.ts` holds the allowlist to it.
 */
const MAIN_VENUE_RULES: Record<VenueId, MainVenueRule> = {
  [VenueId.HYPERLIQUID]: MainVenueRule.ALLOWED,
  [VenueId.ASTER]: MainVenueRule.ALLOWED,
  [VenueId.POLYMARKET_PERPS]: MainVenueRule.ALLOWED,
  [VenueId.LIGHTER]: MainVenueRule.ALLOWED,
  [VenueId.GMX]: MainVenueRule.ALLOWED,
  // Traded by API keys Main gives, never by Main's signature. Main's withdrawals into its Bybit deposit address are
  // Hyperliquid's, Lighter's and Polymarket's requests, which name Bybit as `depositVenue` only.
  [VenueId.BYBIT]: MainVenueRule.REFUSED,
  [VenueId.BINANCE]: MainVenueRule.REFUSED,
  // Read only by lebroker: no account, no key.
  [VenueId.COINBASE_GLOBAL]: MainVenueRule.REFUSED,
  [VenueId.COINBASE_US]: MainVenueRule.REFUSED,
  [VenueId.KRAKEN]: MainVenueRule.REFUSED,
  [VenueId.DYDX]: MainVenueRule.REFUSED,
  [VenueId.ONDO]: MainVenueRule.REFUSED,
  [VenueId.JUPITER]: MainVenueRule.REFUSED,
  [VenueId.PARADEX]: MainVenueRule.REFUSED,
}

export { MAIN_VENUE_RULES }
