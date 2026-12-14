import { afterEach, describe, expect, spyOn, test } from "bun:test"
import { ChainId, VenueId } from "../../../core/model"
import {
  DepositProofVenue,
  MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
  MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
  SUB_ACCOUNT_PROOF_DOMAIN,
} from "../../../signer/model"
import { getAddress } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { VenueDepositState } from "../../hooks/venueDeposit/useVenueDepositQuery/enums"
import { VenueDepositAddressError } from "./enums"
import { readVenueDeposit, venueDepositAddress } from "./venueDepositAddress"
import type { AnsweringProps, DepositBodyProps } from "./types"

const MAIN = "0x1111111111111111111111111111111111111111"
/** The session user and Main's account the executor's answers name, as `depositBody` signs them. */
const OWNER = { userId: "owner-1", accountId: "main-1" }
const DEPOSIT = getAddress("0x52c336060d171d2f27baa3d1d3b156fb4a79289c")

/**
 * The executor's answer for Main's deposit address on `venue`: `signer`'s signature of `DEPOSIT` for `main`, under that
 * venue's own type, on the chain the venue credits (Binance's BSC, Bybit's Arbitrum) unless `chainId` says another.
 */
async function depositBody({ venue, main, signer = main, state = VenueDepositState.SIGNED, chainId }: DepositBodyProps) {
  const on = chainId ?? (venue === DepositProofVenue.BINANCE ? ChainId.BSC : ChainId.ARBITRUM)
  const message = {
    owner: "owner-1",
    account: "main-1",
    main: main.address,
    depositAddress: DEPOSIT,
    chainId: BigInt(on),
    nonce: 7n,
    deadline: 1n,
  }
  const signature = await (venue === DepositProofVenue.BINANCE
    ? signer.signTypedData({
        domain: SUB_ACCOUNT_PROOF_DOMAIN,
        types: MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
        primaryType: "MainBinanceDepositAddress",
        message,
      })
    : signer.signTypedData({
        domain: SUB_ACCOUNT_PROOF_DOMAIN,
        types: MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
        primaryType: "MainBybitDepositAddress",
        message,
      }))
  return {
    deposit: {
      state,
      chainId: on,
      read: DEPOSIT,
      signed: { ...message, chainId: on, nonce: "7", deadline: "1", signature, signedAt: "2026-11-08T00:00:00.000Z" },
    },
  }
}

/** The executor answering `body` to the next read. */
function answering({ body }: AnsweringProps) {
  return spyOn(globalThis, "fetch").mockResolvedValue(Response.json(body))
}
/** Lighter's intent address, checksummed, as the read gives it whatever case Lighter answers in. */
const INTENT = getAddress("0x7535aa4a9b6ec46e8ba1fb4e5ca0ad7f0ca28bd0")

