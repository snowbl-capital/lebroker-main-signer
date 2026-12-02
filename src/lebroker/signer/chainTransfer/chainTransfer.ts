import { encodeFunctionData, erc20Abi, getAddress, type TransactionSerializableEIP1559 } from "viem"
import type { ChainTransferTransactionProps, ContractCallTransactionProps } from "./types"

/**
 * The EIP-1559 transaction a transfer on chain is, with the caller's nonce and gas: the token contract's
 * `transfer(to, amount)`, no value; or, with no token, the chain's own token, `amount` as the value paid to `to`, no
 * data. The signer builds it from the request's fields, so what it signs is what they say.
 */
function chainTransferTransaction({ request }: ChainTransferTransactionProps): TransactionSerializableEIP1559 {
  const envelope = {
    type: "eip1559",
    chainId: request.chainId,
    nonce: request.nonce,
    gas: BigInt(request.gas),
    maxFeePerGas: BigInt(request.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(request.maxPriorityFeePerGas),
  } as const
  if (request.token === undefined) {
    return { ...envelope, to: getAddress(request.to), value: BigInt(request.amount) }
  }
  return {
    ...envelope,
    to: getAddress(request.token),
    value: 0n,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [getAddress(request.to), BigInt(request.amount)] }),
  }
}

/**
 * The EIP-1559 transaction a contract call is: its data as the policy read it, its value (none when the request names
 * none), the caller's nonce and gas.
 */
function contractCallTransaction({ request }: ContractCallTransactionProps): TransactionSerializableEIP1559 {
  return {
    type: "eip1559",
    chainId: request.chainId,
    nonce: request.nonce,
    to: getAddress(request.to),
    value: BigInt(request.value ?? 0),
    data: request.data,
    gas: BigInt(request.gas),
    maxFeePerGas: BigInt(request.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(request.maxPriorityFeePerGas),
  }
}

export { chainTransferTransaction, contractCallTransaction }
