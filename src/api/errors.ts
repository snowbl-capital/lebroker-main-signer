import type { ApiErrorProps } from "./types"

/**
 * A call lebroker refused or didn't answer: its words, and its status; null when nothing answered. Its code where
 * lebroker gives one beside its words (`ApiRefusalCode`), which this signer acts on; null otherwise.
 */
class ApiError extends Error {
  readonly status: number | null
  readonly code: string | null

  constructor({ message, status, code = null }: ApiErrorProps) {
    super(message)
    this.status = status
    this.code = code
  }
}

export { ApiError }
