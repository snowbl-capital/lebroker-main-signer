import type { Address, Hex } from "viem"

/**
 * GMX's `RelayParams` (gmx-synthetics `IRelayUtils.sol`), as its API prepares them, integers as decimal strings: the
 * typed data's message signs only their hash, so they travel whole for the signer to hash.
 */
type GmxRelayParams = {
  oracleParams: { tokens: Address[]; providers: Address[]; data: Hex[] }
  externalCalls: {
    sendTokens: Address[]
    sendAmounts: string[]
    externalCallTargets: Address[]
    externalCallDataList: Hex[]
    refundTokens: Address[]
    refundReceivers: Address[]
  }
  tokenPermits: {
    owner: Address
    spender: Address
    value: string
    deadline: string
    v: number
    r: Hex
    s: Hex
    token: Address
  }[]
  fee: { feeToken: Address; feeAmount: string; feeSwapPath: Address[] }
  userNonce: string
  deadline: string
  desChainId: string
  /** The hash of an ERC-6492 signature's wrapper: zero for a key's plain signature. */
  eip6492SignatureWrapperHash: Hex
}

export type { GmxRelayParams }
