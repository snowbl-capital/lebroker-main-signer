import type { RelayBridge } from "../../types"
import type { LighterBridgeProps } from "../types"
import orders from "./relay-orders.json"

/** Main's own Lighter account, by the index LaMarge names it with. */
const LIGHTER_ACCOUNT = 714
/** The payer Relay's saved orders name. */
const PAYER = "0x000000000000000000000000000000000000dEaD"
const HYPERCORE = orders.cases.hyperliquid_to_arbitrum

/**
 * A move of 100 USDC for at least 90 from HyperCore into Lighter account `recipient`, bridged whole: the saved HyperCore
 * order, delivering natively to that account, refunded on HyperCore (to `refundTo` when given) and, as Relay's orders into
 * Lighter are, on Lighter to that account.
 */
function lighterBridge({ recipient = LIGHTER_ACCOUNT, refundTo }: LighterBridgeProps = {}): RelayBridge {
  const payment = { recipient: String(recipient), currency: "0", minimumAmount: "97978139", expectedAmount: "99977692" }
  const inputs = HYPERCORE.order.inputs.map(input => ({
    ...input,
    refunds: input.refunds.flatMap(refund =>
      refund.chainId === "hyperliquid"
        ? [
            refundTo === undefined ? refund : { ...refund, recipient: refundTo },
            { ...refund, chainId: "lighter", recipient: String(recipient), currency: "0", extraData: "0x" },
          ]
        : [],
    ),
  }))
  return {
    terms: {
      from: { venue: "hyperliquid" },
      to: { venue: "lighter" },
      amount_in: "100000000",
      min_out: "90000000",
      payer: PAYER,
      recipient: String(recipient),
    },
    amountIn: "100000000",
    order: { ...HYPERCORE.order, inputs, output: { ...HYPERCORE.order.output, chainId: "lighter", extraData: "0x", payments: [payment] } },
  }
}

export { LIGHTER_ACCOUNT, lighterBridge }
