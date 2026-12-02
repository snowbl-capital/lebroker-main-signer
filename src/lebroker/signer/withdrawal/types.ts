import type { ProvenWithdrawal } from "../types"

/**
 * A delivery a payment asks, as its request reads: to `recipient`, on `chainId`, of `token`, into a wallet; and `paid`,
 * what the payer pays in that request, already counted in the delivered token's base units (`deliveredUnits`). Against
 * the withdrawal Main authorized, once proven; none refuses it.
 */
type AuthorizedDeliveryProps = {
  withdrawal: ProvenWithdrawal | undefined
  recipient: unknown
  chainId: number | undefined
  token: unknown
  paid: bigint
}

/** An amount in a token of `fromDecimals`, to count in a token of `toDecimals`. */
type DeliveredUnitsProps = { amount: bigint; fromDecimals: number; toDecimals: number }

export type { AuthorizedDeliveryProps, DeliveredUnitsProps }
