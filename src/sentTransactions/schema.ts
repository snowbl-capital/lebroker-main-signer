import { isAddress, isHex, type Address, type Hex } from "viem"
import { z } from "zod"

const hex = z.custom<Hex>(value => typeof value === "string" && isHex(value))

/** One transaction this signer sent for Main, as it writes it: whose, for which request, on which chain, and as signed. */
const sentTransaction = z.strictObject({
  main: z.custom<Address>(value => typeof value === "string" && isAddress(value, { strict: false })),
  requestId: z.string().min(1),
  chainId: z.number().int().positive(),
  hash: hex,
  raw: hex,
})

/** The record's file, as this signer writes it. */
const sentTransactionsFile = z.strictObject({ transactions: z.array(sentTransaction) })

export { sentTransaction, sentTransactionsFile }
