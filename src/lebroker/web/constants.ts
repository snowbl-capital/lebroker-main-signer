import { VenueId } from "../core/model"
import { DepositProofVenue } from "../signer/model"
import { ApiPath } from "./enums"
import type { DepositVenueSettings } from "./types"

/** The venues whose USDC deposit address Main signs for an account, by their venue id: a payment into one takes its own. */
const DEPOSIT_PROOF_VENUES: Readonly<Partial<Record<string, DepositProofVenue>>> = {
  [VenueId.BYBIT]: DepositProofVenue.BYBIT,
  [VenueId.BINANCE]: DepositProofVenue.BINANCE,
}

/**
 * Each of those venues' deposit address as the executor reads it, beside Main's signature of it, read and signed
 * (`POST`) at `path`; its name as the page writes it, and its own Deposit page, where the address shows by network.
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

export { DEPOSIT_PROOF_VENUES, VENUE_DEPOSITS }
