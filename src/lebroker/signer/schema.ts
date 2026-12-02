import { MAX_FEE_BPS } from "@lamarge/sdk/protocol"
import { isAddress, isHex, type Address, type Hex } from "viem"
import { z } from "zod"
import { MAX_ENDPOINT_LENGTH, MAX_MESSAGE_LENGTH, MAX_WITHDRAWAL_NONCE_LENGTH, UNSIGNED_DECIMAL } from "./constants"
import { MessageKind, SignRequestKind, VenueId } from "./enums"
import { TakeDestination } from "./lamargePolicy/enums"
import { SourceDex } from "./relayPolicy/enums"
import type { OpWire } from "./types"

/** An EVM address, in any case: every schema of the signer reads one so. */
const address = z.custom<Address>(value => typeof value === "string" && isAddress(value, { strict: false }))

const hex = z.custom<Hex>(value => typeof value === "string" && isHex(value))

const keyId = z.string().min(1).max(256)

const json = z.record(z.string(), z.json())

/**
 * A LaMarge take as its API answered lebroker's mover, in its own field names: what a sub-account's payment of it inside
 * Aster or Lighter is checked against by LaMarge's SDK. It comes from the service, as Main's comes to its wallet:
 * no maker signs it. Paid inside Lighter, the accounts its transfer goes between, as the SDK read them on Lighter.
 */
/**
 * Main's address-book entry approving the recipient a transfer names, as Main's wallet signed it (EIP-191), its text
 * whole: what lets a sub-account pay another owner's sub-account. The signer reads and checks it itself.
 */
const recipientApproval = z.strictObject({ message: z.string().min(1).max(MAX_MESSAGE_LENGTH), signature: hex })

const laMargeTake = z.strictObject({
  input: z.strictObject({
    from: z.string(),
    to: z.string(),
    amount_in: z.string(),
    min_out: z.string(),
    /** The most taker fee the take accepts, in basis points: never above LaMarge's most (`MAX_FEE_BPS`). */
    max_fee_bps: z.number().int().nonnegative().max(MAX_FEE_BPS).optional(),
    destination: z.enum(TakeDestination).optional(),
    recipient: z.string().optional(),
  }),
  fills: z.array(
    z.strictObject({
      id: z.string(),
      order_id: z.string(),
      sequence: z.number().int(),
      role: z.string(),
      from_venue: z.string(),
      to_venue: z.string(),
      amount_in: z.string(),
      amount_out: z.string(),
      payer: z.string(),
      maker_recipient: z.string(),
      taker_recipient: z.string(),
      swap_id: z.string(),
      hashlock: z.string(),
      pay_by: z.string(),
      t1: z.string(),
      t2: z.string(),
      delivery_to: z.string().nullable().optional(),
      /** The taker fee the fill carries, which LaMarge's SDK checks against its `swap_id` and the take's consent. */
      taker_fee: z.string(),
      destination: z.enum(TakeDestination).optional(),
    }),
  ),
  lighter: z
    .strictObject({ from_account_index: z.number().int().nonnegative(), to_account_index: z.number().int().nonnegative() })
    .optional(),
})

/**
 * Main's `MainBybitDepositAddress` signature of an account's Bybit deposit address, as the host keeps it: what a
 * payment into that account's Bybit may pay, a Lighter fast withdrawal's, a sub-account's Hyperliquid withdrawal's or
 * its LaMarge take's delivery. The signer recovers it; the host's word for the address is never taken.
 */
const bybitDepositProof = z.strictObject({
  owner: z.string().min(1),
  account: z.string().min(1),
  main: address,
  depositAddress: address,
  chainId: z.number().int().positive(),
  nonce: z.string().regex(UNSIGNED_DECIMAL),
  deadline: z.string().regex(UNSIGNED_DECIMAL),
  signature: hex,
})

/**
 * Main's `MainWithdrawal` authorization, as its wallet signed it: what lets a sub-account pay a LaMarge take or a Relay
 * bridge delivering to another recipient than itself, a wallet delivery of `token` on `chainId`, of at most `maxAmount`
 * in that token's base units, before `deadline`, in seconds. The signer recovers it; the host's word for the recipient
 * is never taken.
 */
const withdrawalAuthorization = z.strictObject({
  owner: z.string().min(1),
  account: z.string().min(1),
  main: address,
  recipient: address,
  chainId: z.number().int().positive(),
  token: address,
  maxAmount: z.string().regex(UNSIGNED_DECIMAL),
  nonce: z.string().min(1).max(MAX_WITHDRAWAL_NONCE_LENGTH),
  deadline: z.number().int().positive(),
  signature: hex,
})

/** An end of a LaMarge move: a venue account, or a wallet token on a chain. */
const moveEndpoint = z.strictObject({
  venue: z.string().min(1),
  chain_id: z.number().int().positive().optional(),
  token: address.optional(),
})

