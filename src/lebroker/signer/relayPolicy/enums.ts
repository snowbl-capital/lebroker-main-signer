/** Relay's nonce mapping, the typed data a HyperCore payer signs to tie its `SendAsset`'s nonce to a bridge's order. */
enum RelayPrimaryType {
  NONCE_MAPPING = "NonceMapping",
  /** The HyperCore `SendAsset` that spends the mapped nonce, signed on Hyperliquid's user-action domain. */
  SEND_ASSET = "HyperliquidTransaction:SendAsset",
}

/** The ends of a move a bridge rule names. */
enum MoveVenue {
  HYPERLIQUID = "hyperliquid",
  LIGHTER = "lighter",
  WALLET = "wallet",
}

/** The side of a bridge a Relay endpoint is read for. */
enum RelaySide {
  ORIGIN = "origin",
  DESTINATION = "destination",
}

/**
 * The HyperCore dex a bridge's `SendAsset` leaves from, as LaMarge's bridge names it: a standard account's perps, or a
 * unified account's spot.
 */
enum SourceDex {
  PERPS = "",
  SPOT = "spot",
}

/**
 * A bridge's provider, as LaMarge names it: Relay, or Circle's CCTP attested at confirmation or at hard finality. The
 * service names none for Relay's.
 */
enum BridgeProvider {
  RELAY = "relay",
  CCTP_FAST = "cctp_fast",
  CCTP_STANDARD = "cctp_standard",
}

export { BridgeProvider, MoveVenue, RelayPrimaryType, RelaySide, SourceDex }
