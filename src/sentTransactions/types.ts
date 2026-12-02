import type { z } from "zod"
import type { sentTransaction } from "./schema"

/**
 * A transaction this signer sent for Main: the request it answers, its chain, its hash, and the transaction as Main's
 * key signed it, which is sent again as it is, never signed afresh. No key: a signed transaction is public once sent.
 */
type SentTransaction = z.output<typeof sentTransaction>

type ReadSentProps = { path: string }

type WriteSentProps = { path: string; transactions: readonly SentTransaction[] }

type OpenSentTransactionsProps = { path: string }

/** A Main wallet's request, by Main's address and the request's id. */
type SentKeyProps = { main: string; requestId: string }

type SentOfProps = { main: string }

type IsOfProps = SentKeyProps & { transaction: SentTransaction }

type KeepSentProps = { transaction: SentTransaction }

/**
 * The transactions this signer sent for Main, kept in a file across restarts: one is kept before it's sent, so a
 * request's transaction is sent once, whatever stops the signer meanwhile, and its hash reported again after.
 */
type SentTransactions = {
  get: (props: SentKeyProps) => SentTransaction | undefined
  /** Main's transactions kept: sent, their receipt not seen yet. */
  sentOf: (props: SentOfProps) => SentTransaction[]
  /** Keeps a transaction before it's sent; rejects when the file can't be written, and it must not be sent then. */
  keep: (props: KeepSentProps) => Promise<void>
  /** Drops a transaction once its receipt is seen: nothing is left to send or report for it. */
  forget: (props: SentKeyProps) => Promise<void>
}

export type {
  IsOfProps,
  KeepSentProps,
  OpenSentTransactionsProps,
  ReadSentProps,
  SentKeyProps,
  SentOfProps,
  SentTransaction,
  SentTransactions,
  WriteSentProps,
}
