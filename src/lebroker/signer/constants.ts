import { ChainId, Network, VenueId } from "../core/model"
import { WITHDRAWAL_NETWORKS as BINANCE_NETWORKS } from "../venues/binance/constants"
import { GATEWAY_CHAINS as BYBIT_GATEWAY_CHAINS } from "../venues/bybit/constants"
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
 * The chains each venue credits a USDC deposit on: Bybit's gateway chains, Binance's networks. An address Main signed
 * as its account's on a venue is paid on these alone: on another chain the venue credits nothing, and the funds are lost.
 */
const DEPOSIT_PROOF_CHAINS: Readonly<Record<DepositProofVenue, ReadonlySet<ChainId>>> = {
  [DepositProofVenue.BYBIT]: new Set(BYBIT_GATEWAY_CHAINS.keys()),
  [DepositProofVenue.BINANCE]: new Set(BINANCE_NETWORKS.keys()),
}

export { DEPOSIT_PROOF_CHAINS, DEPOSIT_PROOF_VENUE_IDS, MAX_ENDPOINT_LENGTH, MAX_MESSAGE_LENGTH, SIGNED_NETWORK, UNSIGNED_DECIMAL }
