import { describe, expect, test } from "bun:test"
import { bridgeAuthorization, bridgeSendAsset, relayOrderId } from "@lamarge/sdk/protocol"
import { isHex, type Hex } from "viem"
import { SignatureRequestKind, SignaturePayloadKind } from "../lebroker/accounts/model"
import { SourceDex } from "../lebroker/signer/relayPolicy/relayPolicy"
import { ChainId, VenueId } from "../lebroker/core/model"
import { LIGHTER_ACCOUNT, lighterBridge } from "../lebroker/signer/relayPolicy/fixtures/lighterBridge"
import orders from "../lebroker/signer/relayPolicy/fixtures/relay-orders.json"
import { RelayAction, SignableRefusal } from "./enums"
import { signableRequest } from "./signableRequest"
import { requestOf } from "./testing/fixtures"
import type { SignableRequestProps, HypercoreBridgeProps, TypedAskProps, CallAskProps, HexTextProps } from "./types"

/** The payer Relay's saved orders name: Main here. */
const PAYER = "0x000000000000000000000000000000000000dEaD"
const STRANGER = "0x9999999999999999999999999999999999999999"
const BYBIT_DEPOSIT = "0x5555555555555555555555555555555555555555"
const ARBITRUM = 42161
const ARBITRUM_USDC = "0xaf88d065e77c8cc2239327c5edb3a432268e5831"
const DEPOSITORY = "0x4cd00e387622c35bddb9b4c962c136462338bc31"
const NOW = 1_760_000_000_000
const HYPERCORE = orders.cases.hyperliquid_to_arbitrum
const WALLET = orders.cases.arbitrum_to_hyperliquid
const NONCE = BigInt(NOW)

/** Hex text from the saved orders, read as such. */
function hex({ text }: HexTextProps): Hex {
  if (!isHex(text)) {
    throw new Error(`not hex: ${text}`)
  }
  return text
}

/** A move of 100 USDC for at least 90 from Main's HyperCore account to `recipient` on Arbitrum, bridged whole. */
function hypercoreBridge({ recipient = PAYER, order = HYPERCORE.order }: HypercoreBridgeProps = {}) {
  return {
    terms: {
      from: { venue: "hyperliquid" },
      to: { venue: "wallet", chain_id: ARBITRUM, token: ARBITRUM_USDC },
      amount_in: "100000000",
      min_out: "90000000",
      payer: PAYER,
      recipient,
    },
    amountIn: "100000000",
    order,
  }
}

/** A move of 100 USDC for at least 90 from Main's Arbitrum USDC to its Hyperliquid account, bridged whole. */
function walletBridge() {
  return {
    terms: {
      from: { venue: "wallet", chain_id: ARBITRUM, token: ARBITRUM_USDC },
      to: { venue: "hyperliquid" },
      amount_in: "100000000",
      min_out: "90000000",
      payer: PAYER,
      recipient: PAYER,
    },
    amountIn: "100000000",
    order: WALLET.order,
  }
}

/**
 * Main's wallet asked a bridge's typed data for a LaMarge move, Main's Bybit deposit address read when given, on the
 * chain Main signed it for (`depositChainId`, Arbitrum unless said).
 */
function typedAsk({ typedData, bridge, deposit, depositChainId = ChainId.ARBITRUM }: TypedAskProps): SignableRequestProps {
  const props = requestOf({
    kind: SignatureRequestKind.LAMARGE_MOVE,
    venue: VenueId.HYPERLIQUID,
    typedData,
    askedAt: NOW,
    now: NOW,
    ...(deposit === undefined ? {} : { depositAddress: { venue: VenueId.BYBIT, address: deposit, chainId: depositChainId } }),
  })
  const payload = props.request.payload
  if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
    throw new Error("not typed data")
  }
  return {
    ...props,
    user: { ...props.user, address: PAYER },
    request: { ...props.request, payload: { ...payload, bridge } },
  }
}

/** Main's wallet asked to send a bridge's transaction for a LaMarge move. */
function callAsk({ to, data, bridge }: CallAskProps): SignableRequestProps {
  const props = requestOf({ kind: SignatureRequestKind.LAMARGE_MOVE, message: "transaction", askedAt: NOW, now: NOW })
  return {
    ...props,
    user: { ...props.user, address: PAYER },
    request: {
      ...props.request,
      payload: { kind: SignaturePayloadKind.TRANSACTION, transaction: { chainId: ARBITRUM, to, data }, bridge },
    },
  }
}

function refusalOf({ request, ...props }: SignableRequestProps): string | null {
  const read = signableRequest({ ...props, request })
  return read.ok ? null : read.refusal
}

