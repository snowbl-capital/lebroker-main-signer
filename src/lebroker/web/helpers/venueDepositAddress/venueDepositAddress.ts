import { ChainId, VenueId } from "../../../core/model"
import { DEPOSIT_ADDRESS_TIMEOUT_MS, DEPOSIT_PROOF_CHAINS, depositProofDigest, LIGHTER_INTENT_PATH } from "../../../signer/model"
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
import type { ReadVenueDeposit, SignedByMainProps, SignedDepositAddressProps, VenueDepositAddressProps } from "./types"

/**
 * Lighter's deposit address for a beneficiary's L1 address, read from Lighter with no key. Direct deposits name a
 * supported network; signing flows keep their Arbitrum default and read the destination independently of the service.
 * Bybit's and Binance's for Main are the one Main signed, each under its venue's own type (`MainBybitDepositAddress`,
 * `MainBinanceDepositAddress`), for `owner`'s Main account, on the chain Main signed it for: `chainId` where given, else
 * any chain its venue credits (`DEPOSIT_PROOF_CHAINS`), Arbitrum for Bybit, BSC for Binance. The executor keeps Main's
 * signature, and the browser takes the address only once that signature recovers Main. The executor's word alone never
 * passes. GMX's is the beneficiary's own address on Arbitrum: its account is the wallet itself, and USDC there its margin.
 */
async function venueDepositAddress({ venue, address, chainId, owner }: VenueDepositAddressProps): Promise<string> {
  const read = await readVenueDeposit({
    venue,
    address,
    ...(chainId === undefined ? {} : { chainId }),
    ...(owner === undefined ? {} : { owner }),
  })
  return read.address
}

/** A venue's deposit address as `venueDepositAddress` reads it, with the chain it's paid on. */
async function readVenueDeposit({ venue, address, chainId, owner }: VenueDepositAddressProps): Promise<ReadVenueDeposit> {
  const signedVenue = depositProofVenue({ venue })
  if (signedVenue !== undefined) {
    if (owner === undefined) {
      throw new Error(VenueDepositAddressError.NO_OWNER)
    }
    return await signedDepositAddress({ venue: signedVenue, chainId, main: address, owner })
  }
  const on = chainId ?? ChainId.ARBITRUM
  if (venue === VenueId.GMX && on === ChainId.ARBITRUM) {
    return { address: getAddress(address), chainId: on }
  }
  if (venue !== VenueId.LIGHTER) {
    throw new Error(VenueDepositAddressError.NONE)
  }
  const query = new URLSearchParams({
    chain_id: String(on),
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
  return { address: parsed.data.intent_address, chainId: on }
}

/**
 * Main's USDC deposit address on a venue whose address Main signs, the one Main signed, on `chainId` where given, else on
 * any chain the venue credits, with that chain: refused unsigned,
 * once the venue shows another, and unless Main's signature of it, under that venue's own type and naming `owner`'s Main
 * account, recovers Main here, whatever the executor says.
 */
async function signedDepositAddress({ venue, chainId, main, owner }: SignedDepositAddressProps): Promise<ReadVenueDeposit> {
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
  const credited = chainId === undefined ? [...DEPOSIT_PROOF_CHAINS[venue]].some(on => on === signed.chainId) : signed.chainId === chainId
  if (!credited || !(await signedByMain({ venue, signed, main, owner }))) {
    throw new Error(DEPOSIT_ADDRESS_ERRORS[venue].notMain)
  }
  return { address: getAddress(signed.depositAddress), chainId: signed.chainId }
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

export { readVenueDeposit, venueDepositAddress }
