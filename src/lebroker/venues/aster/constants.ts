import { DAY_MS, Network } from "../../core/model"
import { AsterAgentKind } from "./enums"
import type { AsterWithdrawalChain } from "./types"

/** The chain id in the EIP-712 domain of the agent's signed requests, per network. */
const SIGN_CHAIN_IDS: Record<Network, number> = { [Network.MAINNET]: 1666, [Network.TESTNET]: 714 }

/** The owner's EVM wallet signs an agent's approval on this chain id, on either network. */
const APPROVAL_CHAIN_ID = 56

const SIGN_DOMAIN = { name: "AsterSignTransaction", version: "1", verifyingContract: "0x0000000000000000000000000000000000000000" } as const

const MESSAGE_TYPES = { Message: [{ name: "msg", type: "string" }] } as const

/**
 * The trading agent's name in production, and on every sub-account, whose keys are its deployment's alone; another
 * deployment's agents on a Main take a name of their own (`agentName`).
 */
const AGENT_NAME = "leneutre"

/**
 * What each agent's name adds to the trading agent's: the withdrawal and conversion agents are agents of their own
 * beside it (HOSTED_SERVICE.md, tested 18 October 2026) and LaMarge's, whose names they never take, since Aster keeps
 * one agent per name on an account and an approval under a name replaces it.
 */
const AGENT_NAME_SUFFIXES: Record<AsterAgentKind, string> = {
  [AsterAgentKind.TRADING]: "",
  [AsterAgentKind.WITHDRAWAL]: "-withdraw",
  [AsterAgentKind.CONVERT]: "-convert",
}

/** An approval lasts this long; once Aster forgets the agent, the trader approves it again. */
const AGENT_TTL_MS = 180 * DAY_MS

const CONVERT_AGENT_NAME = `${AGENT_NAME}${AGENT_NAME_SUFFIXES[AsterAgentKind.CONVERT]}`

/**
 * What the owner signs to withdraw: an `Action` on the destination chain's id, its field names with their spaces, as
 * Aster's site and LaMarge sign it, here on Arbitrum's: lebroker withdrew USDC there on mainnet on 18 October 2026.
 */
const WITHDRAWAL_DOMAIN = {
  name: "Aster",
  version: "1",
  chainId: 42161,
  verifyingContract: "0x0000000000000000000000000000000000000000",
} as const

const WITHDRAWAL_TYPES = {
  Action: [
    { name: "type", type: "string" },
    { name: "destination", type: "address" },
    { name: "destination Chain", type: "string" },
    { name: "token", type: "string" },
    { name: "amount", type: "string" },
    { name: "fee", type: "string" },
    { name: "nonce", type: "uint256" },
    { name: "aster chain", type: "string" },
  ],
} as const

/** The withdrawal's fixed fields: its kind and Aster's own chain. */
const WITHDRAWAL_ACTION = { type: "Withdraw", asterChain: "Mainnet" } as const

/**
 * The chains Aster pays a withdrawal out on: the id the action's domain carries and the request's `chainId`, Aster's
 * name for it in the action, from its docs' `chainName` table, and the token it pays there: USDT on Ethereum, where a
 * futures account's USDT balance is what Aster lets out.
 */
const ARBITRUM_WITHDRAWAL: AsterWithdrawalChain = { chainId: 42161, name: "Arbitrum", token: "USDC" }
const ETHEREUM_WITHDRAWAL: AsterWithdrawalChain = { chainId: 1, name: "ETH", token: "USDT" }
const WITHDRAWAL_CHAINS: readonly AsterWithdrawalChain[] = [ARBITRUM_WITHDRAWAL, ETHEREUM_WITHDRAWAL]

/**
 * Where Aster pays a LaMarge move's withdrawal out, to the owner's own wallet: USDT on BSC, which LaMarge's bridge then
 * leaves from. lebroker's own withdrawals use `WITHDRAWAL_CHAINS`.
 */
const BSC_WITHDRAWAL: AsterWithdrawalChain = { chainId: 56, name: "BSC", token: "USDT" }

/** Every chain Aster pays a withdrawal out on, as an owner signs one: lebroker's own and LaMarge's. */
const PAYOUT_CHAINS: readonly AsterWithdrawalChain[] = [BSC_WITHDRAWAL, ...WITHDRAWAL_CHAINS]

/**
 * The most an Aster withdrawal's fee may be, in USDC: Aster's quote, 0.51 announced and about 1 taken on 18 October
 * 2026, and a margin. The signer reads no venue, so the quote can't be read live; a host asking more would pay
 * Aster the account's funds.
 */
const MAX_WITHDRAWAL_FEE = 2

/** An amount as Aster's requests write it: decimal digits, a fraction after a point. */
const DECIMAL_AMOUNT = /^\d+(\.\d+)?$/

/**
 * The envelope Aster relays an owner's withdrawal in, as LaMarge's SDK writes it for the account to sign after the
 * withdrawal itself: these fields, each once, in this order.
 */
const WITHDRAWAL_ENVELOPE_PARAMS: readonly string[] = [
  "chainId",
  "asset",
  "amount",
  "fee",
  "receiver",
  "userNonce",
  "userSignature",
  "signatureChainId",
  "nonce",
  "user",
  "signer",
]

/** Collateral moves between spot and futures in the futures' margin asset. */
const MARGIN_ASSET = "USDT"

export {
  AGENT_NAME,
  AGENT_TTL_MS,
  APPROVAL_CHAIN_ID,
  ARBITRUM_WITHDRAWAL,
  BSC_WITHDRAWAL,
  CONVERT_AGENT_NAME,
  DECIMAL_AMOUNT,
  ETHEREUM_WITHDRAWAL,
  MAX_WITHDRAWAL_FEE,
  PAYOUT_CHAINS,
  WITHDRAWAL_CHAINS,
  WITHDRAWAL_ENVELOPE_PARAMS,
  MARGIN_ASSET,
  MESSAGE_TYPES,
  SIGN_CHAIN_IDS,
  SIGN_DOMAIN,
  WITHDRAWAL_ACTION,
  WITHDRAWAL_DOMAIN,
  WITHDRAWAL_TYPES,
  AGENT_NAME_SUFFIXES,
}
