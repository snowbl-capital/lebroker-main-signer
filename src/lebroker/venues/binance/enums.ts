/** Binance's name for each network it withdraws USDC on to the account's own address, or takes its deposits on. */
enum BinanceNetwork {
  ARBITRUM = "ARBITRUM",
  POLYGON = "MATIC",
  /** Deposits only: credited after one confirmation, where Arbitrum's wait about 30 minutes for their batch on Ethereum. */
  BSC = "BSC",
}

export { BinanceNetwork }
