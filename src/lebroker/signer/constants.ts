import { ChainId, Network, VenueId, type GatewayToken } from "../core/model"
import { DEPOSIT_TOKENS as BINANCE_DEPOSIT_TOKENS } from "../venues/binance/constants"
import { DEPOSIT_TOKENS as BYBIT_DEPOSIT_TOKENS } from "../venues/bybit/constants"
import { DepositProofVenue } from "./enums"

/** lebroker runs on mainnet only: the signer signs for no other network. */
const SIGNED_NETWORK = Network.MAINNET

/** An unsigned 256-bit integer, written in decimal. */
const UNSIGNED_DECIMAL = /^\d{1,78}$/

/** A personal message longer than this isn't one the signer knows. */
const MAX_MESSAGE_LENGTH = 4_096

/** A venue endpoint's path longer than this isn't one the signer knows. */
const MAX_ENDPOINT_LENGTH = 128

/** The venue each deposit proof names, as the venues are named elsewhere: a payment into that venue takes its proof alone. */
const DEPOSIT_PROOF_VENUE_IDS: Readonly<Record<DepositProofVenue, VenueId>> = {
  [DepositProofVenue.BYBIT]: VenueId.BYBIT,
  [DepositProofVenue.BINANCE]: VenueId.BINANCE,
}

/**
 * The USDC each venue credits a deposit in, by the chain it's paid on. An address Main signed as its account's on a
 * venue is paid on these chains alone, in that chain's token: on another chain, or in another token, the venue credits
 * nothing, and the funds are lost.
 */
const DEPOSIT_PROOF_TOKENS: Readonly<Record<DepositProofVenue, ReadonlyMap<ChainId, GatewayToken>>> = {
  [DepositProofVenue.BYBIT]: BYBIT_DEPOSIT_TOKENS,
  [DepositProofVenue.BINANCE]: BINANCE_DEPOSIT_TOKENS,
}

/** The chains each venue credits a USDC deposit on (`DEPOSIT_PROOF_TOKENS`). */
const DEPOSIT_PROOF_CHAINS: Readonly<Record<DepositProofVenue, ReadonlySet<ChainId>>> = {
  [DepositProofVenue.BYBIT]: new Set(BYBIT_DEPOSIT_TOKENS.keys()),
  [DepositProofVenue.BINANCE]: new Set(BINANCE_DEPOSIT_TOKENS.keys()),
}

export {
  DEPOSIT_PROOF_CHAINS,
  DEPOSIT_PROOF_TOKENS,
  DEPOSIT_PROOF_VENUE_IDS,
  MAX_ENDPOINT_LENGTH,
  MAX_MESSAGE_LENGTH,
  SIGNED_NETWORK,
  UNSIGNED_DECIMAL,
}
