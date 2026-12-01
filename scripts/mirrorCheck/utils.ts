import type { WithLfProps } from "./types"

/**
 * A file's text with LF line endings: a checkout made with `core.autocrlf` reads CRLF, which would make every
 * declaration differ from lebroker's.
 */
function withLf({ text }: WithLfProps): string {
  return text.replaceAll("\r\n", "\n")
}

export { withLf }
