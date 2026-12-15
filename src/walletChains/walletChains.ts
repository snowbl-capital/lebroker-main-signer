import { createPublicClient, http, keccak256, TransactionReceiptNotFoundError, type Chain, type PublicClient } from "viem"
import * as chains from "viem/chains"
import { GAS_MARGIN_PERCENT } from "./constants"
import { ChainRefusalReason } from "./enums"
import { ChainRefusal } from "./errors"
import type { ChainOfProps, ClientOfProps, CreateWalletChainsProps, WalletChains } from "./types"

/** viem's own chain of that id, a mainnet's: never a testnet that reuses the id. */
function chainOf({ chainId }: ChainOfProps): Chain | undefined {
  return Object.values(chains).find(chain => chain.id === chainId && chain.testnet !== true)
}

/**
 * Main's wallet on the chains its transactions go to, each through MAIN_RPC_URLS' RPC for it, or viem's public one:
 * signed with the wallet's own key here, sent as signed, and followed to its receipt. Gas is Main's own, from its
 * wallet: what the chain estimates, at its EIP-1559 fees.
 */
function createWalletChains({ account, rpcUrls }: CreateWalletChainsProps): WalletChains {
  const clients = new Map<number, PublicClient>()

  function clientOf({ chainId }: ClientOfProps): PublicClient {
    const kept = clients.get(chainId)
    if (kept !== undefined) {
      return kept
    }
    const chain = chainOf({ chainId })
    const url = rpcUrls.get(chainId) ?? chain?.rpcUrls.default.http[0]
    if (url === undefined) {
      throw new ChainRefusal({ reason: ChainRefusalReason.NO_RPC, chainId })
    }
    const client = createPublicClient({ ...(chain === undefined ? {} : { chain }), transport: http(url) })
    clients.set(chainId, client)
    return client
  }

  return {
    sign: async ({ chainId, to, data }) => {
      const client = clientOf({ chainId })
      const address = account.address
      // The pending nonce: a transaction of this wallet's not mined yet keeps its own.
      const nonce = await client.getTransactionCount({ address, blockTag: "pending" })
      // The chain's estimate with a margin, as wallets add one: unused gas is never paid.
      const gas = ((await client.estimateGas({ account: address, to, data, value: 0n })) * GAS_MARGIN_PERCENT) / 100n
      const fees = await client.estimateFeesPerGas({ chain: chainOf({ chainId }) ?? null, type: "eip1559" })
      const balance = await client.getBalance({ address })
      if (balance < gas * fees.maxFeePerGas) {
        throw new ChainRefusal({ reason: ChainRefusalReason.NO_GAS, chainId })
      }
      const raw = await account.signTransaction({
        type: "eip1559",
        chainId,
        nonce,
        to,
        data,
        value: 0n,
        gas,
        maxFeePerGas: fees.maxFeePerGas,
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas,
      })
      return { hash: keccak256(raw), raw }
    },
    broadcast: async ({ chainId, hash, raw }) => {
      const client = clientOf({ chainId })
      try {
        await client.sendRawTransaction({ serializedTransaction: raw })
      } catch (error) {
        // Sent before, by this run or the one before it: the chain knows it already, as "already known" or a used nonce say.
        const known = await client.getTransaction({ hash }).then(
          () => true,
          () => false,
        )
        // Neither said: refused, or the RPC failed, perhaps once the chain took it. Its hash stays its request's answer.
        if (!known) {
          throw error
        }
      }
    },
    receipt: async ({ chainId, hash }) => {
      try {
        const receipt = await clientOf({ chainId }).getTransactionReceipt({ hash })
        return { reverted: receipt.status === "reverted" }
      } catch (error) {
        if (error instanceof TransactionReceiptNotFoundError) {
          return null
        }
        throw error
      }
    },
  }
}

export { chainOf, createWalletChains }
