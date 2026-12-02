import type { ChainTransferRequest, ContractCallRequest } from "../types"

type ChainTransferTransactionProps = { request: ChainTransferRequest }

type ContractCallTransactionProps = { request: ContractCallRequest }

export type { ChainTransferTransactionProps, ContractCallTransactionProps }
