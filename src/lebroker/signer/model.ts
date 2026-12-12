// What the mirrored rules read of lebroker's `@lebroker/signer/model`: the same names, from the same files.
export { DEPOSIT_ADDRESS_TIMEOUT_MS, LIGHTER_INTENT_PATH, WITHDRAWAL_DEPOSIT_MIN_USD } from "./depositAddresses/constants"
export {
  MAX_TRANSFER_FEE as LIGHTER_MAX_TRANSFER_FEE,
  REGISTRATION_MESSAGE as LIGHTER_REGISTRATION_MESSAGE,
  TRANSFER_MESSAGE as LIGHTER_TRANSFER_MESSAGE,
} from "./lighterPolicy/constants"
export { LAMARGE_SIGNED_VENUES, MAX_TAKE_LOSS_BPS } from "./lamargePolicy/constants"
export { TakeDestination } from "./lamargePolicy/enums"
export { venueTakeRecipient } from "./lamargePolicy/takeRecipient"
// The venues whose deposit address Main signs for an account, each under its own type.
export { DepositProofVenue } from "./enums"
export { AsterBoolean, AsterParam } from "./policy/enums"
export {
  MAIN_BINANCE_DEPOSIT_ADDRESS_PROOF_TYPES,
  MAIN_BYBIT_DEPOSIT_ADDRESS_PROOF_TYPES,
  MAIN_LIGHTER_ACCOUNT_PROOF_TYPES,
  MAX_PROOF_LIFETIME_MS,
  SUB_ACCOUNT_PROOF_DOMAIN,
} from "./proof/constants"
