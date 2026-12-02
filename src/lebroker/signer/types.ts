import type { Address } from "viem"
import type { z } from "zod"
import type { Refusal, SignRequestKind } from "./enums"
import type { laMargeTake, recipientApproval, relayBridge, signRequest, withdrawalAuthorization } from "./schema"

/** A Polymarket command as it travels: JSON, with its absent fields dropped. */
type OpWire = boolean | number | string | OpWire[]

type SignRequest = z.output<typeof signRequest>

type TypedDataRequest = Extract<SignRequest, { kind: SignRequestKind.TYPED_DATA }>

/** A LaMarge take as a sub-account's payment request carries it. */
type LaMargeTake = z.infer<typeof laMargeTake>

/** Main's address-book entry approving a transfer's recipient, as a request carries it. */
type RecipientApproval = z.infer<typeof recipientApproval>

/** The Relay bridge of a LaMarge move a request signs or sends for, as the request carries it. */
type RelayBridge = z.infer<typeof relayBridge>

type HyperliquidL1Request = Extract<SignRequest, { kind: SignRequestKind.HYPERLIQUID_L1 }>

type PersonalMessageRequest = Extract<SignRequest, { kind: SignRequestKind.PERSONAL_MESSAGE }>

type ChainTransferRequest = Extract<SignRequest, { kind: SignRequestKind.CHAIN_TRANSFER }>

type PolymarketOpRequest = Extract<SignRequest, { kind: SignRequestKind.POLYMARKET_OP }>

type ContractCallRequest = Extract<SignRequest, { kind: SignRequestKind.CONTRACT_CALL }>

type GmxRelayRequest = Extract<SignRequest, { kind: SignRequestKind.GMX_RELAY }>

type GmxPermitRequest = Extract<SignRequest, { kind: SignRequestKind.GMX_PERMIT }>

type PolicyDecision = { allowed: true } | { allowed: false; refusal: Refusal }

/** Main's authorization of a withdrawal from a sub-account, as a request carries it. */
type WithdrawalAuthorization = z.infer<typeof withdrawalAuthorization>

/**
 * The withdrawal Main authorized for the signing key's own account, once the service recovered Main's signature of it,
 * never the host's word: a wallet delivery to `recipient`, on `chainId`, of `token`, paying at most `maxAmount` in that
 * token's base units.
 */
type ProvenWithdrawal = { recipient: Address; chainId: number; token: Address; maxAmount: bigint }

export type {
  ChainTransferRequest,
  ContractCallRequest,
  GmxPermitRequest,
  GmxRelayRequest,
  HyperliquidL1Request,
  LaMargeTake,
  OpWire,
  PersonalMessageRequest,
  PolicyDecision,
  PolymarketOpRequest,
  ProvenWithdrawal,
  RecipientApproval,
  RelayBridge,
  SignRequest,
  TypedDataRequest,
  WithdrawalAuthorization,
}
