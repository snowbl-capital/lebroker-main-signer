import { describe, expect, test } from "bun:test"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { ChainRefusalReason } from "./enums"
import { ChainRefusal } from "./errors"
import { chainOf, createWalletChains } from "./walletChains"

describe("Main's wallet on its chains", () => {
  test("reaches each through viem's own mainnet, never a testnet that reuses its id", () => {
    expect(chainOf({ chainId: 42161 })?.name).toBe("Arbitrum One")
    expect(chainOf({ chainId: 137 })?.name).toBe("Polygon")
    expect(chainOf({ chainId: 999 })?.testnet).not.toBe(true)
  })

  test("refuses a chain it has no RPC for, before anything is signed", async () => {
    const chains = createWalletChains({ account: privateKeyToAccount(generatePrivateKey()), rpcUrls: new Map() })
    const asked = chains.sign({ chainId: 987_654_321, to: "0x1111111111111111111111111111111111111111", data: "0x" })
    await expect(asked).rejects.toBeInstanceOf(ChainRefusal)
    await expect(asked).rejects.toThrow(`${ChainRefusalReason.NO_RPC} 987654321`)
  })
})
