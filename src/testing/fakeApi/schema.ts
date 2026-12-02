import type { Hex } from "viem"
import { z } from "zod"

const hex = z.custom<Hex>(value => typeof value === "string" && /^0x[0-9a-fA-F]*$/.test(value))

const signInBody = z.object({ message: z.string(), signature: hex })

const declineBody = z.strictObject({ reason: z.string().min(1).max(300) })

/** A signature, or a transaction's hash for a request that asks one of Main's wallet. */
const signBody = z.strictObject({
  signature: z.custom<Hex>(value => typeof value === "string" && /^0x(?:[0-9a-fA-F]{130}|[0-9a-fA-F]{64})$/.test(value)),
})

export { declineBody, signBody, signInBody }
