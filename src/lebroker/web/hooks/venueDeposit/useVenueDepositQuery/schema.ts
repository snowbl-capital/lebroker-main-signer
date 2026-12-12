import { z } from "zod"
import { VenueDepositState } from "./enums"

/**
 * Main's own signature of an account's deposit address on a venue, `MainBybitDepositAddress` or
 * `MainBinanceDepositAddress`, with what it signed, nonce and deadline as decimal strings: Main's wallet checks it
 * recovers Main, under the venue's own type, before it takes the address.
 */
const signedVenueDeposit = z.object({
  owner: z.string(),
  account: z.string(),
  main: z.string(),
  depositAddress: z.string(),
  chainId: z.number(),
  nonce: z.string().regex(/^\d{1,78}$/),
  deadline: z.string().regex(/^\d{1,78}$/),
  signature: z.string(),
  signedAt: z.string(),
})

/**
 * Main's USDC deposit address on a venue as its setup shows it, Bybit's and Binance's alike: where it stands, its chain,
 * the address the venue shows now (null unread), and Main's signature of the one it signed (null before).
 */
const venueDepositView = z.object({
  state: z.enum(VenueDepositState),
  chainId: z.number(),
  read: z.string().nullable(),
  signed: signedVenueDeposit.nullable(),
})

const venueDepositAnswer = z.object({ deposit: venueDepositView })

export { signedVenueDeposit, venueDepositView, venueDepositAnswer }