describe("Main's HyperCore bridge of a LaMarge move", () => {
  test("its nonce mapping and its send are signed as LaMarge's SDK rebuilds them, the move shown", () => {
    const mapping = signableRequest(
      typedAsk({ typedData: bridgeAuthorization(hex({ text: HYPERCORE.order_id }), PAYER, NONCE), bridge: hypercoreBridge() }),
    )
    expect(mapping.ok && mapping.summary.action).toBe(RelayAction.MAPPING)
    const send = signableRequest(typedAsk({ typedData: bridgeSendAsset(100_000_000n, NONCE, SourceDex.PERPS), bridge: hypercoreBridge() }))
    expect(send.ok && send.summary.action).toBe(RelayAction.SEND)
  })

  test("a mapping for another order, or a move paying a stranger, is refused", () => {
    const other = `0x${"11".repeat(32)}` as const
    expect(refusalOf(typedAsk({ typedData: bridgeAuthorization(other, PAYER, NONCE), bridge: hypercoreBridge() }))).toBe(
      SignableRefusal.RELAY_BRIDGE,
    )
    const send = bridgeSendAsset(100_000_000n, NONCE, SourceDex.PERPS)
    expect(refusalOf(typedAsk({ typedData: send, bridge: hypercoreBridge({ recipient: STRANGER }) }))).toBe(SignableRefusal.RELAY_BRIDGE)
  })

  test("into Bybit, only with Main's own deposit address read by the browser", () => {
    const send = bridgeSendAsset(100_000_000n, NONCE, SourceDex.PERPS)
    const paid = HYPERCORE.order.output.payments.map(payment => ({ ...payment, recipient: BYBIT_DEPOSIT }))
    const order = { ...HYPERCORE.order, output: { ...HYPERCORE.order.output, payments: paid } }
    const bybit = hypercoreBridge({ recipient: BYBIT_DEPOSIT, order })
    expect(refusalOf(typedAsk({ typedData: send, bridge: bybit }))).toBe(SignableRefusal.RELAY_BRIDGE)
    expect(refusalOf(typedAsk({ typedData: send, bridge: bybit, deposit: BYBIT_DEPOSIT }))).toBeNull()
    expect(refusalOf(typedAsk({ typedData: send, bridge: bybit, deposit: STRANGER }))).toBe(SignableRefusal.RELAY_BRIDGE)
    // The same address, read as signed on another chain than the bridge pays it on: refused.
    expect(refusalOf(typedAsk({ typedData: send, bridge: bybit, deposit: BYBIT_DEPOSIT, depositChainId: ChainId.BSC }))).toBe(
      SignableRefusal.RELAY_BRIDGE,
    )
  })
})

describe("Main's HyperCore bridge into its Polymarket account, from its unified account's spot", () => {
  // LaMarge's recorded order: Relay's router credits the whole output to Main's Polymarket account through RelayCredit.
  const recorded = orders.cases.hyperliquid_to_polymarket
  const bridge = {
    terms: {
      from: { venue: "hyperliquid" },
      to: { venue: "polymarket" },
      amount_in: "100000000",
      min_out: "95000000",
      payer: PAYER,
      recipient: PAYER,
    },
    amountIn: "100000000",
    sourceDex: SourceDex.SPOT,
    order: recorded.order,
  }

  test("its nonce mapping and its spot send are signed, the move shown", () => {
    const mapping = signableRequest(typedAsk({ typedData: bridgeAuthorization(hex({ text: recorded.order_id }), PAYER, NONCE), bridge }))
    expect(mapping.ok && mapping.summary.action).toBe(RelayAction.MAPPING)
    const send = signableRequest(typedAsk({ typedData: bridgeSendAsset(100_000_000n, NONCE, SourceDex.SPOT), bridge }))
    expect(send.ok && send.summary.action).toBe(RelayAction.SEND)
  })

  test("a send from its perps, which the bridge doesn't name, is refused", () => {
    const perps = bridgeSendAsset(100_000_000n, NONCE, SourceDex.PERPS)
    expect(refusalOf(typedAsk({ typedData: perps, bridge }))).toBe(SignableRefusal.RELAY_BRIDGE)
  })
})

describe("Main's HyperCore bridge into its own Lighter account", () => {
  const bridge = lighterBridge()
  const mapping = bridgeAuthorization(relayOrderId(bridge.order), PAYER, NONCE)

  test("is signed once the browser read from Lighter that Main owns the account it pays", () => {
    const ask = typedAsk({ typedData: mapping, bridge })
    expect(refusalOf({ ...ask, lighterAccounts: new Map([[LIGHTER_ACCOUNT, PAYER]]) })).toBeNull()
  })

  test("is refused while that account's owner is unread, or is someone else", () => {
    const ask = typedAsk({ typedData: mapping, bridge })
    expect(refusalOf(ask)).toBe(SignableRefusal.RELAY_BRIDGE)
    expect(refusalOf({ ...ask, lighterAccounts: new Map([[LIGHTER_ACCOUNT, STRANGER]]) })).toBe(SignableRefusal.RELAY_BRIDGE)
  })
})

describe("Main's wallet bridge of a LaMarge move", () => {
  test("its approve and its deposit are sent exactly as Relay's order asks, and nothing else", () => {
    expect(refusalOf(callAsk({ to: ARBITRUM_USDC, data: hex({ text: WALLET.approve }), bridge: walletBridge() }))).toBeNull()
    expect(refusalOf(callAsk({ to: DEPOSITORY, data: hex({ text: WALLET.deposit }), bridge: walletBridge() }))).toBeNull()
    const more = hex({ text: WALLET.approve.replace("05f5e100", "05f5e101") })
    expect(refusalOf(callAsk({ to: ARBITRUM_USDC, data: more, bridge: walletBridge() }))).toBe(SignableRefusal.RELAY_BRIDGE)
    expect(refusalOf(callAsk({ to: STRANGER, data: hex({ text: WALLET.deposit }), bridge: walletBridge() }))).toBe(
      SignableRefusal.RELAY_BRIDGE,
    )
  })
})
