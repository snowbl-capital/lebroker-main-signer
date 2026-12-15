import { VenueId } from "../core/model"

/** What the account process asks the signer to sign. It never sends a hash: the signer computes the digest itself. */
enum SignRequestKind {
  /** EIP-712 typed data, shown in full. */
  TYPED_DATA = "typedData",
  /** A Hyperliquid L1 action, which the signer hashes into Hyperliquid's phantom agent. */
  HYPERLIQUID_L1 = "hyperliquidL1",
  /** A Polymarket command, which the signer hashes into Polymarket's `Op`. */
  POLYMARKET_OP = "polymarketOp",
  /** An EIP-191 personal message of a known kind. */
  PERSONAL_MESSAGE = "personalMessage",
  /** A Lighter transaction, signed with the account's Lighter key, which only the signer decrypts. */
  LIGHTER_TX = "lighterTx",
  /**
   * A token transfer on an EVM chain, as an EIP-1559 transaction the signer builds itself: a withdrawal's forward from
   * the address it reached to Main, or a deposit into a venue. Its gas is the caller's, within a cap.
   */
  CHAIN_TRANSFER = "chainTransfer",
  /**
   * A contract call on an EVM chain, as an EIP-1559 transaction the signer builds itself: a sub-account's to Aster's
   * vault, approved then its `depositFor` the key's own address. Its gas is the caller's, within a cap.
   */
  CONTRACT_CALL = "contractCall",
  /**
   * A Bybit REST request, in its parts, signed with the account's Bybit RSA key, which only the signer decrypts: the
   * signer checks it, then builds the text Bybit's signature covers itself.
   */
  BYBIT_REQUEST = "bybitRequest",
  /** A Bybit private feed's sign-in, `GET/realtime<expires>`, signed with the account's Bybit RSA key. */
  BYBIT_LOGIN = "bybitLogin",
  /**
   * A Binance REST request, in its parts, signed with the account's Binance RSA key, which only the signer decrypts: the
   * signer checks it, then builds the query Binance's signature covers itself.
   */
  BINANCE_REQUEST = "binanceRequest",
  /**
   * A GMX express order's typed data, relayed gaslessly, with the relay parameters its message signs only the hash of:
   * the signer hashes them itself and checks both.
   */
  GMX_RELAY = "gmxRelay",
  /**
   * A USDC permit for GMX's Router by the key's own address on Arbitrum: the signer builds it itself, all of the
   * account's USDC to that one spender, and holds it to GMX's hour.
   */
  GMX_PERMIT = "gmxPermit",
}

enum MessageKind {
  /** A sign-in with Ethereum message (EIP-4361). */
  SIWE = "siwe",
  /** Lighter's API key registration, signed by the account's address. */
  LIGHTER_REGISTRATION = "lighterRegistration",
  /** Lighter's registration of LaMarge's key on the account, signed by the account's address for LaMarge's setup. */
  LAMARGE_LIGHTER_KEY = "lamargeLighterKey",
  /** Lighter's owner message for a LaMarge take paid inside Lighter, to the maker who fills it. */
  LAMARGE_LIGHTER_TAKE = "lamargeLighterTake",
  /** Lighter's owner message for a LaMarge move's bridge out of Lighter: a transfer to Relay's account. */
  LAMARGE_LIGHTER_BRIDGE = "lamargeLighterBridge",
}

/**
 * A venue whose USDC deposit address, on a chain, Main signs for an account (`VenueDepositProof`): the signer reads
 * neither venue, so only Main's word binds it. Values as `VenueId`'s.
 */
enum DepositProofVenue {
  BYBIT = "bybit",
  BINANCE = "binance",
}

