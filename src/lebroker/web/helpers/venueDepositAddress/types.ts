import type { DepositProofVenue } from "../../../signer/model"
import type { PrivateKeyAccount } from "viem/accounts"
import type { VenueDepositState } from "../../hooks/venueDeposit/useVenueDepositQuery/enums"
import type { SignedVenueDeposit } from "../../hooks/venueDeposit/useVenueDepositQuery/types"
import type { VenueDepositAddressError } from "./enums"

/** The session user and Main's own account, which Main's signature of a venue's deposit address must name. */
type DepositOwner = { userId: string; accountId: string }

/**
 * `address`: the beneficiary's L1 address. Signing flows omit `chainId`: Arbitrum for Lighter and GMX, the chain Main
 * signed for a venue whose address Main signs. `owner`: required for a venue whose address Main signs (Bybit, Binance).
 */
type VenueDepositAddressProps = { venue: string; address: string; chainId?: number; owner?: DepositOwner }

/** A venue's deposit address and the chain, by its EVM id, a deposit into it is paid on. */
type ReadVenueDeposit = { address: string; chainId: number }

/**
 * The venue, the chain the deposit is paid on, by its EVM id (absent: any its venue credits), and Main's address, whose
 * signature of the address is required.
 */
type SignedDepositAddressProps = { venue: DepositProofVenue; chainId: number | undefined; main: string; owner: DepositOwner }

/** Main's signature of its deposit address on the venue, as the executor kept it, Main's address and its account. */
type SignedByMainProps = { venue: DepositProofVenue; signed: SignedVenueDeposit; main: string; owner: DepositOwner }

type DepositAddressErrors = {
  unsigned: VenueDepositAddressError
  changed: VenueDepositAddressError
  notMain: VenueDepositAddressError
}

type DepositBodyProps = {
  venue: DepositProofVenue
  main: PrivateKeyAccount
  signer?: PrivateKeyAccount
  state?: VenueDepositState
  chainId?: number
}

type AnsweringProps = { body: unknown }

export type {
  ReadVenueDeposit,
  AnsweringProps,
  DepositAddressErrors,
  DepositBodyProps,
  DepositOwner,
  SignedByMainProps,
  SignedDepositAddressProps,
  VenueDepositAddressProps,
}
