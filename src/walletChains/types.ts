import type { Address, Hex, LocalAccount } from "viem"
import type { ChainRefusalReason } from "./enums"

type ChainRefusalProps = { reason: ChainRefusalReason; chainId: number }

/** A transaction a request asks of Main's wallet, exactly as the request names it: its chain, contract and data. */
type TransactionCall = { chainId: number; to: Address; data: Hex }

/** A transaction Main's key signed, not sent yet: its hash, and the transaction as signed, to send as it is. */
type SignedTransaction = { hash: Hex; raw: Hex }

type BroadcastProps = { chainId: number; hash: Hex; raw: Hex }

type ReceiptProps = { chainId: number; hash: Hex }

/** A mined transaction's outcome, as its receipt says: whether the chain reverted it. */
type ReceiptRead = { reverted: boolean }

type ClientOfProps = { chainId: number }

type ChainOfProps = { chainId: number }

type CreateWalletChainsProps = {
  /** The account that signs for the wallet: its transactions too, never another's. */
  account: LocalAccount
  /** MAIN_RPC_URLS: an RPC by chain, in place of viem's public one. */
  rpcUrls: ReadonlyMap<number, string>
}

/** Main's wallet on the chains its transactions go to: each signed with its key, sent, and followed to its receipt. */
type WalletChains = {
  /**
   * Main's transaction signed, not sent: at the account's next nonce, its gas and EIP-1559 fees the chain's estimate,
   * no value. Rejects with a `ChainRefusal` for no RPC, or not gas enough; with the RPC's error otherwise.
   */
  sign: (props: TransactionCall) => Promise<SignedTransaction>
  /**
   * Sends a signed transaction, as it is; resolves when the chain took it, or already knew it. Rejects when the RPC
   * says neither, refusing it or failing: it may have reached its chain all the same, so it's never taken as unsent.
   */
  broadcast: (props: BroadcastProps) => Promise<void>
  /** A sent transaction's receipt; null while it isn't mined. Rejects when the chain can't be read. */
  receipt: (props: ReceiptProps) => Promise<ReceiptRead | null>
}

export type {
  BroadcastProps,
  ChainOfProps,
  ChainRefusalProps,
  ClientOfProps,
  CreateWalletChainsProps,
  ReceiptProps,
  ReceiptRead,
  SignedTransaction,
  TransactionCall,
  WalletChains,
}
