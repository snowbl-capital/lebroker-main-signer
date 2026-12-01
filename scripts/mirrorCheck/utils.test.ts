import { describe, expect, test } from "bun:test"
import { withLf } from "./utils"

describe("withLf", () => {
  test("reads a CRLF checkout as lebroker's LF files", () => {
    expect(withLf({ text: "const a = 1\r\n\r\nexport { a }\r\n" })).toBe("const a = 1\n\nexport { a }\n")
  })
})
