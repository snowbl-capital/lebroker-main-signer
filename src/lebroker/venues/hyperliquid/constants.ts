import { ChainId, Network } from "../../core/model"

/** The same, for actions the user signs directly, such as moving collateral. */
const HYPERLIQUID_CHAINS: Record<Network, string> = { [Network.MAINNET]: "Mainnet", [Network.TESTNET]: "Testnet" }

/** The chain the wallet signs user actions on; any chain works, Hyperliquid's own tools use this one. */
const SIGNATURE_CHAIN_ID = "0x66eee"

const USER_SIGNED_DOMAIN = {
  name: "HyperliquidSignTransaction",
  version: "1",
  chainId: Number(SIGNATURE_CHAIN_ID),
  verifyingContract: "0x0000000000000000000000000000000000000000",
} as const

const WITHDRAW_TYPES = {
  "HyperliquidTransaction:Withdraw": [
    { name: "hyperliquidChain", type: "string" },
    { name: "destination", type: "string" },
    { name: "amount", type: "string" },
    { name: "time", type: "uint64" },
  ],
} as const

/** A token out of HyperCore to an EVM chain (`sendToEvmWithData`), as lebroker's mainnet try of 8 November 2026 typed it. */
const SEND_TO_EVM_TYPES = {
  "HyperliquidTransaction:SendToEvmWithData": [
    { name: "hyperliquidChain", type: "string" },
    { name: "token", type: "string" },
    { name: "amount", type: "string" },
    { name: "sourceDex", type: "string" },
    { name: "destinationRecipient", type: "string" },
    { name: "addressEncoding", type: "string" },
    { name: "destinationChainId", type: "uint32" },
    { name: "gasLimit", type: "uint64" },
    { name: "data", type: "bytes" },
    { name: "nonce", type: "uint64" },
  ],
} as const

/**
 * USDC out of HyperCore through CCTP, as measured on 8 November 2026: from spot, a unified account's one balance, to a
 * hex address, with no call data and the gas limit Hyperliquid's own app sends. `destinationChainId` names the chain by
 * its CCTP domain, not its EVM id.
 */
const CCTP_SEND = { token: "USDC", sourceDex: "spot", addressEncoding: "hex", gasLimit: 200_000, data: "0x" } as const

/** Circle's CCTP domain of each EVM chain the CCTP route pays on (developers.circle.com, CCTP supported domains). */
const CCTP_DOMAINS: ReadonlyMap<number, number> = new Map([
  [ChainId.ARBITRUM, 3],
  [ChainId.POLYGON, 7],
])

const SEND_ASSET_TYPES = {
  "HyperliquidTransaction:SendAsset": [
    { name: "hyperliquidChain", type: "string" },
    { name: "destination", type: "string" },
    { name: "sourceDex", type: "string" },
    { name: "destinationDex", type: "string" },
    { name: "token", type: "string" },
    { name: "amount", type: "string" },
    { name: "fromSubAccount", type: "string" },
    { name: "nonce", type: "uint64" },
  ],
} as const

/**
 * The spot balance, as `sendAsset` names it: a send spot to spot works on mainnet from a unified account. Its token is named as Hyperliquid's API spells it: name and token id.
 */
const SEND_ASSET_DEX = "spot"

const SEND_ASSET_USDC = "USDC:0x6d1e7cde53ba9467b783cb7c530ce054"

/**
 * The main dex has no name. HIP-3 dexes, deployed by others on Hyperliquid, name their markets `dex:COIN`: xyz:AAPL,
 * xyz:GOLD. Requests about one of their markets name it so; requests about a whole dex add `dex`.
 */
const MAIN_DEX = ""

/**
 * The balances `sendAsset` moves between: the spot balance, where a unified or portfolio-margin account holds its
 * collateral, or the main dex's perps, where a standard account holds its own.
 */
const SEND_ASSET_DEXES: readonly string[] = [SEND_ASSET_DEX, MAIN_DEX]

const APPROVE_AGENT_TYPES = {
  "HyperliquidTransaction:ApproveAgent": [
    { name: "hyperliquidChain", type: "string" },
    { name: "agentAddress", type: "address" },
    { name: "agentName", type: "string" },
    { name: "nonce", type: "uint64" },
  ],
} as const

/** An account's mode set by its own key, as Hyperliquid's Python SDK types `userSetAbstraction`. */
const USER_SET_ABSTRACTION_TYPES = {
  "HyperliquidTransaction:UserSetAbstraction": [
    { name: "hyperliquidChain", type: "string" },
    { name: "user", type: "address" },
    { name: "abstraction", type: "string" },
    { name: "nonce", type: "uint64" },
  ],
} as const

/** What an L1 action's signature says it's for: "a" mainnet, "b" testnet, so one never replays on the other. */
const PHANTOM_SOURCES: Record<Network, string> = { [Network.MAINNET]: "a", [Network.TESTNET]: "b" }

/** L1 actions (orders, leverage) are signed as a phantom agent in this fixed domain. */
const L1_DOMAIN = {
  name: "Exchange",
  version: "1",
  chainId: 1337,
  verifyingContract: "0x0000000000000000000000000000000000000000",
} as const

const AGENT_TYPES = {
  Agent: [
    { name: "source", type: "string" },
    { name: "connectionId", type: "bytes32" },
  ],
} as const

export {
  AGENT_TYPES,
  L1_DOMAIN,
  PHANTOM_SOURCES,
  APPROVE_AGENT_TYPES,
  HYPERLIQUID_CHAINS,
  MAIN_DEX,
  SEND_ASSET_DEX,
  SEND_ASSET_DEXES,
  SEND_ASSET_TYPES,
  SEND_ASSET_USDC,
  SIGNATURE_CHAIN_ID,
  USER_SET_ABSTRACTION_TYPES,
  USER_SIGNED_DOMAIN,
  WITHDRAW_TYPES,
  SEND_TO_EVM_TYPES,
  CCTP_SEND,
  CCTP_DOMAINS,
}
