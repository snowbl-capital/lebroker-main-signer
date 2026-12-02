// Each from its own file, not the venues' index: that one loads Node-only signers, and the browser imports this.
import { permitTypedData as gmxPermitTypedData } from "../../venues/gmx/relay/relay"
import {
  AGENT_TYPES as HYPERLIQUID_AGENT_TYPES,
  L1_DOMAIN as HYPERLIQUID_L1_DOMAIN,
  PHANTOM_SOURCES as HYPERLIQUID_PHANTOM_SOURCES,
} from "../../venues/hyperliquid/constants"
import { actionHash as hyperliquidActionHash } from "../../venues/hyperliquid/signing"
import { OP_TYPES as POLYMARKET_OP_TYPES, SIGN_DOMAIN as POLYMARKET_SIGN_DOMAIN } from "../../venues/polymarket/constants"
import { opHash as polymarketOpHash } from "../../venues/polymarket/signing"
import { hashMessage, hashTypedData, keccak256, serializeTransaction, type Hex } from "viem"
import { chainTransferTransaction, contractCallTransaction } from "../chainTransfer/chainTransfer"
import { SIGNED_NETWORK } from "../constants"
import { SignRequestKind } from "../enums"
import type { DigestOfProps } from "./types"
import { messageWithIntegers } from "./utils"

/** What the key signs for a request, computed here from the request itself, never taken from the caller. */
function digestOf({ request }: DigestOfProps): Hex {
  switch (request.kind) {
    case SignRequestKind.TYPED_DATA:
      return hashTypedData({
        domain: request.domain,
        types: request.types,
        primaryType: request.primaryType,
        message: messageWithIntegers({ types: request.types, primaryType: request.primaryType, message: request.message }),
      })
    case SignRequestKind.HYPERLIQUID_L1:
      return hashTypedData({
        domain: HYPERLIQUID_L1_DOMAIN,
        types: HYPERLIQUID_AGENT_TYPES,
        primaryType: "Agent",
        message: {
          source: HYPERLIQUID_PHANTOM_SOURCES[SIGNED_NETWORK],
          connectionId: hyperliquidActionHash({
            action: request.action,
            nonce: request.nonce,
            ...(request.expiresAfter === undefined ? {} : { expiresAfter: request.expiresAfter }),
          }),
        },
      })
    case SignRequestKind.POLYMARKET_OP:
      return hashTypedData({
        domain: POLYMARKET_SIGN_DOMAIN,
        types: POLYMARKET_OP_TYPES,
        primaryType: "Op",
        message: { data: polymarketOpHash({ op: request.op }), salt: BigInt(request.salt), ts: BigInt(request.ts) },
      })
    case SignRequestKind.PERSONAL_MESSAGE:
      return hashMessage(request.message)
    case SignRequestKind.CHAIN_TRANSFER:
      return keccak256(serializeTransaction(chainTransferTransaction({ request })))
    case SignRequestKind.CONTRACT_CALL:
      return keccak256(serializeTransaction(contractCallTransaction({ request })))
    case SignRequestKind.GMX_RELAY:
      return hashTypedData({
        domain: request.typedData.domain,
        types: request.typedData.types,
        primaryType: request.typedData.primaryType,
        message: messageWithIntegers({
          types: request.typedData.types,
          primaryType: request.typedData.primaryType,
          message: request.typedData.message,
        }),
      })
    case SignRequestKind.GMX_PERMIT:
      return hashTypedData(gmxPermitTypedData({ owner: request.owner, nonce: BigInt(request.nonce), deadline: BigInt(request.deadline) }))
  }
}

export { digestOf }
