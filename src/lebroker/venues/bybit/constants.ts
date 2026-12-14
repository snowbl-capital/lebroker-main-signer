import { ChainId, type GatewayToken } from "../../core/model"
import { ARBITRUM_USDC, POLYGON_USDC } from "../constants"
import { BybitChain } from "./enums"

/** Bybit's code for each chain a gateway names. */
const GATEWAY_CHAINS: ReadonlyMap<ChainId, BybitChain> = new Map([
  [ChainId.ARBITRUM, BybitChain.ARBITRUM],
  [ChainId.POLYGON, BybitChain.POLYGON],
])

/** The USDC Bybit credits a deposit in, by the chain of each gateway: a payment into the address Main signed takes it alone. */
const DEPOSIT_TOKENS: ReadonlyMap<ChainId, GatewayToken> = new Map([
  [ChainId.ARBITRUM, ARBITRUM_USDC],
  [ChainId.POLYGON, POLYGON_USDC],
])

export { DEPOSIT_TOKENS, GATEWAY_CHAINS }
