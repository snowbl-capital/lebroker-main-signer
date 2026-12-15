import { DECIMAL_AMOUNT, MAX_WITHDRAWAL_FEE, PAYOUT_CHAINS, WITHDRAWAL_ENVELOPE_PARAMS } from "./constants"
import type { WithdrawalEnvelopeProps } from "./types"

/**
 * Whether `msg` is the envelope Aster relays an owner's withdrawal in (`WITHDRAWAL_ENVELOPE_PARAMS`), as `account`
 * signs it after the withdrawal itself in Aster's request domain at `chainId`: written exactly as `URLSearchParams`
 * writes it, naming `chainId` twice, a chain Aster pays out on, in the token it pays there; paid to `account` alone,
 * which is also its user and signer; at most `MAX_WITHDRAWAL_FEE` on top. It carries the withdrawal's own signature,
 * which Aster checks against these fields: it pays nowhere the withdrawal it carries doesn't.
 */
function withdrawalEnvelope({ msg, account, chainId }: WithdrawalEnvelopeProps): boolean {
  const params = new URLSearchParams(msg)
  const names = [...params.keys()]
  const chain = PAYOUT_CHAINS.find(listed => listed.chainId === chainId)
  const parties = [params.get("receiver"), params.get("user"), params.get("signer")]
  const fee = params.get("fee") ?? ""
  return (
    params.toString() === msg &&
    names.length === WITHDRAWAL_ENVELOPE_PARAMS.length &&
    names.every((name, index) => name === WITHDRAWAL_ENVELOPE_PARAMS[index]) &&
    chain !== undefined &&
    params.get("chainId") === String(chainId) &&
    params.get("signatureChainId") === String(chainId) &&
    params.get("asset") === chain.token &&
    DECIMAL_AMOUNT.test(params.get("amount") ?? "") &&
    DECIMAL_AMOUNT.test(fee) &&
    Number(fee) <= MAX_WITHDRAWAL_FEE &&
    parties.every(party => party?.toLowerCase() === account.toLowerCase())
  )
}

export { withdrawalEnvelope }