/**
 * The Relay bridge a request signs or sends for, as part of a LaMarge move: the move's terms as LaMarge recorded them,
 * the part in the origin token's base units, the payer's wallet it leaves from instead of the origin, and Relay's order
 * as LaMarge quoted it. The signer checks the order against the terms itself and rebuilds what it signs from them.
 */
const relayBridge = z.strictObject({
  terms: z.strictObject({
    from: moveEndpoint,
    to: moveEndpoint,
    amount_in: z.string().regex(UNSIGNED_DECIMAL),
    min_out: z.string().regex(UNSIGNED_DECIMAL),
    payer: address,
    recipient: z.string().min(1),
  }),
  amountIn: z.string().regex(UNSIGNED_DECIMAL),
  fromWallet: z.strictObject({ chain_id: z.number().int().positive(), token: address }).optional(),
  /** A HyperCore origin's dex, which its `SendAsset` leaves from; perps where the service names none. */
  sourceDex: z.enum(SourceDex).optional(),
  order: json,
})

const typedDataRequest = z.strictObject({
  kind: z.literal(SignRequestKind.TYPED_DATA),
  domain: z.strictObject({
    name: z.string().optional(),
    version: z.string().optional(),
    chainId: z.coerce.number().int().nonnegative().optional(),
    verifyingContract: address.optional(),
    salt: hex.optional(),
  }),
  types: z.record(z.string(), z.array(z.strictObject({ name: z.string(), type: z.string() }))),
  primaryType: z.string(),
  message: json,
  /** The key a transfer or an approval names, so the signer reads its facts rather than trusting the request. */
  destinationKeyId: keyId.optional(),
  /** Main's approval of the destination, when it's another owner's sub-account. */
  recipientApproval: recipientApproval.optional(),
  /**
   * The venue endpoint an Aster agent's request goes to, such as `/order`: Aster signs only the query, so the signer
   * checks the query against the parameters of the endpoint named here.
   */
  endpoint: z.string().min(1).max(MAX_ENDPOINT_LENGTH).optional(),
  /** The LaMarge take a sub-account's transfer inside Aster pays its maker. */
  take: laMargeTake.optional(),
  /**
   * The venue whose deposit address a sub-account's Hyperliquid withdrawal pays straight: the signer reads
   * that address from the venue itself, for the key's own address, before signing.
   */
  depositVenue: z.enum(VenueId).optional(),
  /**
   * Main's signature of the sub-account's Bybit deposit address: what its Hyperliquid withdrawal into Bybit, or its
   * LaMarge take's delivery, may pay, on the chain Main signed it for. The signer checks it itself.
   */
  bybitDeposit: bybitDepositProof.optional(),
  /** The Relay bridge a nonce mapping or a `SendAsset` to Relay's depository is for. */
  bridge: relayBridge.optional(),
  /** Main's authorization of the withdrawal a LaMarge take's payment or a bridge delivers to. The signer checks it itself. */
  withdrawal: withdrawalAuthorization.optional(),
})

const hyperliquidL1Request = z.strictObject({
  kind: z.literal(SignRequestKind.HYPERLIQUID_L1),
  /** Kept as sent: Hyperliquid hashes the action's keys in their order. */
  action: json,
  nonce: z.number().int().nonnegative(),
  expiresAfter: z.number().int().nonnegative().optional(),
})

const opWire: z.ZodType<OpWire> = z.lazy(() => z.union([z.boolean(), z.number(), z.string(), z.array(opWire)]))

const polymarketOpRequest = z.strictObject({
  kind: z.literal(SignRequestKind.POLYMARKET_OP),
  /** The command's type, then its arguments, absent fields already dropped. */
  op: z.tuple([z.string()], opWire),
  salt: z.number().int().nonnegative(),
  ts: z.number().int().nonnegative(),
  /** The sub-account key an owner's internal transfer names, when it isn't Main, so the signer reads its facts. */
  destinationKeyId: keyId.optional(),
  /** Main's approval of the destination, when it's another owner's sub-account. */
  recipientApproval: recipientApproval.optional(),
})

const personalMessageRequest = z.strictObject({
  kind: z.literal(SignRequestKind.PERSONAL_MESSAGE),
  messageKind: z.enum(MessageKind),
  message: z.string().min(1).max(MAX_MESSAGE_LENGTH),
  /** The Lighter key a registration names, so the signer reads its record rather than trusting the message. */
  destinationKeyId: keyId.optional(),
  /** The LaMarge take a sub-account's transfer inside Lighter pays its maker. */
  take: laMargeTake.optional(),
  /**
   * Main's signature of the sub-account's Bybit deposit address: what that take may deliver to, on the chain Main signed
   * it for. The signer checks it itself.
   */
  bybitDeposit: bybitDepositProof.optional(),
  /** Main's authorization of the withdrawal that take delivers to. The signer checks it itself. */
  withdrawal: withdrawalAuthorization.optional(),
})

/** A whole number in decimal, as a transaction's amounts and gas travel: within 2^256. */
const decimalInteger = z.string().regex(UNSIGNED_DECIMAL)

