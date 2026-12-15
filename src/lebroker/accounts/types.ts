import type { VenueId } from "../core/model"
import type { TakeDestination } from "../signer/model"
import type { SignaturePayloadKind } from "./enums"

/** EIP-712 typed data as a browser wallet's `eth_signTypedData_v4` takes it: integers as decimal strings. */
type TypedDataPayload = {
  domain: Record<string, unknown>
  types: Record<string, readonly { name: string; type: string }[]>
  primaryType: string
  message: Record<string, unknown>
}

/**
 * A take's terms as LaMarge's API answered them, in its own field names: what its SDK checks a take's payment against.
 * `max_fee_bps`: the highest taker fee it accepts, absent without consent, which then pays none.
 */
type LaMargeTakeInput = {
  from: string
  to: string
  amount_in: string
  min_out: string
  max_fee_bps?: number | undefined
  destination?: TakeDestination | undefined
  recipient?: string | undefined
}

/** One fill of a take as LaMarge's API answered it: its maker's recipient, what it pays and delivers, and its windows. */
type LaMargeTakeFill = {
  id: string
  order_id: string
  sequence: number
  role: string
  from_venue: string
  to_venue: string
  amount_in: string
  amount_out: string
  payer: string
  maker_recipient: string
  taker_recipient: string
  swap_id: string
  hashlock: string
  pay_by: string
  t1: string
  t2: string
  delivery_to?: string | null | undefined
  /** The taker fee the fill carries, which its `swap_id` says too; absent from a request stored before fees. */
  taker_fee?: string | undefined
  destination?: TakeDestination | undefined
}

/**
 * The Lighter accounts a take's payment inside Lighter goes between, by index, as LaMarge's request named them: the
 * payer's, and the fill's maker recipient's, which the executor's SDK read on Lighter's public API before asking Main.
 */
type LaMargeLighterAccounts = { from_account_index: number; to_account_index: number }

/**
 * The LaMarge take a payment inside a venue settles, as LaMarge's API answered it: what the signature is checked
 * against, the maker's recipient it pays among it; `lighter`, for a payment inside Lighter, the accounts it goes
 * between. Only a take's payment carries it.
 */
type LaMargeTake = { input: LaMargeTakeInput; fills: LaMargeTakeFill[]; lighter?: LaMargeLighterAccounts | undefined }

/**
 * The LaMarge deployment a request is for, as the executor's mover works with it: its app's origin, which Main's
 * sign-in must name and whose Aster agent name an approval must carry; and, for the registration of LaMarge's key on
 * Lighter, Main's master account index as the executor read it on Lighter for Main's address.
 */
type LaMargeRequestContext = { appOrigin: string; lighterAccountIndex?: number | undefined }

/** A Polymarket operation as LaMarge prepared it, its strings exactly as sent: what its typed data's `data` hashes. */
type LaMargeOp = { type: string; args: { account: string; token: string; amount: string; to: string } }

/**
 * A LaMarge send from Main to another of the user's accounts on the same venue, as the mover asked LaMarge for it:
 * the venue, by LaMarge's id, the recipient, the exact amount in the venue token's base units, and on Polymarket the
 * operation whose hash Main's wallet signs. The service's word: the signing side holds the recipient to the user's own
 * accounts, and rebuilds and checks what's signed against the rest (`checkSend`).
 */
type LaMargeSend = { venue: string; recipient: string; amount: string; op?: LaMargeOp | undefined }

/**
 * LaMarge's attestation of a request it asks Main to sign, as LaMarge sent it: its attester's signature over the hash
 * Main's wallet signs and, for a take's payment, the take's terms (where it delivers, to whom, how much, until when).
 * The service's word only: the signing side verifies it against LaMarge's pinned attester before it reads its terms.
 */
type LaMargeAttestation = { signature: string; terms?: Record<string, unknown> | undefined }

/**
 * A key of lebroker's that Main's signature deletes on a venue, as a Polymarket Perps proxy whose deletion is signed as
 * a hash alone: the signing side rebuilds that hash from it before it signs.
 */
