import { ChainId } from "../../core/model"
import { BinanceNetwork } from "./enums"

/**
 * Binance's name for each chain it withdraws on to the account's own address, and credits a USDC deposit on, the service
 * choosing; the signer signs either.
 */
const WITHDRAWAL_NETWORKS: ReadonlyMap<ChainId, BinanceNetwork> = new Map([
  [ChainId.ARBITRUM, BinanceNetwork.ARBITRUM],
  [ChainId.POLYGON, BinanceNetwork.POLYGON],
])

export { WITHDRAWAL_NETWORKS }