const chainTransferRequest = z.strictObject({
  kind: z.literal(SignRequestKind.CHAIN_TRANSFER),
  chainId: z.number().int().positive(),
  /**
   * The ERC-20 token's contract; none for the chain's own token, its gas, sent as the transaction's value, which the
   * policy refuses every key.
   */
  token: address.optional(),
  to: address,
  /** In the token's smallest unit: wei for the chain's own token. */
  amount: decimalInteger,
  /** The sending address's nonce on that chain. */
  nonce: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  gas: decimalInteger,
  /** In wei. */
  maxFeePerGas: decimalInteger,
  maxPriorityFeePerGas: decimalInteger,
  /** The sub-account key `to` names, when it isn't Main. */
  destinationKeyId: keyId.optional(),
  /**
   * The venue whose deposit address `to` is: its own contract, or the address it gives for this key's address,
   * which the signer reads from the venue itself before signing.
   */
  depositVenue: z.enum(VenueId).optional(),
})

const contractCallRequest = z.strictObject({
  kind: z.literal(SignRequestKind.CONTRACT_CALL),
  chainId: z.number().int().positive(),
  to: address,
  /** The call's ABI-encoded data, which the policy decodes against the calls it knows. */
  data: hex,
  /**
   * The chain's own token the call carries, in wei; none carries none. The policy refuses any to every key.
   */
  value: decimalInteger.optional(),
  nonce: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  gas: decimalInteger,
  maxFeePerGas: decimalInteger,
  maxPriorityFeePerGas: decimalInteger,
  /** The Relay bridge an `approve` of Relay's depository or a `depositErc20` into it is for. */
  bridge: relayBridge.optional(),
  /** Main's signature of the account's Bybit deposit address, which that bridge may pay. */
  bybitDeposit: bybitDepositProof.optional(),
  /** Main's authorization of the withdrawal that bridge delivers to. The signer checks it itself. */
  withdrawal: withdrawalAuthorization.optional(),
})

/** GMX's `RelayParams` (gmx-synthetics `IRelayUtils.sol`), integers in decimal, as its API prepares them. */
const gmxRelayParams = z.strictObject({
  oracleParams: z.strictObject({ tokens: z.array(address), providers: z.array(address), data: z.array(hex) }),
  externalCalls: z.strictObject({
    sendTokens: z.array(address),
    sendAmounts: z.array(decimalInteger),
    externalCallTargets: z.array(address),
    externalCallDataList: z.array(hex),
    refundTokens: z.array(address),
    refundReceivers: z.array(address),
  }),
  tokenPermits: z.array(
    z.strictObject({
      owner: address,
      spender: address,
      value: decimalInteger,
      deadline: decimalInteger,
      v: z.number().int().min(0).max(255),
      r: hex,
      s: hex,
      token: address,
    }),
  ),
  fee: z.strictObject({ feeToken: address, feeAmount: decimalInteger, feeSwapPath: z.array(address) }),
  userNonce: decimalInteger,
  deadline: decimalInteger,
  desChainId: decimalInteger,
  /** The hash of an ERC-6492 signature's wrapper, which the relay parameters' hash covers. */
  eip6492SignatureWrapperHash: hex,
})

const gmxRelayRequest = z.strictObject({
  kind: z.literal(SignRequestKind.GMX_RELAY),
  typedData: z.strictObject({
    domain: z.strictObject({ name: z.string(), version: z.string(), chainId: z.number().int().positive(), verifyingContract: address }),
    types: z.record(z.string(), z.array(z.strictObject({ name: z.string(), type: z.string() }))),
    primaryType: z.string(),
    message: json,
  }),
  /** The relay parameters whole: the message carries only their hash, which the signer recomputes from them. */
  relayParams: gmxRelayParams,
})

/** A USDC permit for GMX's Router: its owner, the owner's nonce, its deadline in seconds. The rest is the signer's own. */
const gmxPermitRequest = z.strictObject({
  kind: z.literal(SignRequestKind.GMX_PERMIT),
  owner: address,
  nonce: decimalInteger,
  deadline: z.number().int().positive(),
})

const signRequest = z.discriminatedUnion("kind", [
  typedDataRequest,
  hyperliquidL1Request,
  polymarketOpRequest,
  personalMessageRequest,
  chainTransferRequest,
  contractCallRequest,
  gmxRelayRequest,
  gmxPermitRequest,
])

export {
  address,
  bybitDepositProof,
  chainTransferRequest,
  contractCallRequest,
  decimalInteger,
  gmxPermitRequest,
  gmxRelayParams,
  gmxRelayRequest,
  hex,
  hyperliquidL1Request,
  json,
  keyId,
  laMargeTake,
  moveEndpoint,
  opWire,
  personalMessageRequest,
  polymarketOpRequest,
  recipientApproval,
  relayBridge,
  signRequest,
  typedDataRequest,
  withdrawalAuthorization,
}
