import type {
  GmxSubaccountApprovalFacts,
  GmxUsdcPermitFacts,
  LaMargeRequestContext,
  KeyDeletion,
  LaMargeSend,
  LaMargeTake,
  SignaturePayloadKind,
  SignatureRequestKind,
  SignatureRequestReason,
  SignatureStep,
} from "../../lebroker/accounts/model"
import type { Network, VenueId } from "../../lebroker/core/model"
import type { Address, Hex } from "viem"
import type { SignatureChainProps } from "./builders/types"
import type { ReadDepositAddress, SignableRequestProps } from "../types"

/** Typed data of any shape, bigints and all, as a venue's builder makes it. */
type WireProps = { typedData: unknown }

type RequestOfProps = {
  kind?: SignatureRequestKind
  venue?: string | null
  /** The typed data asked; ignored when `message` is given. */
  typedData?: unknown
  /** A personal message asked, in place of typed data. */
  message?: string
  accountId?: string
  walletChainId?: number | null
  reason?: SignatureRequestReason
  /** The LaMarge take the request names, beside its typed data or its message. */
  take?: LaMargeTake
  /** The LaMarge deployment the request says it's for: production's by default, none when null. */
  lamarge?: LaMargeRequestContext | null
  /** A LaMarge send's terms, beside its typed data; none by default. */
  send?: LaMargeSend
  /** The key a renewal says it deletes first, beside its typed data; none by default. */
  deletes?: KeyDeletion
  /** The request's place in a chain of signatures, beside its typed data or its message; none by default. */
  step?: SignatureStep
  /** The terms a GMX approval states beside its typed data; none by default. */
  gmxSubaccountApproval?: GmxSubaccountApprovalFacts
  /** The spender a GMX USDC permit states beside its typed data; none by default. */
  gmxUsdcPermit?: GmxUsdcPermitFacts
  /** The venue a withdrawal says it pays straight for Main, beside its typed data; none by default. */
  depositVenue?: VenueId | null
  /** That venue's address for Main, as the signing side read it from the venue; none read by default. */
  depositAddress?: ReadDepositAddress
  /** The recipients Main's signed address book approves, as the signing side read it: every sub-account by default, null for none read. */
  approvedRecipients?: readonly string[] | null
  /** The sub-accounts other users share with the user, as the service lists them: the fixtures' by default. */
  shared?: SignableRequestProps["shared"]
  /** When it was asked, in ms. */
  askedAt?: number
  /** When it's read, in ms: when it was asked, unless said. */
  now?: number
  /** Main's address, the signed-in user's. */
  main?: string
}

/** Typed data as a request's payload carries it. */
type WiredTypedData = Extract<SignableRequestProps["request"]["payload"], { kind: SignaturePayloadKind.TYPED_DATA }>["typedData"]

type RegistrationMessageProps = { accountIndex: number; apiKeyIndex: number }

/** A Hyperliquid transfer from Main to `destination`, the sub-account by default, read with these approved recipients. */
type TransferToProps = { approvedRecipients?: readonly string[] | null; destination?: Address }

/** `validUntil` and `nonce` in milliseconds. */
type ApproveAgentProps = {
  agentAddress: Address
  name: string
  validUntil: number
  nonce: number
  network: Network
} & SignatureChainProps

/** `amount` in USDC; `domain`: the destination's CCTP domain; `nonce` in milliseconds. */
type CctpSendProps = {
  destination: Address
  amount: number
  domain: number
  nonce: number
  network: Network
} & SignatureChainProps

/** `expiry`, `ts` in milliseconds. */
type CreateProxyProps = { proxy: Address; expiry: number; salt: number; ts: number }

type DepositWalletCall = { target: Address; value: bigint; data: Hex }

type DepositWalletBatchProps = { wallet: Address; nonce: bigint; deadline: bigint; calls: readonly DepositWalletCall[] }

export type {
  RegistrationMessageProps,
  RequestOfProps,
  TransferToProps,
  WiredTypedData,
  WireProps,
  ApproveAgentProps,
  CctpSendProps,
  CreateProxyProps,
  DepositWalletBatchProps,
}
