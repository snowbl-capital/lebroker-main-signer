import { z } from "zod"
import { sessionUser } from "../lebroker/web/schema"

/** The session as lebroker's hosted service answers it: the user, whose id Main's proofs name, and the account shown. */
const sessionBody = z.object({
  user: sessionUser.nullable().optional(),
  accountId: z.string().nullable().optional(),
  address: z.string(),
  expiresAt: z.string(),
})

/** A refusal's words, as lebroker writes them, and its code where it gives one. */
const errorBody = z.object({ error: z.string(), code: z.string().optional() })

/**
 * The requests' list, each request read on its own after (`signatureRequestView`): one of a shape this signer doesn't
 * read is set aside and declined, never the whole list. The list's other fields aren't read.
 */
const signatureRequestsEnvelope = z.object({ requests: z.array(z.unknown()) })

/**
 * What can still be read of a request that doesn't read whole: enough to decline it, and to know whether it waits.
 * Each field is null when it doesn't read either.
 */
const requestIdentity = z.object({
  id: z.string().nullable().catch(null),
  kind: z.string().nullable().catch(null),
  venue: z.string().nullable().catch(null),
  state: z.string().nullable().catch(null),
  expiresAt: z.string().nullable().catch(null),
})

/**
 * The user's accounts and those shared with them, each read on its own after: one of a shape this signer doesn't read
 * is left out, so it's no destination, and the rest read. The list's other fields aren't read.
 */
const accountsEnvelope = z.object({ accounts: z.array(z.unknown()), shared: z.array(z.unknown()).default([]) })

/** What can still be read of an account that doesn't read whole: its id, null when that doesn't read either. */
const accountIdentity = z.object({ id: z.string().nullable().catch(null) })

/**
 * Main's address book, each entry as this signer reads it: only the message Main signed and its signature, checked
 * here, from which everything the entry says is read. The service's other fields, its own word, aren't read, so a
 * field it adds or changes never hides an entry; an entry without a message or a signature makes the whole book
 * unread, as a withdrawal left out would let an older approval hold.
 */
const signedEntry = z.object({ message: z.string(), signature: z.string() })

const addressBookEnvelope = z.object({ entries: z.array(signedEntry) })

export {
  accountIdentity,
  accountsEnvelope,
  addressBookEnvelope,
  errorBody,
  requestIdentity,
  sessionBody,
  signatureRequestsEnvelope,
  signedEntry,
}
