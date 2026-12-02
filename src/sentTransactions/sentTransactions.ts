import { readFile, rename, writeFile } from "node:fs/promises"
import { RECORD_FILE_MODE, RECORD_TEMP_SUFFIX } from "../addressBookRecord/constants"
import { SentTransactionsError } from "./enums"
import { sentTransactionsFile } from "./schema"
import type { IsOfProps, OpenSentTransactionsProps, ReadSentProps, SentTransaction, SentTransactions, WriteSentProps } from "./types"

/** The transactions the file keeps; none before the first is kept. A file this signer didn't write stops the start. */
async function readSent({ path }: ReadSentProps): Promise<SentTransaction[]> {
  let text: string
  try {
    text = await readFile(path, "utf8")
  } catch (error) {
    if (error instanceof Error && Reflect.get(error, "code") === "ENOENT") {
      return []
    }
    throw error
  }
  let read: unknown
  try {
    read = JSON.parse(text)
  } catch {
    throw new Error(SentTransactionsError.MALFORMED)
  }
  const parsed = sentTransactionsFile.safeParse(read)
  if (!parsed.success) {
    throw new Error(SentTransactionsError.MALFORMED)
  }
  return parsed.data.transactions
}

/** The whole record, written beside the file first, then put in its place: a cut write leaves the last one whole. */
async function writeSent({ path, transactions }: WriteSentProps): Promise<void> {
  const temp = `${path}${RECORD_TEMP_SUFFIX}`
  await writeFile(temp, `${JSON.stringify({ transactions }, null, 2)}\n`, { mode: RECORD_FILE_MODE })
  await rename(temp, path)
}

/** Whether a kept transaction is a request's of Main's. */
function isOf({ transaction, main, requestId }: IsOfProps): boolean {
  return transaction.main.toLowerCase() === main.toLowerCase() && transaction.requestId === requestId
}

/**
 * The transactions this signer sent for Main, kept in a file across restarts, as the web keeps the one a request asked
 * of Main's wallet: one is written before it's sent, so a restart reports the same hash again and never sends a second
 * one; it's dropped once its receipt is seen. Shared by every wallet's signer, one write at a time.
 */
async function openSentTransactions({ path }: OpenSentTransactionsProps): Promise<SentTransactions> {
  const kept = await readSent({ path })
  let writing: Promise<void> = Promise.resolve()
  function write(): Promise<void> {
    const snapshot = [...kept]
    writing = writing.catch(() => undefined).then(() => writeSent({ path, transactions: snapshot }))
    return writing
  }
  return {
    get: ({ main, requestId }) => kept.find(transaction => isOf({ transaction, main, requestId })),
    sentOf: ({ main }) => kept.filter(transaction => transaction.main.toLowerCase() === main.toLowerCase()),
    keep: async ({ transaction }) => {
      kept.push(transaction)
      try {
        await write()
      } catch (error) {
        // Not on disk, so not sent: a restart couldn't tell it was.
        kept.splice(kept.indexOf(transaction), 1)
        throw error
      }
    },
    forget: async ({ main, requestId }) => {
      const at = kept.findIndex(transaction => isOf({ transaction, main, requestId }))
      if (at < 0) {
        return
      }
      kept.splice(at, 1)
      await write()
    },
  }
}

export { openSentTransactions }
