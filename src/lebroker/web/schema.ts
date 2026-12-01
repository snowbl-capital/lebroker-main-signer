import { z } from "zod"
import { AccountKind, AccountState, UserAccess, WalletKind } from "../accounts/model"

/** Who signed in to the hosted service: their id, Main's address, their wallet's kind and their access. */
const sessionUser = z.object({
  id: z.string(),
  address: z.string(),
  walletKind: z.enum(WalletKind),
  access: z.enum(UserAccess),
})

/** One of the user's accounts as the service shows it: never its key. Its address is null only while it's made. */
const accountView = z.object({
  id: z.string(),
  name: z.string(),
  kind: z.enum(AccountKind),
  slot: z.number().nullable(),
  address: z.string().nullable(),
  state: z.enum(AccountState),
  active: z.boolean(),
})

/**
 * What a grantee may do on a sub-account shared with them, feature by feature. This signer never reads the features
 * (a grant is its grantor's word alone, and a send to a shared sub-account needs Main's address book), so a feature or
 * an access lebroker adds never hides the account: they're read as given, unchecked (`grantPolicies` is the web's).
 */
const sharedAccess = z.object({ ownerAddress: z.string(), policies: z.record(z.string(), z.unknown()) })

/** A sub-account another user shares with this one: its owner's Main, and what this user may do there. */
const sharedAccountView = accountView.extend({
  ...sharedAccess.shape,
  // The owner's Main, where a move of funds from it goes; null when the owner has none open.
  ownerMainId: z.string().nullable(),
})

export { accountView, sessionUser, sharedAccess, sharedAccountView }
