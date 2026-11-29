import { ChainId } from "../../core/model"
import { BybitChain } from "./enums"

/** Bybit's code for each chain a gateway names. */
const GATEWAY_CHAINS: ReadonlyMap<ChainId, BybitChain> = new Map([
  [ChainId.ARBITRUM, BybitChain.ARBITRUM],
  [ChainId.POLYGON, BybitChain.POLYGON],
])

export { GATEWAY_CHAINS }
