import type { TypedDataTypes } from "../../core/helpers/typedValueWithIntegers/types"
import type { SignRequest } from "../types"

type DigestOfProps = { request: SignRequest }

type MessageWithIntegersProps = { types: TypedDataTypes; primaryType: string; message: Record<string, unknown> }

export type { DigestOfProps, MessageWithIntegersProps }