type KeyDeletion = { venue: VenueId; key: string }

/**
 * Main's approval of lebroker's GMX subaccount, beside the typed data it signs: the subaccount key, until when (ms),
 * how many order actions it may take, and the chain Main's wallet signs on.
 */
type GmxSubaccountApprovalFacts = { subaccount: string; expiresAt: number; maxAllowedCount: number; chainId: number }

/** Main's USDC permit for GMX's Router, beside the typed data it signs: the spender it names, and the chain. */
type GmxUsdcPermitFacts = { spender: string; chainId: number }

/**
 * Where a request stands in a chain of signatures asked one after another for the same subject, as a renewal's
 * deletions of older keys before the new one's approval: its place, from 1, and how many the chain asks in all.
 */
type SignatureStep = { index: number; total: number }

/**
 * What Main's wallet signs for a request; `deletes`, for a venue's renewal, the old key it deletes first; `step`, for
 * one of a chain of signatures, its place in it; `take`, for a LaMarge take's payment inside a venue, the take it pays;
 * `lamarge`, for a LaMarge request, the deployment it's for; `send`, for a LaMarge send to another of the user's
 * accounts, its terms; `depositVenue`, for a withdrawal paid straight into a venue's deposit address for Main, which
 * opens Main's account
 * there, that venue: the signing side reads the address itself from the venue before it signs, never the request's word;
 * `attestation`, for a LaMarge request LaMarge attests, its attestation, which the signing side verifies;
 * `gmxSubaccountApproval`, for GMX's setup or renewal on Main, what the approval gives; `gmxUsdcPermit`, for GMX's
 * setup on Main where its wallet gave GMX's Router no allowance, the permit's spender.
 */
type SignaturePayload =
  | {
      kind: SignaturePayloadKind.TRANSACTION
      transaction: { chainId: number; to: `0x${string}`; data: `0x${string}` }
      /** A LaMarge move's Relay bridge the transaction approves or deposits for, read by the signer's own schema. */
      bridge?: unknown
      /** Bybit or Binance, where that bridge pays the deposit address Main signed there. */
      depositVenue?: VenueId | undefined
      step?: SignatureStep | undefined
    }
  | {
      kind: SignaturePayloadKind.TYPED_DATA
      typedData: TypedDataPayload
      take?: LaMargeTake | undefined
      lamarge?: LaMargeRequestContext | undefined
      depositVenue?: VenueId | undefined
      send?: LaMargeSend | undefined
      deletes?: KeyDeletion | undefined
      step?: SignatureStep | undefined
      attestation?: LaMargeAttestation | undefined
      gmxSubaccountApproval?: GmxSubaccountApprovalFacts | undefined
      gmxUsdcPermit?: GmxUsdcPermitFacts | undefined
      /** A LaMarge move's Relay bridge the typed data maps a nonce for or sends to, read by the signer's own schema. */
      bridge?: unknown
    }
  | {
      kind: SignaturePayloadKind.PERSONAL_MESSAGE
      message: string
      take?: LaMargeTake | undefined
      lamarge?: LaMargeRequestContext | undefined
      /** For Main's Lighter fast withdrawal straight into a venue's deposit address for Main, that venue. */
      depositVenue?: VenueId | undefined
      step?: SignatureStep | undefined
      attestation?: LaMargeAttestation | undefined
      /** A LaMarge move's bridge out of Lighter its transfer to Relay pays, read by the signer's own schema. */
      bridge?: unknown
    }

export type {
  GmxSubaccountApprovalFacts,
  GmxUsdcPermitFacts,
  KeyDeletion,
  LaMargeAttestation,
  LaMargeLighterAccounts,
  LaMargeOp,
  LaMargeRequestContext,
  LaMargeSend,
  LaMargeTake,
  LaMargeTakeFill,
  LaMargeTakeInput,
  SignaturePayload,
  SignatureStep,
  TypedDataPayload,
}
