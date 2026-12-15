import { describe, expect, test } from "bun:test"
import { keccak256 } from "viem"
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts"
import { z } from "zod"
import { ChainRefusalReason } from "./enums"
import { ChainRefusal } from "./errors"
import { chainOf, createWalletChains } from "./walletChains"

const HASH = `0x${"ab".repeat(32)}` as const

/** A JSON-RPC call, as an RPC reads it: its id and method. */
const rpcCall = z.object({ id: z.number(), method: z.string() })

/**
 * An RPC answering each method with the result `answers` holds for it, null included, and any other with an error, as
 * one whose node can't be reached; the methods it was called with.
 */
function fakeRpc({ answers }: { answers: Map<string, unknown> }) {
  const methods: string[] = []
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch: async request => {
      const call = rpcCall.parse(await request.json())
      methods.push(call.method)
      if (answers.has(call.method)) {
        return Response.json({ jsonrpc: "2.0", id: call.id, result: answers.get(call.method) })
      }
      return Response.json({ jsonrpc: "2.0", id: call.id, error: { code: -32000, message: "The node can't be reached" } })
    },
  })
  return { methods, url: `http://127.0.0.1:${String(server.port)}`, stop: () => server.stop() }
}

/** A transaction its chain holds, not mined yet, as an RPC answers it. */
function pendingTransaction() {
  return {
    hash: HASH,
    blockHash: null,
    blockNumber: null,
    transactionIndex: null,
    from: "0x1111111111111111111111111111111111111111",
    to: "0x2222222222222222222222222222222222222222",
    nonce: "0x0",
    gas: "0x5208",
    value: "0x0",
    input: "0x",
    type: "0x2",
    chainId: "0xa4b1",
    maxFeePerGas: "0x1",
    maxPriorityFeePerGas: "0x1",
    r: "0x1",
    s: "0x1",
    yParity: "0x0",
  }
}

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

  test("a transaction its RPC neither takes nor finds rejects, never taken as unsent; one its chain knows already is sent", async () => {
    const answers = new Map<string, unknown>()
    const rpc = fakeRpc({ answers })
    try {
      const chains = createWalletChains({ account: privateKeyToAccount(generatePrivateKey()), rpcUrls: new Map([[42161, rpc.url]]) })
      await expect(chains.broadcast({ chainId: 42161, hash: HASH, raw: "0x02f8" })).rejects.toThrow("The node can't be reached")
      expect(rpc.methods).toEqual(["eth_sendRawTransaction", "eth_getTransactionByHash"])
      answers.set("eth_getTransactionByHash", pendingTransaction())
      await chains.broadcast({ chainId: 42161, hash: HASH, raw: "0x02f8" })
    } finally {
      await rpc.stop()
    }
  })

  test("looks a signed transaction up: the account's nonce first, then its receipt, then the transaction, each read answering", async () => {
    const account = privateKeyToAccount(generatePrivateKey())
    const raw = await account.signTransaction({
      type: "eip1559",
      chainId: 42161,
      nonce: 5,
      to: "0x2222222222222222222222222222222222222222",
      value: 0n,
      gas: 21_000n,
      maxFeePerGas: 1n,
      maxPriorityFeePerGas: 1n,
    })
    const signed = { chainId: 42161, hash: keccak256(raw), raw }
    const answers = new Map<string, unknown>([
      ["eth_getTransactionCount", "0x6"],
      ["eth_getTransactionReceipt", null],
      ["eth_getTransactionByHash", null],
    ])
    const rpc = fakeRpc({ answers })
    try {
      const chains = createWalletChains({ account, rpcUrls: new Map([[42161, rpc.url]]) })
      // Another transaction of the account was mined at its nonce, and its chain knows nothing of it.
      expect(await chains.lookup(signed)).toEqual({ known: false, nonceUsed: true })
      expect(rpc.methods).toEqual(["eth_getTransactionCount", "eth_getTransactionReceipt", "eth_getTransactionByHash"])
      answers.set("eth_getTransactionCount", "0x5")
      expect(await chains.lookup(signed)).toEqual({ known: false, nonceUsed: false })
      answers.set("eth_getTransactionByHash", { ...pendingTransaction(), hash: signed.hash })
      expect(await chains.lookup(signed)).toEqual({ known: true, nonceUsed: false })
      // A read that fails says nothing.
      answers.delete("eth_getTransactionByHash")
      await expect(chains.lookup(signed)).rejects.toThrow("The node can't be reached")
    } finally {
      await rpc.stop()
    }
  })
})
