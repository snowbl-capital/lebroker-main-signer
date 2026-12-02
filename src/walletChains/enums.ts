// Never quote an RPC's address back: it may hold the RPC's key. A chain's id is safe to name.
/** Why Main's transaction isn't sent, before anything reaches its chain: the browser's wallet may send it. */
enum ChainRefusalReason {
  /** No RPC for the request's chain: viem knows none, and MAIN_RPC_URLS names none. */
  NO_RPC = "This signer has no RPC for this transaction's chain, so it's yours to send in your wallet. Set MAIN_RPC_URLS to send it here. Chain:",
  /** Main's wallet holds less of the chain's own token than the transaction's gas may cost at its fees. */
  NO_GAS = "Main's wallet lacks the gas to send this transaction, so it's yours to send in your wallet once it holds enough. Chain:",
}

export { ChainRefusalReason }