/** Why the signer refused: the only text it answers with, never a key or a stack. */
enum Refusal {
  INVALID_REQUEST = "The request doesn't match any request the signer takes.",
  UNKNOWN_KEY = "The key isn't one of leneutre's signing keys.",
  UNKNOWN_DESTINATION = "The destination key isn't one of leneutre's signing keys.",
  ROLE_NOT_ALLOWED = "This key's role can't sign this request.",
  VENUE_MISMATCH = "This key belongs to another venue.",
  TYPED_DATA_NOT_ALLOWED = "This typed data isn't on the signer's list.",
  ACTION_NOT_ALLOWED = "This Hyperliquid action isn't on the signer's list.",
  OP_NOT_ALLOWED = "This Polymarket op isn't on the signer's list.",
  OWNER_OP_NOT_ALLOWED = "A sub-account's own key signs only Polymarket's internal transfer, builder approval and its own proxies' deletion: its proxy signs the other ops.",
  POLYMARKET_TRANSFER_NOT_ALLOWED = "A Polymarket internal transfer is signed only from the key's own account, in pUSD, for a decimal amount.",
  BUILDER_NOT_ALLOWED = "A Polymarket builder approval is signed only for leneutre's own builder, at the platform's most fee, at a version from 1.",
  WRONG_NETWORK = "This action names a network the signer doesn't sign for.",
  ABSTRACTION_NOT_ALLOWED = "A Hyperliquid account's mode is set only to unified, by its own key, for its own address.",
  DESTINATION_NOT_ALLOWED = "Funds can only go to the account's Main, to another sub-account of the same owner, or to a recipient Main's address book approves.",
  AGENT_NOT_ALLOWED = "An agent approval can only name a trading, conversion or withdrawal agent key of the same account, under its kind's own name and permissions.",
  PROXY_NOT_ALLOWED = "A proxy approval or deletion can only name a proxy key of the same account.",
  MESSAGE_NOT_ALLOWED = "This message isn't one the signer signs.",
  SIWE_DOMAIN_NOT_ALLOWED = "This sign-in message names a domain, an address, a chain or an expiry the signer doesn't sign for.",
  NO_LIGHTER_KEYS = "This signer holds no Lighter keys.",
  LIGHTER_REFUSED = "Lighter's signer refused this transaction.",
  REGISTRATION_NOT_ALLOWED = "A Lighter registration can only name a Lighter key of the same account, with its own public key and indexes.",
  INVALID_KEY = "A key's facts don't match its role.",
  INVALID_PROOF = "Main's proof doesn't recover Main's address for these facts.",
  PROOF_EXPIRED = "Main's proof has expired.",
  /** Dated further ahead than a proof lasts: most often the clock of the device that signed it runs ahead. */
  PROOF_TOO_LONG = "Main's proof lasts too long: check that your device's clock is set to the right time, then sign again.",
  ACCOUNT_TAKEN = "This account already has its key.",
  KEY_LIMIT = "As many sub-account keys have been made as the signer allows this week.",
  NO_DELEGATED_KEYS = "This signer makes no delegated keys: it holds no key to seal them under.",
  FEE_TOO_HIGH = "This fee is over the signer's cap: the venue's quote and a margin.",
  FAST_WITHDRAW_NOT_ALLOWED = "A Lighter fast withdrawal is signed only for Main's own key or a sub-account's, to a Bybit deposit address Main signed for that account on Arbitrum.",
  FAST_WITHDRAW_TOO_SMALL = "A sub-account's Lighter fast withdrawal into Bybit or Binance carries 2 USDC at least.",
  LIGHTER_SPOT_ORDER_NOT_ALLOWED = "On a Lighter spot market, an order is signed only as a sale for USDC.",
  DEADLINE_TOO_FAR = "A Lighter auth token lasts 8 hours at most.",
  NOT_SUPERSEDED = "A delegated key is retired only for a live, newer key of the same account, venue, role, parent and Main.",
  UNKNOWN_PARENT = "An agent or a proxy of a sub-account must name that sub-account's key.",
  REFERRER_NOT_ALLOWED = "Only leneutre's own referral code is signed.",
  PARAMETER_NOT_ALLOWED = "This request carries a parameter the signer doesn't sign.",
  TRANSFER_NOT_ALLOWED = "This transfer isn't one the signer signs.",
  CALL_NOT_ALLOWED = "This contract call isn't one the signer signs.",
  ACCOUNT_OPEN = "Only a closed account's keys are deleted: its sub-account's key is scheduled for deletion first.",
  ACCOUNT_CLOSED = "This key's account is closed: the signer signs nothing for it.",
  DESTINATION_CLOSED = "The destination's account is closed: no funds go to it.",
  ACCOUNT_STILL_CLOSED = "A closed account's agent or proxy is kept only once its sub-account's key is.",
  KEY_DISABLED = "The key's deletion is cancelled, but the key stays disabled until the break-glass principal enables it.",
  MALFORMED_SIGNATURE = "The key backend answered with a malformed signature.",
  SIGNATURE_MISMATCH = "The key's signature doesn't recover its address.",
  CONTRACT_MAIN_CHAIN = "A smart-contract wallet Main receives funds only on the chain its signature was verified on.",
  CONTRACT_MAIN_DELEGATES = "A smart-contract wallet Main delegates nothing on the venues.",
  LAMARGE_NOT_ALLOWED = "This LaMarge setup request isn't one LaMarge's SDK allows for this key's own account on LaMarge's pinned deployment.",
  LAMARGE_PAYMENT_NOT_ALLOWED = "This LaMarge payment isn't one LaMarge's SDK allows from this key's own account, for the take it pays.",
  LAMARGE_NO_TAKE = "A LaMarge payment inside a venue is signed only with the take it pays: none came with it.",
  LAMARGE_TAKE_RECIPIENT = "A LaMarge take this key pays delivers only to the key's own address, or to a Bybit or Binance deposit address Main signed for its account, on that chain.",
  LAMARGE_TAKE_DELIVERY = "A LaMarge take this key pays delivers only its venue's own token, on its chain, all its payments on one.",
  LAMARGE_TAKE_LOSS = "This LaMarge take brings back less than leneutre ever lets a take lose of what it pays.",
  RELAY_BRIDGE_RECIPIENT = "A Relay bridge this key pays delivers only to the key's own address or account, or to a Bybit or Binance deposit address Main signed for its account, on that chain.",
  RELAY_BRIDGE_NOT_ALLOWED = "This isn't a Relay bridge LaMarge's SDK allows from this key, for the move and order it names.",
  DEPOSIT_VENUE_NOT_ALLOWED = "A Hyperliquid withdrawal is paid straight only into Lighter's deposit address, which the signer reads, or Bybit's or Binance's, which Main signed.",
  DEPOSIT_TOO_SMALL = "A Hyperliquid withdrawal into a venue must carry Hyperliquid's $1 fee and the venue's least deposit: 6 USDC into Lighter, 2 into Bybit or Binance.",
  VENUE_DEPOSIT_UNSIGNED = "A payment into Bybit or Binance goes only to the deposit address Main signed for this account on that venue, on that chain: no such signature came with it.",
  DEPOSIT_NOT_ALLOWED = "Only a Hyperliquid withdrawal is paid straight into a venue's deposit address.",
  DEPOSIT_ADDRESS_UNREAD = "The venue's deposit address for this account couldn't be read, so its withdrawal there isn't signed.",
  DEPOSIT_ADDRESS_NOT_ALLOWED = "A withdrawal into a venue goes only to the deposit address the signer read from that venue for this account's own address.",
  ASTER_REFERRAL_OFF = "This signer binds no referral code on Aster: it holds none of leneutre's there.",
  ASTER_REFERRAL_UNREAD = "Aster's website didn't answer as Aster does: whether leneutre's code is bound is unknown.",
  ASTER_REFERRAL_REFUSED = "Aster refused to sign the account in, or to bind leneutre's code to it.",
  ASTER_REFERRAL_PAUSED = "Aster's website asked to slow down (429 or 418): ask it nothing for a while.",
  NO_BYBIT_KEYS = "This signer holds no Bybit keys.",
  BYBIT_STALE = "A Bybit request is signed only within its window of the signer's clock, a window of 10 seconds at most.",
  BYBIT_LOGIN_EXPIRY = "A Bybit feed's sign-in is signed only for an expiry within a minute of the signer's clock.",
  BYBIT_REQUEST_NOT_ALLOWED = "This Bybit request isn't one the signer signs.",
  BYBIT_PARAMETER_NOT_ALLOWED = "This Bybit read carries a parameter the signer doesn't sign.",
  BYBIT_TRADE_NOT_ALLOWED = "A Bybit order, leverage, margin or margin mode is signed only on its linear perps, with the fields leneutre's trader sends.",
  BYBIT_TRANSFER_NOT_ALLOWED = "A Bybit transfer is signed only in USDC, between the account's own Funding and Unified wallets.",
  BYBIT_UNIVERSAL_TRANSFER = "A Bybit transfer between accounts (UIDs) isn't signed yet: only between one account's own wallets.",
  BYBIT_WITHDRAWAL_NOT_ALLOWED = "A Bybit withdrawal is signed only in USDC, on chain on Polygon or Arbitrum, from the Unified wallet.",
  BYBIT_WITHDRAWAL_DESTINATION = "A Bybit withdrawal goes only to its account's own address: Main's for Main's key, the sub-account's for a key made under it.",
  NO_BINANCE_KEYS = "This signer holds no Binance keys.",
  BINANCE_STALE = "A Binance request is signed only within its window of the signer's clock, a window of 10 seconds at most.",
  BINANCE_REQUEST_NOT_ALLOWED = "This Binance request isn't one the signer signs.",
  BINANCE_PARAMETER_NOT_ALLOWED = "This Binance read carries a parameter the signer doesn't sign.",
  BINANCE_TRADE_NOT_ALLOWED = "A Binance order, cancel, leverage, margin type or isolated margin is signed only with the fields leneutre's trader sends.",
  BINANCE_TRANSFER_NOT_ALLOWED = "A Binance transfer is signed only in USDC, between the account's own USDⓈ-M futures wallet and its Spot wallet.",
  BINANCE_WITHDRAWAL_NOT_ALLOWED = "A Binance withdrawal is signed only in USDC, on chain on Arbitrum or Polygon, from the Spot wallet.",
  BINANCE_CONTRACT_MAIN_WITHDRAWAL = "A Binance withdrawal isn't signed to a contract wallet's Main: Binance could pay it on another network than the one asked, where the wallet may not exist.",
  BINANCE_WITHDRAWAL_DESTINATION = "A Binance withdrawal goes only to its account's own address: Main's for Main's key, the sub-account's for a key made under it.",
  GMX_RELAY_NOT_ALLOWED = "This GMX relay request isn't one the signer signs: a Batch to GMX's relay router on Arbitrum, its relay parameters as hashed, with no external call, swap or other token.",
  GMX_DEADLINE_NOT_ALLOWED = "A GMX relay request is signed only while its deadline is ahead, within the hour GMX's API gives it and a few minutes.",
  GMX_ORDER_NOT_ALLOWED = "A GMX order is signed only as a market order in USDC, its outputs to the account it trades for, with no swap or callback, and any UI fee or referral code leneutre's own.",
  GMX_PERMIT_NOT_ALLOWED = "A USDC permit is signed only for GMX's Router, by the key's own address, its deadline ahead within the hour GMX's API gives an order and a few minutes.",
  INTERNAL = "The signer failed; nothing was signed.",
  /** A batch over its limits, `MAX_BATCH_REQUESTS` and `MAX_BATCH_BYTES`: refused whole, none of its requests judged. */
  BATCH_TOO_LARGE = "This batch carries more requests, or more bytes, than the signer signs at once: nothing in it was signed.",
  /** A batch's request reached past `BATCH_TIME_BUDGET_MS` from the batch's start: not judged nor signed, to send again. */
  BATCH_OUT_OF_TIME = "The batch ran out of time before this request: it wasn't signed, and may be sent again.",
}

export { DepositProofVenue, MessageKind, Refusal, SignRequestKind, VenueId }
