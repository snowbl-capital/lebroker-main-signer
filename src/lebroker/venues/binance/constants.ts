import { ChainId, type GatewayToken } from "../../core/model"
import { ARBITRUM_USDC, BSC_USDC, POLYGON_USDC } from "../constants"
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
 * The USDC Binance credits a deposit in, by the chain it's paid on: Main signs the account's deposit address on one of
 * them, and a payment into it is signed on that chain, in that token, alone.
 */
const DEPOSIT_TOKENS: ReadonlyMap<ChainId, GatewayToken> = new Map([
  [ChainId.ARBITRUM, ARBITRUM_USDC],
  [ChainId.POLYGON, POLYGON_USDC],
  [ChainId.BSC, BSC_USDC],
])

export { DEPOSIT_TOKENS, WITHDRAWAL_NETWORKS }
