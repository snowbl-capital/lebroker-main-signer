import { afterEach, describe, expect, test } from "bun:test"
import { randomUUID } from "node:crypto"
import { rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { SentTransactionsError } from "./enums"
import { openSentTransactions } from "./sentTransactions"

const MAIN = "0x1111111111111111111111111111111111111111"
const TRANSACTION = {
  main: MAIN,
  requestId: "tx-1",
  chainId: 137,
  hash: `0x${"ab".repeat(32)}`,
  raw: "0x02f8",
} as const

const files: string[] = []

afterEach(async () => {
  await Promise.all(files.splice(0).map(path => rm(path, { force: true })))
})

function fileOf(): string {
  const path = join(tmpdir(), `main-signer-transactions-${randomUUID()}.json`)
  files.push(path)
  return path
}

describe("the record of the transactions sent", () => {
  test("keeps each on disk before it's sent, for the next run, until it's dropped", async () => {
    const path = fileOf()
    const sent = await openSentTransactions({ path })
    await sent.keep({ transaction: TRANSACTION })
    const reopened = await openSentTransactions({ path })
    expect(reopened.get({ main: MAIN.toUpperCase().replace("0X", "0x"), requestId: "tx-1" })).toEqual(TRANSACTION)
    expect(reopened.sentOf({ main: MAIN })).toEqual([TRANSACTION])
    await reopened.forget({ main: MAIN, requestId: "tx-1" })
    expect((await openSentTransactions({ path })).sentOf({ main: MAIN })).toEqual([])
  })

  test("a file this signer didn't write stops the start", async () => {
    const path = fileOf()
    await writeFile(path, JSON.stringify({ entries: [] }))
    await expect(openSentTransactions({ path })).rejects.toThrow(SentTransactionsError.MALFORMED)
  })
})
