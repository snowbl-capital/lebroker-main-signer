import { describe, expect, test } from "bun:test"
import { bridgeLighterTransfer, ENVIRONMENT_SLOTS, transferMessage } from "@lamarge/sdk/protocol"
import { Refusal } from "../enums"
import type { PolicyDecision, RelayBridge } from "../types"
import orders from "./fixtures/relay-orders.json"
import { BridgeProvider } from "./enums"
import { mainRelayMessage } from "./relayPolicy"
import type { LighterMessageProps, LighterTransferProps } from "./types"

/** The payer Relay's saved orders name: Main here. */
const PAYER = "0x000000000000000000000000000000000000dEaD"
const NOW = 1_760_000_000_000
const ALLOWED: PolicyDecision = { allowed: true }
const NOT_ALLOWED: PolicyDecision = { allowed: false, refusal: Refusal.RELAY_BRIDGE_NOT_ALLOWED }
/** Another's Lighter account, by its index. */
const OTHER_LIGHTER_ACCOUNT = 715

describe("a bridge out of Main's Lighter account", () => {
  const recorded = orders.cases.lighter_to_hyperliquid
  // LaMarge's recorded order refunds on Lighter to account 3, the payer's: the account the transfer leaves from.
  const account = 3
  const apiKey = ENVIRONMENT_SLOTS.production.lighterKeyIndex
  const bridge: RelayBridge = {
    terms: {
      from: { venue: "lighter" },
      to: { venue: "hyperliquid" },
      amount_in: "100000000",
      min_out: "97000000",
      payer: PAYER,
      recipient: PAYER,
    },
    amountIn: "100000000",
    order: recorded.order,
  }

  /** Lighter's owner message of the transfer the bridge asks, as LaMarge's SDK writes it, with what a case changes. */
  function transfer({ from = account, key = apiKey, amount = 100_000_000n, fee = 0n, to }: LighterTransferProps): string {
    const asked = bridgeLighterTransfer(recorded.order_id, from, key, 7, amount, fee)
    return transferMessage(to === undefined ? asked : { ...asked, to })
  }

  /** Main's wallet asked the message, the bridge as the service sent it. */
  function check({ text, bridge: paid = bridge }: LighterMessageProps): PolicyDecision {
    return mainRelayMessage({ message: text, bridge: paid, payer: PAYER, venueDeposit: undefined, now: NOW, apiKey })
  }

  test("its transfer is signed exactly as LaMarge's SDK rebuilds it: the part to Relay's account, the order's id its memo", () => {
    expect(check({ text: transfer({}) })).toEqual(ALLOWED)
  })

  test("from an account the order doesn't refund, to another account, through another key or for another amount, it's refused", () => {
    expect(check({ text: transfer({ from: account + 1 }) })).toEqual(NOT_ALLOWED)
    expect(check({ text: transfer({ to: OTHER_LIGHTER_ACCOUNT }) })).toEqual(NOT_ALLOWED)
    expect(check({ text: transfer({ key: apiKey + 1 }) })).toEqual(NOT_ALLOWED)
    expect(check({ text: transfer({ amount: 99_000_000n }) })).toEqual(NOT_ALLOWED)
  })

  test("Lighter's fee is the one the bridge names, and never past Lighter's cap", () => {
    expect(check({ text: transfer({ fee: 1n }) })).toEqual(NOT_ALLOWED)
    expect(check({ text: transfer({ fee: 1n }), bridge: { ...bridge, originFee: "1" } })).toEqual(ALLOWED)
    const overCap = { ...bridge, originFee: "1000001" }
    expect(check({ text: transfer({ fee: 1_000_001n }), bridge: overCap })).toEqual(NOT_ALLOWED)
  })

  test("a bridge naming Circle's CCTP, or no bridge at all, is refused", () => {
    expect(check({ text: transfer({}), bridge: { ...bridge, provider: BridgeProvider.CCTP_FAST } })).toEqual(NOT_ALLOWED)
    expect(check({ text: transfer({}), bridge: { ...bridge, provider: BridgeProvider.RELAY } })).toEqual(ALLOWED)
    expect(mainRelayMessage({ message: transfer({}), bridge: undefined, payer: PAYER, venueDeposit: undefined, now: NOW, apiKey })).toEqual(
      NOT_ALLOWED,
    )
  })
})
