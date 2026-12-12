import { ChainId, VenueId } from "../../../core/model"
import { DEPOSIT_ADDRESS_TIMEOUT_MS, depositProofDigest, LIGHTER_INTENT_PATH } from "../../../signer/model"
import { LIGHTER_API_URL } from "../../../venues/model"
import { getAddress, isAddress, isAddressEqual, isHex, recoverAddress } from "viem"
import { VENUE_DEPOSITS } from "../../constants"
import { depositProofVenue } from "../../helpers/depositProofVenue/depositProofVenue"
import { fetchApi } from "../../helpers/fetchApi/fetchApi"
import { VenueDepositState } from "../../hooks/venueDeposit/useVenueDepositQuery/enums"
import { venueDepositAnswer } from "../../hooks/venueDeposit/useVenueDepositQuery/schema"
import { DEPOSIT_ADDRESS_ERRORS } from "./constants"
import { VenueDepositAddressError } from "./enums"
import { lighterIntent } from "./schema"
import type { SignedByMainProps, SignedDepositAddressProps, VenueDepositAddressProps } from "./types"

/**
 * Lighter's deposit address for a beneficiary's L1 address, read from Lighter with no key. Direct deposits name a
 * supported network; signing flows keep their Arbitrum default and read the destination independently of the service.
 * Bybit's and Binance's for Main are the one Main signed, each under its venue's own type (`MainBybitDepositAddress`,
 * `MainBinanceDepositAddress`), on Arbitrum only, for `owner`'s Main account: the executor keeps Main's signature, and
 * the browser takes the address only once that signature recovers Main. The executor's word alone never passes. GMX's
 * is the beneficiary's own address on Arbitrum: its account is the wallet itself, and USDC there its margin.
 */
async function venueDepositAddress({ venue, address, chainId = ChainId.ARBITRUM, owner }: VenueDepositAddressProps): Promise<string> {
  const signedVenue = depositProofVenue({ venue })
  if (signedVenue !== undefined) {
    if (owner === undefined) {
      throw new Error(VenueDepositAddressError.NO_OWNER)
    }
    return await signedDepositAddress({ venue: signedVenue, chainId, main: address, owner })
  }
  if (venue === VenueId.GMX && chainId === ChainId.ARBITRUM) {
    return getAddress(address)
  }
  if (venue !== VenueId.LIGHTER) {
    throw new Error(VenueDepositAddressError.NONE)
  }
  const query = new URLSearchParams({
    chain_id: String(chainId),
    from_addr: address,
    amount: "0",
    is_external_deposit: "true",
  })
  const response = await fetch(`${LIGHTER_API_URL}${LIGHTER_INTENT_PATH}?${query.toString()}`, {
    method: "POST",
    // Lighter's own answer only: a redirect elsewhere reads nothing.
    redirect: "error",
    signal: AbortSignal.timeout(DEPOSIT_ADDRESS_TIMEOUT_MS),
  }).catch(() => {
    throw new Error(VenueDepositAddressError.UNREAD)
  })
  const answer: unknown = response.ok ? await response.json().catch(() => null) : null
  const parsed = lighterIntent.safeParse(answer)
  if (!parsed.success) {
    throw new Error(VenueDepositAddressError.UNREAD)
  }
  return parsed.data.intent_address
}

/**
 * Main's USDC deposit address on a venue whose address Main signs, the one Main signed, on `chainId`: refused unsigned,
 * once the venue shows another, and unless Main's signature of it, under that venue's own type and naming `owner`'s Main
 * account, recovers Main here, whatever the executor says.
 */
async function signedDepositAddress({ venue, chainId, main, owner }: SignedDepositAddressProps): Promise<string> {
  const read = await fetchApi({ path: VENUE_DEPOSITS[venue].path, schema: venueDepositAnswer }).catch(() => null)
  if (read === null) {
    throw new Error(VenueDepositAddressError.UNREAD)
  }
  const signed = read.deposit.signed
  if (signed === null) {
    throw new Error(DEPOSIT_ADDRESS_ERRORS[venue].unsigned)
  }
  if (read.deposit.state === VenueDepositState.CHANGED) {
    throw new Error(DEPOSIT_ADDRESS_ERRORS[venue].changed)
  }
  if (signed.chainId !== chainId || !(await signedByMain({ venue, signed, main, owner }))) {
    throw new Error(DEPOSIT_ADDRESS_ERRORS[venue].notMain)
  }
  return getAddress(signed.depositAddress)
}

/**
 * Whether Main's own key signed this deposit address for Main's own account, the session user's: recovered here from the
 * signer's own digest of it, under the venue's type, so a signature of one venue's address, or of another account's,
 * never passes.
 */
async function signedByMain({ venue, signed, main, owner }: SignedByMainProps): Promise<boolean> {
  if (!isAddress(main) || !isAddress(signed.main) || !isAddress(signed.depositAddress) || !isHex(signed.signature)) {
    return false
  }
  if (!isAddressEqual(signed.main, main) || signed.owner !== owner.userId || signed.account !== owner.accountId) {
    return false
  }
  const hash = depositProofDigest({
    deposit: {
      venue,
      owner: signed.owner,
      account: signed.account,
      main: signed.main,
      depositAddress: signed.depositAddress,
      chainId: signed.chainId,
      nonce: signed.nonce,
      deadline: signed.deadline,
      signature: signed.signature,
    },
  })
  const signer = await recoverAddress({ hash, signature: signed.signature }).catch(() => null)
  return signer !== null && isAddressEqual(signer, main)
}

export { venueDepositAddress }
