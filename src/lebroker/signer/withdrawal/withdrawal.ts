import { same } from "@lamarge/sdk/protocol"
import type { AuthorizedDeliveryProps, DeliveredUnitsProps } from "./types"

/**
 * Whether a delivery to another recipient than its payer is the withdrawal Main authorized (`withdrawalSigned`): a
 * wallet delivery to exactly its recipient, on its chain, of its token, the payer paying no more than its `maxAmount`.
 * `paid` is counted in the delivered token's base units, the units Main signed `maxAmount` in; the caller converts what
 * the payer pays into them (`deliveredUnits`). The rule every signer holds such a delivery to, Main's browser and the
 * sub-accounts' signer alike.
 */
function authorizedDelivery({ withdrawal, recipient, chainId, token, paid }: AuthorizedDeliveryProps): boolean {
  if (withdrawal === undefined) {
    return false
  }
  return (
    same(recipient, withdrawal.recipient) && chainId === withdrawal.chainId && same(token, withdrawal.token) && paid <= withdrawal.maxAmount
  )
}

/**
 * An amount paid in one dollar stablecoin, counted in another's base units, dollar for dollar, rounded up: what a
 * payment in Aster's USDT, 18 decimals, weighs against a withdrawal's most in USDC, 6. Rounded up, a payment never
 * weighs less than it pays.
 */
function deliveredUnits({ amount, fromDecimals, toDecimals }: DeliveredUnitsProps): bigint {
  if (toDecimals >= fromDecimals) {
    return amount * 10n ** BigInt(toDecimals - fromDecimals)
  }
  const step = 10n ** BigInt(fromDecimals - toDecimals)
  return (amount + step - 1n) / step
}

export { authorizedDelivery, deliveredUnits }
