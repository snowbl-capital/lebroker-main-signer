import type { BridgeExpectation, Typed } from "@lamarge/sdk/protocol"
import type { Hex } from "viem"
import type { ProvenBybitDeposit } from "../lamargePolicy/types"
import type { ContractCallRequest, ProvenWithdrawal, RelayBridge, TypedDataRequest, SignRequest } from "../types"
import type { SourceDex } from "./enums"
import type orders from "./fixtures/relay-orders.json"

/**
 * A request's bridge; the address paying it, the key's own; the Bybit deposit address Main signed for the payer's
 * account and its chain, once proven, none otherwise; and the time, in milliseconds since 1970.
 */
type CheckBridgeProps = {
  bridge: RelayBridge | undefined
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  now: number
} & LighterOwnersProps &
  WithdrawalProps

/**
 * The withdrawal Main authorized for the payer's own account, as the signing side recovered it, whose recipient a bridge
 * may deliver to; none where none was proven.
 */
type WithdrawalProps = { withdrawal?: ProvenWithdrawal | undefined }

/**
 * The owner of each Lighter account the signing side read from Lighter itself, by index: Main's browser reads the one a
 * bridge pays; none where nothing was read, and a bridge into a Lighter account is then refused.
 */
type LighterOwnersProps = { lighterOwners?: ReadonlyMap<number, string> | undefined }

/** A bridge the signer checked: its order's id, and what the order must do. */
type CheckedBridge = { orderId: Hex; expect: BridgeExpectation }

/**
 * A move's terms, the address paying them, the Bybit deposit address Main signed for its account, once proven, and
 * Relay's order, whose refunds a Bybit delivery must not pay there.
 */
type BridgeRecipientProps = {
  terms: RelayBridge["terms"]
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  order: unknown
} & LighterOwnersProps &
  WithdrawalProps

/** A move's terms, the withdrawal Main authorized for its payer, once proven, and Relay's order. */
type AuthorizedBridgeProps = { terms: RelayBridge["terms"]; withdrawal: ProvenWithdrawal | undefined; order: unknown }

/** The Lighter account a move delivers to, by its index as LaMarge names it, and the address that must own it. */
type OwnLighterAccountProps = { recipient: string; payer: string } & LighterOwnersProps

/** A move's recipient, as LaMarge writes it: an address, or a Lighter account's index. */
type LighterAccountIndexProps = { recipient: string }

/** A bridge Main is asked for, as the service sent it beside the request, not yet read. */
type BridgeLighterAccountProps = { bridge: unknown }

/** Relay's order, as the request carries it, and an address it must not refund. */
/** `creditedOn`: the Relay chain where a refund to `recipient` reaches it as a delivery does, left out of the check. */
type RefundsToProps = { order: unknown; recipient: string; creditedOn?: string }

/** A bridge's origin. */
type BridgeCeilingProps = { from: BridgeExpectation["from"] }

/** A typed request for a bridge: its nonce mapping or its `SendAsset`. */
type RelayTypedProps = {
  request: TypedDataRequest
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  now: number
} & LighterOwnersProps &
  WithdrawalProps

/** A contract call for a bridge: its `approve` of Relay's depository or its deposit into it, on its chain. */
type RelayCallProps = {
  request: Pick<ContractCallRequest, "chainId" | "to" | "data" | "bridge">
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  now: number
} & LighterOwnersProps &
  WithdrawalProps

/** A typed request and the typed data it must be, byte for byte once hashed. */
type SameTypedProps = { request: TypedDataRequest; expected: Typed }

/** A typed request, its bridge checked, and what it must be once its nonce is read. */
type RelaySignedProps = RelayTypedProps & { expected: ExpectedTyped }

/** The typed data a bridge's payer signs, from its checked bridge and the nonce the request names. */
type ExpectedTyped = (props: ExpectedTypedProps) => Typed

type ExpectedTypedProps = { checked: CheckedBridge; payer: string; nonce: bigint }

/**
 * A bridge's typed data Main's wallet is asked, as the service sent it beside the request; Main's address, the payer;
 * the Bybit deposit address Main signed, as its wallet recovered it, none otherwise; and the time, in ms since 1970.
 */
type MainRelayTypedProps = {
  typedData: object
  bridge: unknown
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  now: number
} & LighterOwnersProps

/** A bridge's transaction Main's wallet is asked to send, its chain, contract and calldata; otherwise as typed data. */
type MainRelayCallProps = {
  transaction: { chainId: number; to: Hex; data: Hex }
  bridge: unknown
  payer: string
  bybitDeposit: ProvenBybitDeposit | undefined
  now: number
} & LighterOwnersProps

type TypedProps = { typed: object; bridge: RelayBridge }

type CallProps = { to: string; data: string; bridge: RelayBridge }

type CheckProps = { request: SignRequest; bybitDeposit?: ProvenBybitDeposit; withdrawal?: ProvenWithdrawal }

type HypercoreBridgeProps = {
  recipient?: string
  minOut?: string
  amountIn?: string
  order?: (typeof orders)["cases"]["hyperliquid_to_arbitrum"]["order"]
  sourceDex?: SourceDex
}

/**
 * A HyperCore bridge into the payer's account on `venue`, paid by LaMarge's recorded order for it: the move's floor, in
 * the destination's units, and what a test changes.
 */
type AccountBridgeProps = {
  venue: string
  minOut: string
  order: RelayBridge["order"]
  recipient?: string
  sourceDex?: SourceDex
}

/** A bridge's transaction Main's wallet is asked to send, and the Lighter accounts' owners its browser read. */
type MainCallProps = { transaction: MainRelayCallProps["transaction"]; bridge: RelayBridge } & LighterOwnersProps

/** The Lighter account a test bridge delivers to, by its index. */
type LighterBridgeProps = { recipient?: number; refundTo?: string }

/** A bridge's typed data Main's wallet is asked, and the Lighter accounts' owners its browser read. */
type MainTypedProps = { typed: object; bridge: RelayBridge } & LighterOwnersProps

export type {
  AccountBridgeProps,
  AuthorizedBridgeProps,
  BridgeCeilingProps,
  BridgeLighterAccountProps,
  BridgeRecipientProps,
  CallProps,
  CheckBridgeProps,
  CheckedBridge,
  CheckProps,
  ExpectedTyped,
  ExpectedTypedProps,
  HypercoreBridgeProps,
  LighterAccountIndexProps,
  LighterBridgeProps,
  LighterOwnersProps,
  MainCallProps,
  MainRelayCallProps,
  MainRelayTypedProps,
  MainTypedProps,
  OwnLighterAccountProps,
  RefundsToProps,
  RelayCallProps,
  RelaySignedProps,
  RelayTypedProps,
  SameTypedProps,
  TypedProps,
  WithdrawalProps,
}
