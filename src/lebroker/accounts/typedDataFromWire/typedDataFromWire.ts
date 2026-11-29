import { isRecord, typedValueWithIntegers } from "../../core/model"
import type { TypedDataDefinition, TypedDataParameter } from "viem"
import { EIP712_DOMAIN } from "./constants"
import type { TypedDataFromWireProps } from "./types"

/**
 * Typed data as `wireTypedData` wrote it, its integers bigints again: what viem hashes and recovers the signer of. An
 * `EIP712Domain` the payload carries is dropped: viem and the wallet derive it from the domain's own fields, the ones
 * the allowlist checks, so no domain type the service wrote changes the hash the wallet signs.
 */
function typedDataFromWire({
  payload,
}: TypedDataFromWireProps): TypedDataDefinition<Record<string, readonly TypedDataParameter[]>, string> {
  const chainId = payload.domain.chainId
  const message = typedValueWithIntegers({ types: payload.types, type: payload.primaryType, value: payload.message })
  return {
    domain: {
      ...payload.domain,
      ...(typeof chainId === "string" || typeof chainId === "number" ? { chainId: BigInt(chainId) } : {}),
    },
    types: Object.fromEntries(Object.entries(payload.types).filter(entry => entry[0] !== EIP712_DOMAIN)),
    primaryType: payload.primaryType,
    message: isRecord(message) ? message : {},
  }
}

export { typedDataFromWire }
