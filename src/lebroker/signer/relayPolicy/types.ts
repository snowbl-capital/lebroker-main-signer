import type { BridgeExpectation, Typed } from "@lamarge/sdk/protocol"
import type { Hex } from "viem"
import type { ProvenVenueDeposit } from "../lamargePolicy/types"
import type { ContractCallRequest, RelayBridge, TypedDataRequest, SignRequest } from "../types"
import type { SourceDex } from "./enums"
import type orders from "./fixtures/relay-orders.json"

/**
 * A request's bridge; the address paying it, the key's own; a Bybit or Binance deposit address Main signed for the payer's
 * account and its chain, once proven, none otherwise; and the time, in milliseconds since 1970.
 */
type CheckBridgeProps = {
  bridge: RelayBridge | undefined
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
  /** Out of Lighter, the account the transfer leaves from, which the order may refund on Lighter alone. */
  payerAccount?: string | undefined
} & LighterOwnersProps

/**
 * The owner of each Lighter account the signing side read from Lighter itself, by index: Main's browser, and the signer
 * for a sub-account's key, each read the one a bridge pays; none where nothing was read, and a bridge into a Lighter
 * account is then refused.
 */
type LighterOwnersProps = { lighterOwners?: ReadonlyMap<number, string> | undefined }

/** A bridge the signer checked: its order's id, and what the order must do. */
type CheckedBridge = { orderId: Hex; expect: BridgeExpectation }

/**
 * A move's terms, the address paying them, a Bybit or Binance deposit address Main signed for its account, once proven, and
 * Relay's order, whose refunds a Bybit delivery must not pay there.
 */
type BridgeRecipientProps = {
  terms: RelayBridge["terms"]
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  order: unknown
} & LighterOwnersProps

/** The Lighter account a move delivers to, by its index as LaMarge names it, and the address that must own it. */
type OwnLighterAccountProps = { recipient: string; payer: string } & LighterOwnersProps

/** A move's recipient, as LaMarge writes it: an address, or a Lighter account's index. */
type LighterAccountIndexProps = { recipient: string }

/** A bridge a signing side is asked for, as the service sent it beside the request, not yet read. */
type BridgeLighterAccountProps = { bridge: unknown }

/** Where a refund to a bridge's recipient reaches it as the delivery does: on Relay's `chain`, in `currency` if named. */
type CreditedRefund = { chain: string; currency?: string }

/** A refund of Relay's order as read, and where its recipient is credited as by the delivery. */
type CreditedRefundProps = { refund: Record<string, unknown>; credited: CreditedRefund | undefined }

/** Relay's order, as the request carries it, and an address it must not refund but where it's `credited`. */
type RefundsToProps = { order: unknown; recipient: string; credited: CreditedRefund | undefined }

/** A bridge's origin. */
type BridgeCeilingProps = { from: BridgeExpectation["from"] }

/** A typed request for a bridge: its nonce mapping or its `SendAsset`. */
type RelayTypedProps = {
  request: TypedDataRequest
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
} & LighterOwnersProps

/** A contract call for a bridge: its `approve` of Relay's depository or its deposit into it, on its chain. */
type RelayCallProps = {
  request: Pick<ContractCallRequest, "chainId" | "to" | "data" | "bridge">
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
} & LighterOwnersProps

/** A typed request and the typed data it must be, byte for byte once hashed. */
type SameTypedProps = { request: TypedDataRequest; expected: Typed }

/** A typed request, its bridge checked, and what it must be once its nonce is read. */
type RelaySignedProps = RelayTypedProps & { expected: ExpectedTyped }

/** The typed data a bridge's payer signs, from its checked bridge and the nonce the request names. */
type ExpectedTyped = (props: ExpectedTypedProps) => Typed

type ExpectedTypedProps = { checked: CheckedBridge; payer: string; nonce: bigint }

/**
 * A bridge's typed data Main's wallet is asked, as the service sent it beside the request; Main's address, the payer;
 * a Bybit or Binance deposit address Main signed, as its wallet recovered it, none otherwise; and the time, in ms since 1970.
 */
type MainRelayTypedProps = {
  typedData: object
  bridge: unknown
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
} & LighterOwnersProps

/** A bridge's transaction Main's wallet is asked to send, its chain, contract and calldata; otherwise as typed data. */
type MainRelayCallProps = {
  transaction: { chainId: number; to: Hex; data: Hex }
  bridge: unknown
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
} & LighterOwnersProps

/**
 * Lighter's owner message for a bridge out of Lighter, the bridge it pays, and the index of LaMarge's Lighter key the
 * signing side pins; otherwise as a bridge's typed request.
 */
type RelayLighterProps = {
  message: string
  bridge: RelayBridge | undefined
  payer: string
  venueDeposit: ProvenVenueDeposit | undefined
  now: number
  apiKey: number
} & LighterOwnersProps

/** Lighter's owner message Main's wallet is asked for a bridge out of Lighter, the bridge as the service sent it. */
type MainRelayMessageProps = Omit<RelayLighterProps, "bridge"> & { bridge: unknown }

type TypedProps = { typed: object; bridge: RelayBridge }

type CallProps = { to: string; data: string; bridge: RelayBridge }

type CheckProps = { request: SignRequest; venueDeposit?: ProvenVenueDeposit } & LighterOwnersProps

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

/** In tests: what a case changes of the transfer a bridge out of Lighter asks. */
type LighterTransferProps = { from?: number; key?: number; amount?: bigint; fee?: bigint; to?: number }

/** In tests: Lighter's owner message of a bridge out of Lighter, and the bridge it pays. */
type LighterMessageProps = { text: string; bridge?: RelayBridge }

export type {
  AccountBridgeProps,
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
  LighterMessageProps,
  LighterTransferProps,
  LighterOwnersProps,
  MainCallProps,
  MainRelayCallProps,
  MainRelayMessageProps,
  MainRelayTypedProps,
  MainTypedProps,
  OwnLighterAccountProps,
  CreditedRefund,
  CreditedRefundProps,
  RefundsToProps,
  RelayCallProps,
  RelayLighterProps,
  RelaySignedProps,
  RelayTypedProps,
  SameTypedProps,
  TypedProps,
}
