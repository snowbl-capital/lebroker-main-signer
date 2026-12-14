import { ChainId, type GatewayToken } from "../../core/model"
import { BSC_USDC } from "../constants"
import { BinanceNetwork } from "./enums"

/**
 * Binance's name for each chain it withdraws on to the account's own address, the service choosing; the signer signs
 * either. Never BSC: a move out of there would pay BNB for the wallet's own approval of Binance-Peg USDC, which has no
 * permit.
 */
const WITHDRAWAL_NETWORKS: ReadonlyMap<ChainId, BinanceNetwork> = new Map([
  [ChainId.ARBITRUM, BinanceNetwork.ARBITRUM],
  [ChainId.POLYGON, BinanceNetwork.POLYGON],
])

/**
 * The USDC Binance credits a deposit in, by the chain it's paid on: BSC alone, credited after one confirmation. Main
 * signs the account's deposit address there, and a payment into it is signed on that chain, in that token, alone.
 */
const DEPOSIT_TOKENS: ReadonlyMap<ChainId, GatewayToken> = new Map([[ChainId.BSC, BSC_USDC]])

export { DEPOSIT_TOKENS, WITHDRAWAL_NETWORKS }
