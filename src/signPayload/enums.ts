enum SignPayloadError {
  /** The typed data names another chain than the one its allowlist allows: never signed. */
  NOT_ALLOWED_CHAIN = "This request names a chain lebroker never signs on: nothing was signed.",
  /** A transaction to send: Main's wallet sends it (`walletChains`), it's no payload to sign. */
  TRANSACTION = "This request asks for a transaction, which is sent, not signed here: nothing was signed.",
}

export { SignPayloadError }
