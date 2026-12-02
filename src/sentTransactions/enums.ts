// Never quote the file's contents back: its name and what's wrong with it are enough.
enum SentTransactionsError {
  MALFORMED = "MAIN_TRANSACTIONS_FILE isn't a record of transactions this signer writes: move it away only once none of them still waits on lebroker, or one may be sent twice",
}

export { SentTransactionsError }
