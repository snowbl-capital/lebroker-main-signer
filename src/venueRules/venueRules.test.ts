import { describe, expect, test } from "bun:test"
import { SignatureRequestKind } from "../lebroker/accounts/model"
import { VenueId } from "../lebroker/core/model"
import { SignableRefusal } from "../signableRequest/enums"
import { signableRequest } from "../signableRequest/signableRequest"
import { requestOf } from "../signableRequest/testing/fixtures"
import { MAIN_VENUE_RULES } from "./testing/constants"
import { MainVenueRule } from "./testing/enums"

/** Typed data no venue asks: it reaches a venue's own rules, which refuse it, or the refusal of a venue with none. */
const ANY_TYPED_DATA = {
  domain: { name: "Any", version: "1", chainId: 42161 },
  types: { Any: [{ name: "any", type: "string" }] },
  primaryType: "Any",
  message: { any: "any" },
}

/** Every kind of request that names the venue it's asked on, as the browser's banner reads it. */
const VENUE_REQUEST_KINDS = [
  SignatureRequestKind.VENUE_SETUP,
  SignatureRequestKind.VENUE_RENEWAL,
  SignatureRequestKind.TRANSFER,
  SignatureRequestKind.WITHDRAWAL,
]

const RULED = Object.values(VenueId).map(venue => ({ venue, rule: MAIN_VENUE_RULES[venue] }))

describe("venue rules", () => {
  test.each(RULED.filter(ruled => ruled.rule === MainVenueRule.ALLOWED))("$venue's setup reaches its own rules", ruled => {
    const read = signableRequest(requestOf({ kind: SignatureRequestKind.VENUE_SETUP, venue: ruled.venue, typedData: ANY_TYPED_DATA }))
    expect(read.ok ? null : read.refusal).not.toBe(SignableRefusal.UNKNOWN_VENUE)
  })

  test.each(RULED.filter(ruled => ruled.rule === MainVenueRule.REFUSED))("refuses every request on $venue", ruled => {
    for (const kind of VENUE_REQUEST_KINDS) {
      const read = signableRequest(requestOf({ kind, venue: ruled.venue, typedData: ANY_TYPED_DATA }))
      expect(read.ok ? null : read.refusal).toBe(SignableRefusal.UNKNOWN_VENUE)
    }
  })
})
