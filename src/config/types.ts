type Config = {
  /** The service's origin: its API is under `/api`. */
  lebrokerUrl: URL
  /** The folder of `<label>.key` files, `~` expanded. */
  keysDir: string
  /** The wallets to run, by label; null for every key file of the folder. */
  labels: readonly string[] | null
  /**
   * The chain the user's browser wallet usually shows: a venue's setup asked from the browser names it, and Hyperliquid's
   * rules accept it beside Arbitrum, as the browser does. Null: Arbitrum only. Sign-in names it too, Ethereum's when null.
   */
  chainId: number | null
  /**
   * The file of the address-book entries this signer checked (lebroker's D70), kept across restarts:
   * MAIN_ADDRESS_BOOK_FILE, `~` expanded, or `address-book.json` in the key folder.
   */
  addressBookFile: string
  /**
   * The RPC address of each chain MAIN_RPC_URLS names, by chain id, in place of viem's public one for that chain: where
   * this signer sends Main's transactions and reads their nonce, gas and receipts.
   */
  rpcUrls: ReadonlyMap<number, string>
  /**
   * The file of the transactions this signer sent for Main, kept across restarts so none is sent twice:
   * MAIN_TRANSACTIONS_FILE, `~` expanded, or `transactions.json` in the key folder.
   */
  transactionsFile: string
}

type ReadConfigProps = { env: Readonly<Record<string, string | undefined>>; home: string }

type UrlProps = { raw: string }

type HostnameProps = { hostname: string }

type ExpandHomeProps = { path: string; home: string }

type LabelsProps = { raw: string }

type ChainIdProps = { raw: string }

type RpcUrlsProps = { raw: string }

export type { ChainIdProps, Config, ExpandHomeProps, HostnameProps, LabelsProps, ReadConfigProps, RpcUrlsProps, UrlProps }
