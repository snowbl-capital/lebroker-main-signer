import { describe, expect, test } from "bun:test"
import { z } from "zod"
import { issuesText, readItems } from "./readItems"

const item = z.object({ id: z.string(), kind: z.enum(["a", "b"]), nested: z.object({ value: z.number() }) })

describe("readItems", () => {
  test("reads the items that read, and sets the others aside with their issues", () => {
    const listed = readItems({
      items: [
        { id: "1", kind: "a", nested: { value: 1 } },
        { id: "2", kind: "c", nested: { value: 2 } },
        { id: "3", kind: "b", nested: { value: "secret-looking" } },
        "not an object",
      ],
      schema: item,
    })
    expect(listed.read.map(own => own.id)).toEqual(["1"])
    expect(listed.unreadable.map(own => [own.index, own.issues])).toEqual([
      [1, [{ path: "kind", code: "invalid_value" }]],
      [2, [{ path: "nested.value", code: "invalid_type" }]],
      [3, [{ path: "(item)", code: "invalid_type" }]],
    ])
  })

  test("tells paths and codes alone, never a value", () => {
    const listed = readItems({ items: [{ id: "1", kind: "0xdeadbeef", nested: { value: 1 } }], schema: item })
    const text = issuesText({ issues: listed.unreadable[0]?.issues ?? [] })
    expect(text).toBe("kind:invalid_value")
    expect(text).not.toContain("deadbeef")
  })
})
