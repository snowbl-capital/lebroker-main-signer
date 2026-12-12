import { hashTypedData, type Hex } from "viem"
import { DepositProofVenue } from "../enums"
import { MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES, MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES, SUB_ACCOUNT_PROOF_DOMAIN } from "./constants"
import type { DepositProofDigestProps } from "./types"

/**
 * What Main signs for its account's deposit address on a venue: one type per venue, `MainBybitDepositAddress` or
 * `MainBinanceDepositAddress`, so that a signature of one venue's address never passes for the other's.
 */
function depositProofDigest({ deposit }: DepositProofDigestProps): Hex {
  const message = {
    owner: deposit.owner,
    account: deposit.account,
    main: deposit.main,
    depositAddress: deposit.depositAddress,
    chainId: BigInt(deposit.chainId),
    nonce: BigInt(deposit.nonce),
    deadline: BigInt(deposit.deadline),
  }
  if (deposit.venue === DepositProofVenue.BINANCE) {
    return hashTypedData({
      domain: SUB_ACCOUNT_PROOF_DOMAIN,
      types: MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
      primaryType: "MainBinanceDepositAddress",
      message,
    })
  }
  return hashTypedData({
    domain: SUB_ACCOUNT_PROOF_DOMAIN,
    types: MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
    primaryType: "MainBybitDepositAddress",
    message,
  })
}

export { depositProofDigest }
