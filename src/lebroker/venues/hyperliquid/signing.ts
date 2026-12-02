import { encode } from "@msgpack/msgpack"
import { concat, keccak256, numberToBytes, type Hex } from "viem"
import type { ActionHashProps } from "./types"

/**
 * Hyperliquid's hash of an L1 action: the action in msgpack, its nonce, no vault, and its `expiresAfter` when it has
 * one, after a zero byte, as Hyperliquid's Python SDK hashes it (`action_hash`). Keys keep their order: msgpack writes
 * them as they come, and the venue hashes the same bytes.
 */
function actionHash({ action, nonce, expiresAfter }: ActionHashProps): Hex {
  const expiry = expiresAfter === undefined ? [] : [new Uint8Array([0]), numberToBytes(expiresAfter, { size: 8 })]
  return keccak256(concat([encode(action), numberToBytes(nonce, { size: 8 }), new Uint8Array([0]), ...expiry]))
}

export { actionHash }
