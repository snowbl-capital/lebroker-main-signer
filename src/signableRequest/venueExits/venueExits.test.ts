import { describe, expect, test } from "bun:test"
import {
  asterWithdrawal,
  asterWithdrawalEnvelope,
  bridgeLighterTransfer,
  ENVIRONMENT_SLOTS,
  transferMessage,
  type Typed,
} from "@lamarge/sdk/protocol"
import { SignatureRequestKind, SignaturePayloadKind, signaturePayload } from "../../lebroker/accounts/model"
import { VenueId } from "../../lebroker/core/model"
import orders from "../../lebroker/signer/relayPolicy/fixtures/relay-orders.json"
import { RelayAction, SignableRefusal, SignSummaryText } from "../enums"
import { signableRequest } from "../signableRequest"
import { ASKED_AT, MAIN, requestOf } from "../testing/fixtures"
import type { SignableRequestProps } from "../types"
import type { BscWithdrawalProps, EnvelopeOfProps, MessageAskProps } from "./types"

/** The payer Relay's saved orders name: Main here. */
const PAYER = "0x000000000000000000000000000000000000dEaD"
const STRANGER = "0x9999999999999999999999999999999999999999"
const NOW = 1_760_000_000_000
const LAMARGE_DEV = { appOrigin: "https://app.dev.lamarge.trade" }

function refusalOf({ request, ...props }: SignableRequestProps): string | null {
  const read = signableRequest({ ...props, request })
  return read.ok ? null : read.refusal
}

describe("Main's bridge out of its Lighter account", () => {
  const recorded = orders.cases.lighter_to_hyperliquid
  // LaMarge's recorded order refunds on Lighter to account 3, Main's: the account the transfer leaves from.
  const account = 3
  const apiKey = ENVIRONMENT_SLOTS.production.lighterKeyIndex
  const bridge = {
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
  const transfer = (key: number) => transferMessage(bridgeLighterTransfer(recorded.order_id, account, key, 7, 100_000_000n, 0n))

  /** Main's wallet asked Lighter's owner message for a LaMarge move, its payload read as the service's list is. */
  function messageAsk({ message, bridge: paid }: MessageAskProps): SignableRequestProps {
    const props = requestOf({ kind: SignatureRequestKind.LAMARGE_MOVE, venue: VenueId.LIGHTER, message, askedAt: NOW, now: NOW })
    const payload = signaturePayload.parse({ ...props.request.payload, bridge: paid })
    return { ...props, user: { ...props.user, address: PAYER }, request: { ...props.request, payload } }
  }

  test("its transfer to Relay's account is signed as LaMarge's SDK rebuilds it, the bridge kept on the message", () => {
    const signed = signableRequest(messageAsk({ message: transfer(apiKey), bridge }))
    expect(signed.ok && signed.summary.action).toBe(RelayAction.LIGHTER)
  })

  test("through another deployment's key, for a move paying a stranger, or without its bridge, it's refused", () => {
    expect(refusalOf(messageAsk({ message: transfer(apiKey + 1), bridge }))).toBe(SignableRefusal.RELAY_BRIDGE)
    const stranger = { ...bridge, terms: { ...bridge.terms, recipient: STRANGER } }
    expect(refusalOf(messageAsk({ message: transfer(apiKey), bridge: stranger }))).toBe(SignableRefusal.RELAY_BRIDGE)
    // Without its bridge, it reads as a take paid inside Lighter, which it names none of.
    expect(refusalOf(messageAsk({ message: transfer(apiKey), bridge: undefined }))).toBe(SignableRefusal.NO_TAKE)
  })

  test("is held to the key of the deployment the request is for", () => {
    const dev = messageAsk({ message: transfer(apiKey), bridge })
    const payload = dev.request.payload
    if (payload.kind !== SignaturePayloadKind.PERSONAL_MESSAGE) {
      throw new Error("not a message")
    }
    const forDev = { ...dev, request: { ...dev.request, payload: { ...payload, lamarge: LAMARGE_DEV } } }
    expect(refusalOf(forDev)).toBe(SignableRefusal.RELAY_BRIDGE)
    const devKey = transfer(ENVIRONMENT_SLOTS.development.lighterKeyIndex)
    expect(
      refusalOf({ ...forDev, request: { ...forDev.request, payload: { ...payload, message: devKey, lamarge: LAMARGE_DEV } } }),
    ).toBeNull()
  })
})

describe("Main's move withdrawal out of Aster to its own wallet on BSC", () => {
  const signature = `0x${"11".repeat(64)}1b`
  const nonce = String(ASKED_AT * 1000)

  /**
   * A move's withdrawal of 10 USDT out of `account`'s Aster margin to its own wallet on BSC, Aster's fee of 0.11 USDT on
   * top, both in USDT's 18 decimals there, as LaMarge's SDK prepares it.
   */
  function bscWithdrawal({ account }: BscWithdrawalProps): Typed {
    return asterWithdrawal({ account, chainId: 56, amount: 10n * 10n ** 18n, fee: 11n * 10n ** 16n, nonce })
  }

  /** Main's wallet asked the envelope of `typed`, its message's fee changed where a case says. */
  function envelopeOf({ typed, fee }: EnvelopeOfProps): SignableRequestProps {
    const envelope = asterWithdrawalEnvelope(typed, signature, nonce)
    const msg = String(envelope.message.msg)
    const message = fee === undefined ? envelope.message : { ...envelope.message, msg: msg.replace("&fee=0.11&", `&fee=${fee}&`) }
    return requestOf({ kind: SignatureRequestKind.LAMARGE_MOVE, typedData: { ...envelope, message } })
  }

  test("the envelope Aster relays it in is signed to Main's own address, its amount shown", () => {
    const signed = signableRequest(envelopeOf({ typed: bscWithdrawal({ account: MAIN }) }))
    expect(signed.ok && signed.summary.action).toBe(SignSummaryText.LAMARGE_ASTER_ENVELOPE)
    expect(signed.ok && signed.summary.lines).toEqual([{ label: "Amount", value: "10.11" }])
  })

  test("an envelope paying another, or past Aster's fee cap, is refused", () => {
    expect(refusalOf(envelopeOf({ typed: bscWithdrawal({ account: STRANGER }) }))).toStartWith(SignableRefusal.LAMARGE_CHECK)
    expect(refusalOf(envelopeOf({ typed: bscWithdrawal({ account: MAIN }), fee: "2.000001" }))).toStartWith(SignableRefusal.LAMARGE_CHECK)
  })
})
