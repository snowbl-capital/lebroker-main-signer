import type { GmxRelayParams } from "../../types"

type Address = string

/** A permit as its owner signs it: the owner's next nonce, its deadline in seconds. */
type PermitTypedDataProps = { owner: Address; nonce: bigint; deadline: bigint }

type RelayParamsHashProps = { relayParams: GmxRelayParams }

export type { PermitTypedDataProps, RelayParamsHashProps }
