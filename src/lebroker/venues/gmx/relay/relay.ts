import { encodeAbiParameters, getAddress, keccak256, type Hex } from "viem"
import { PERMIT_DOMAIN, PERMIT_PRIMARY_TYPE, PERMIT_TYPES, PERMIT_VALUE, RELAY_PARAMS_HASH_ABI, TOKEN_ROUTER } from "./constants"
import type { PermitTypedDataProps, RelayParamsHashProps } from "./types"

/** `keccak256(abi.encode(...))` of the relay parameters, as gmx-synthetics' `RelayUtils._getRelayParamsHash` hashes them. */
function relayParamsHash({ relayParams }: RelayParamsHashProps): Hex {
  return keccak256(
    encodeAbiParameters(RELAY_PARAMS_HASH_ABI, [
      relayParams.oracleParams,
      { ...relayParams.externalCalls, sendAmounts: relayParams.externalCalls.sendAmounts.map(amount => BigInt(amount)) },
      relayParams.tokenPermits.map(permit => ({ ...permit, value: BigInt(permit.value), deadline: BigInt(permit.deadline) })),
      { ...relayParams.fee, feeAmount: BigInt(relayParams.fee.feeAmount) },
      BigInt(relayParams.userNonce),
      BigInt(relayParams.deadline),
      BigInt(relayParams.desChainId),
      relayParams.eip6492SignatureWrapperHash,
    ]),
  )
}

/** The USDC permit its owner signs for GMX's Router: all of it, at the owner's next nonce, until `deadline`. */
function permitTypedData({ owner, nonce, deadline }: PermitTypedDataProps) {
  return {
    domain: PERMIT_DOMAIN,
    types: PERMIT_TYPES,
    primaryType: PERMIT_PRIMARY_TYPE,
    message: { owner: getAddress(owner), spender: TOKEN_ROUTER, value: PERMIT_VALUE, nonce, deadline },
  } as const
}

export { permitTypedData, relayParamsHash }
