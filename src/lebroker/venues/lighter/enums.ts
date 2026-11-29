/** The REST paths read, on Lighter's mainnet host. */
enum LighterEndpoint {
  /** A market's resting orders, one by one: up to 250 a side. */
  ORDER_BOOK_ORDERS = "/api/v1/orderBookOrders",
  /** Accounts, public: those of an L1 address, or the one at an index, with their balances and positions. */
  ACCOUNT = "/api/v1/account",
  /** The next nonce of an account's API key, read once before its first transaction; counted locally after. */
  NEXT_NONCE = "/api/v1/nextNonce",
  /** The public keys registered on an account, at each API key index. */
  API_KEYS = "/api/v1/apikeys",
  /** Sends one signed transaction, as a form of its `tx_type` and `tx_info`. It acknowledges; it doesn't fill. */
  SEND_TX = "/api/v1/sendTx",
  /** The account's orders in the book, with an auth token. */
  ACTIVE_ORDERS = "/api/v1/accountActiveOrders",
  /** The account's orders done, newest first, at most 100 a page, with an auth token. */
  INACTIVE_ORDERS = "/api/v1/accountInactiveOrders",
  /** Trades, newest first, at most 100 a page; an account's own with an auth token. */
  TRADES = "/api/v1/trades",
  /** An account's fee on one transfer out now, public, in micro-USDC: 1 USDC from a Standard account, 0 from Premium. */
  TRANSFER_FEE_INFO = "/api/v1/transferFeeInfo",
  /** A referrer's referees, a page at a time, with each one's trades and fees since it was referred, and their totals. */
  REFERRAL_USER_REFERRALS = "/api/v1/referral/userReferrals",
  /**
   * A referrer's referees' trades and fees summed week by week, with an auth token: its eligible referees' with
   * `is_eligible`, as Lighter's referral page sums the kickbacks.
   */
  REFERRAL_STATS = "/api/v1/referral/stats",
}

/** How `/api/v1/account?by=` finds accounts: those of an L1 address, or the one at an index. */
enum LighterLookup {
  L1_ADDRESS = "l1_address",
  INDEX = "index",
}

export { LighterEndpoint, LighterLookup }
