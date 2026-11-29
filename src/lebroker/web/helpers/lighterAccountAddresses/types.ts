/** Lighter accounts, by their index, as a transfer's owner message names them. */
type LighterAccountAddressesProps = { indexes: readonly number[] }

type LighterAccountAddressProps = { index: number }

type AnswerProps = { index: number; owner: string }

export type { LighterAccountAddressProps, LighterAccountAddressesProps, AnswerProps }