describe("venueDepositAddress", () => {
  afterEach(() => {
    spyOn(globalThis, "fetch").mockRestore()
  })

  test("reads Lighter's intent address for Main's own address on Arbitrum, from Lighter itself", async () => {
    const fetched = spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ intent_address: INTENT.toLowerCase() }))
    expect(await venueDepositAddress({ venue: VenueId.LIGHTER, address: MAIN })).toBe(INTENT)
    const url = new URL(String(fetched.mock.calls[0]?.[0]))
    expect(url.host).toBe("mainnet.zklighter.elliot.ai")
    expect(url.pathname).toBe("/api/v1/createIntentAddress")
    expect(Object.fromEntries(url.searchParams)).toEqual({
      chain_id: "42161",
      from_addr: MAIN,
      amount: "0",
      is_external_deposit: "true",
    })
  })

  test("takes Main's Bybit deposit address only as Main signed it, on Arbitrum only, its signature recovered here", async () => {
    const main = privateKeyToAccount(generatePrivateKey())
    const body = await depositBody({ venue: DepositProofVenue.BYBIT, main })
    const fetched = answering({ body })
    expect(await venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).toBe(DEPOSIT)
    expect(new URL(String(fetched.mock.calls[0]?.[0]), "http://localhost").pathname).toEndWith("/v1/bybit-key/deposit-address")
    answering({ body })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, chainId: 137, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_NOT_MAIN,
    )
    // Signed for another wallet than the one signing now: not this Main's word.
    answering({ body })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: MAIN, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_NOT_MAIN,
    )
  })

  test("refuses an address the executor names with no Main signature, one Bybit no longer shows, and no answer", async () => {
    const main = privateKeyToAccount(generatePrivateKey())
    // An executor that signed the address with a key of its own.
    answering({ body: await depositBody({ venue: DepositProofVenue.BYBIT, main, signer: privateKeyToAccount(generatePrivateKey()) }) })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_NOT_MAIN,
    )
    answering({ body: await depositBody({ venue: DepositProofVenue.BYBIT, main, state: VenueDepositState.CHANGED }) })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_CHANGED,
    )
    answering({ body: { deposit: { state: VenueDepositState.NONE, chainId: 42161, read: DEPOSIT, signed: null } } })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_UNSIGNED,
    )
    spyOn(globalThis, "fetch").mockResolvedValue(Response.json({ error: "Bybit isn't available for sub-accounts yet." }, { status: 409 }))
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.UNREAD,
    )
  })

  test("takes Main's Binance deposit address only under Binance's own type, from Binance's read, and never a Bybit signature", async () => {
    const main = privateKeyToAccount(generatePrivateKey())
    const fetched = answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main }) })
    // Read on BSC, the chain Main signed it for, the one Binance credits: the signing side pays it there alone.
    expect(await readVenueDeposit({ venue: VenueId.BINANCE, address: main.address, owner: OWNER })).toEqual({
      address: DEPOSIT,
      chainId: ChainId.BSC,
    })
    answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main }) })
    expect(await venueDepositAddress({ venue: VenueId.BINANCE, address: main.address, owner: OWNER })).toBe(DEPOSIT)
    expect(new URL(String(fetched.mock.calls[0]?.[0]), "http://localhost").pathname).toEndWith("/v1/binance-key/deposit-address")
    // Main's signature of the same address for Bybit, answered for Binance: it binds Bybit's address alone.
    answering({ body: await depositBody({ venue: DepositProofVenue.BYBIT, main }) })
    await expect(venueDepositAddress({ venue: VenueId.BINANCE, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BINANCE_NOT_MAIN,
    )
    // Signed on Arbitrum, where Binance no longer takes deposits: never paid.
    answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main, chainId: ChainId.ARBITRUM }) })
    await expect(venueDepositAddress({ venue: VenueId.BINANCE, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BINANCE_NOT_MAIN,
    )
    answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main }) })
    await expect(venueDepositAddress({ venue: VenueId.BYBIT, address: main.address, owner: OWNER })).rejects.toThrow(
      VenueDepositAddressError.BYBIT_NOT_MAIN,
    )
  })

  test("refuses Main's signature of another account's deposit address, or one made for another user", async () => {
    const main = privateKeyToAccount(generatePrivateKey())
    answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main }) })
    await expect(
      venueDepositAddress({ venue: VenueId.BINANCE, address: main.address, owner: { ...OWNER, accountId: "sub-1" } }),
    ).rejects.toThrow(VenueDepositAddressError.BINANCE_NOT_MAIN)
    answering({ body: await depositBody({ venue: DepositProofVenue.BINANCE, main }) })
    await expect(
      venueDepositAddress({ venue: VenueId.BINANCE, address: main.address, owner: { ...OWNER, userId: "owner-2" } }),
    ).rejects.toThrow(VenueDepositAddressError.BINANCE_NOT_MAIN)
  })

  test("gives GMX's as the account's own address on Arbitrum, read from nowhere: the account is the wallet", async () => {
    const fetched = spyOn(globalThis, "fetch")
    const lower = "0x7535aa4a9b6ec46e8ba1fb4e5ca0ad7f0ca28bd0"
    expect(await venueDepositAddress({ venue: VenueId.GMX, address: lower })).toBe(getAddress(lower))
    await expect(venueDepositAddress({ venue: VenueId.GMX, address: MAIN, chainId: 1 })).rejects.toThrow(VenueDepositAddressError.NONE)
    expect(fetched).not.toHaveBeenCalled()
  })
})
