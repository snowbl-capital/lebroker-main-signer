import { typedValueWithIntegers } from "../../core/model"
import type { MessageWithIntegersProps } from "./types"

/** The primary type's fields of a typed message, integers as bigints: only the fields the types name. */
function messageWithIntegers({ types, primaryType, message }: MessageWithIntegersProps): Record<string, unknown> {
  const fields = types[primaryType] ?? []
  return Object.fromEntries(
    fields.map(field => [field.name, typedValueWithIntegers({ types, type: field.type, value: message[field.name] })]),
  )
}

export { messageWithIntegers }
