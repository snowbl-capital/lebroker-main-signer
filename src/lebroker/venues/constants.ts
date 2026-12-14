import type { GatewayToken } from "../core/model"

/** The stablecoins the venues' gateways move, by chain: each one's contract, as its issuer and the chain's explorer give it. */
const ARBITRUM_USDC: GatewayToken = { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 }
/** Binance-Peg USDC on BSC, of 18 decimals as its USDT, which Binance credits after one confirmation. */
const BSC_USDC: GatewayToken = { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 }
/** Circle's native USDC on Polygon, not the bridged USDC.e. */
const POLYGON_USDC: GatewayToken = { symbol: "USDC", address: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", decimals: 6 }

export { ARBITRUM_USDC, BSC_USDC, POLYGON_USDC }
