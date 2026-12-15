import type { Typed } from "@lamarge/sdk/protocol"

/** In tests: Lighter's owner message Main's wallet is asked for a LaMarge move, and the bridge the service sent beside it. */
type MessageAskProps = { message: string; bridge: unknown }

/** In tests: whom a move's Aster withdrawal to BSC pays. */
type BscWithdrawalProps = { account: string }

/** In tests: the withdrawal an Aster envelope carries, and the fee its message names instead, where a case changes it. */
type EnvelopeOfProps = { typed: Typed; fee?: string }

export type { BscWithdrawalProps, EnvelopeOfProps, MessageAskProps }
