import { DepositProofVenue } from "../signer/model"
import { ApiPath } from "./enums"
import type { DepositVenueSettings } from "./types"

/**
 * Each venue whose USDC deposit address Main signs for an account (`DepositProofVenue`): where the executor reads that
 * address beside Main's signature of it and keeps a new signature (`POST`), its name as the page writes it, and its own
 * Deposit page, where the address shows by network.
 */
const VENUE_DEPOSITS: Readonly<Record<DepositProofVenue, DepositVenueSettings>> = {
  [DepositProofVenue.BYBIT]: {
    path: ApiPath.BYBIT_DEPOSIT_ADDRESS,
    name: "Bybit",
    depositUrl: "https://www.bybit.com/user/assets/deposit",
  },
  [DepositProofVenue.BINANCE]: {
    path: ApiPath.BINANCE_DEPOSIT_ADDRESS,
    name: "Binance",
    depositUrl: "https://www.binance.com/en/my/wallet/account/main/deposit/crypto/USDC",
  },
}

export { VENUE_DEPOSITS }
