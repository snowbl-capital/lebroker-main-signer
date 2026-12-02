import type { ChainRefusalProps } from "./types"

/**
 * A transaction this signer won't send, for a reason none of its retries changes: its chain has no RPC here, or Main's
 * wallet lacks its gas. Nothing reached the chain; the request is the browser's.
 */
class ChainRefusal extends Error {
  readonly reason: ChainRefusalProps["reason"]

  constructor({ reason, chainId }: ChainRefusalProps) {
    super(`${reason} ${String(chainId)}`)
    this.reason = reason
  }
}

export { ChainRefusal }
