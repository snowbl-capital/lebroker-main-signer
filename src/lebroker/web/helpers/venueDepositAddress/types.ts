import type { VenueId } from "../../../core/model"
import type { DepositProofVenue } from "../../../signer/model"
import type { PrivateKeyAccount } from "viem/accounts"
import type { VenueDepositState } from "../../hooks/venueDeposit/useVenueDepositQuery/enums"
import type { SignedVenueDeposit } from "../../hooks/venueDeposit/useVenueDepositQuery/types"
import type { VenueDepositAddressError } from "./enums"

/** `address`: the beneficiary's L1 address. Signing flows omit `chainId` and keep their pinned Arbitrum route. */
type VenueDepositAddressProps = { venue: VenueId; address: string; chainId?: number }

/** The venue, the chain the deposit is paid on, by its EVM id, and Main's address, whose signature of the address is required. */
type SignedDepositAddressProps = { venue: DepositProofVenue; chainId: number; main: string }

/** Main's signature of its deposit address on the venue, as the executor kept it, and Main's address. */
type SignedByMainProps = { venue: DepositProofVenue; signed: SignedVenueDeposit; main: string }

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
}

type AnsweringProps = { body: unknown }

export type {
  AnsweringProps,
  DepositAddressErrors,
  DepositBodyProps,
  SignedByMainProps,
  SignedDepositAddressProps,
  VenueDepositAddressProps,
}
