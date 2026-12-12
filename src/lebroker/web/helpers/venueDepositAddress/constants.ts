import { DepositProofVenue } from "../../../signer/model"
import { VenueDepositAddressError } from "./enums"
import type { DepositAddressErrors } from "./types"

/** Why each venue's signed deposit address is refused, in that venue's words. */
const DEPOSIT_ADDRESS_ERRORS: Readonly<Record<DepositProofVenue, DepositAddressErrors>> = {
  [DepositProofVenue.BYBIT]: {
    unsigned: VenueDepositAddressError.BYBIT_UNSIGNED,
    changed: VenueDepositAddressError.BYBIT_CHANGED,
    notMain: VenueDepositAddressError.BYBIT_NOT_MAIN,
  },
  [DepositProofVenue.BINANCE]: {
    unsigned: VenueDepositAddressError.BINANCE_UNSIGNED,
    changed: VenueDepositAddressError.BINANCE_CHANGED,
    notMain: VenueDepositAddressError.BINANCE_NOT_MAIN,
  },
}

export { DEPOSIT_ADDRESS_ERRORS }
