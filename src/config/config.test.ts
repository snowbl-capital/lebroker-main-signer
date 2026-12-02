import { describe, expect, test } from "bun:test"
import { join } from "node:path"
import { readConfig } from "./config"
import { ConfigError } from "./enums"

const HOME = join("/", "home", "owner")

function read(env: Record<string, string>) {
  return readConfig({ env: { MAIN_KEYS_DIR: "~/wts", ...env }, home: HOME })
}

describe("LEBROKER_URL", () => {
  test("takes plain http on this machine only", () => {
    for (const url of ["http://127.0.0.1:8190", "http://localhost:8190", "http://[::1]:8190", "http://127.0.0.2"]) {
      expect(read({ LEBROKER_URL: url }).lebrokerUrl.protocol).toBe("http:")
    }
    expect(() => read({ LEBROKER_URL: "http://192.168.1.20:8190" })).toThrow(ConfigError.URL_NOT_LOOPBACK)
    expect(() => read({ LEBROKER_URL: "http://lebroker.example" })).toThrow(ConfigError.URL_NOT_LOOPBACK)
  })

  test("takes https anywhere, as its origin alone", () => {
    expect(read({ LEBROKER_URL: "https://lebroker.example/app/" }).lebrokerUrl.href).toBe("https://lebroker.example/")
  })

  test("refuses another scheme, credentials and nothing at all", () => {
    expect(() => read({ LEBROKER_URL: "ws://127.0.0.1:8190" })).toThrow(ConfigError.URL_MALFORMED)
    expect(() => read({ LEBROKER_URL: "https://me:secret@lebroker.example" })).toThrow(ConfigError.URL_WITH_CREDENTIALS)
    expect(() => read({})).toThrow(ConfigError.URL_MISSING)
  })
})

describe("the wallets", () => {
  test("come from MAIN_KEYS_DIR, `~` read as the home folder", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).keysDir).toBe(join(HOME, "wts"))
    expect(() => readConfig({ env: { LEBROKER_URL: "http://127.0.0.1:8190" }, home: HOME })).toThrow(ConfigError.KEYS_DIR_MISSING)
  })

  test("are all of the folder's, or those MAIN_WALLETS names", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).labels).toBeNull()
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_WALLETS: "main, sec,main" }).labels).toEqual(["main", "sec"])
    expect(() => read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_WALLETS: "Main" })).toThrow(ConfigError.WALLET_LABEL_MALFORMED)
  })

  test("never say back a value too long to be a label", () => {
    const pasted = "ab".repeat(32)
    expect(() => read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_WALLETS: pasted })).not.toThrow(pasted)
  })
})

describe("MAIN_ADDRESS_BOOK_FILE", () => {
  test("is the key folder's address-book.json unless said, `~` read as the home folder", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).addressBookFile).toBe(join(HOME, "wts", "address-book.json"))
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_ADDRESS_BOOK_FILE: "~/signer/book.json" }).addressBookFile).toBe(
      join(HOME, "signer", "book.json"),
    )
  })
})

describe("MAIN_CHAIN_ID", () => {
  test("is a positive whole number, or none", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).chainId).toBeNull()
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_CHAIN_ID: "10" }).chainId).toBe(10)
    expect(() => read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_CHAIN_ID: "0" })).toThrow(ConfigError.CHAIN_ID_MALFORMED)
    expect(() => read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_CHAIN_ID: "0x1" })).toThrow(ConfigError.CHAIN_ID_MALFORMED)
  })
})

describe("MAIN_RPC_URLS", () => {
  test("names an RPC by chain, https anywhere and plain http on this machine only, none by default", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).rpcUrls.size).toBe(0)
    const urls = read({
      LEBROKER_URL: "http://127.0.0.1:8190",
      MAIN_RPC_URLS: "137=https://polygon.example/rpc/key, 42161=http://127.0.0.1:8545",
    })
    expect([...urls.rpcUrls]).toEqual([
      [137, "https://polygon.example/rpc/key"],
      [42161, "http://127.0.0.1:8545/"],
    ])
  })

  test("refuses an entry that doesn't read, a chain named twice, or plain http elsewhere, never quoting the address", () => {
    const env = { LEBROKER_URL: "http://127.0.0.1:8190" }
    expect(() => read({ ...env, MAIN_RPC_URLS: "polygon=https://polygon.example" })).toThrow(ConfigError.RPC_URL_ENTRY_MALFORMED)
    expect(() => read({ ...env, MAIN_RPC_URLS: "https://polygon.example" })).toThrow(ConfigError.RPC_URL_ENTRY_MALFORMED)
    expect(() => read({ ...env, MAIN_RPC_URLS: "137=https://a.example,137=https://b.example" })).toThrow(
      `${ConfigError.RPC_URLS_MALFORMED} 137`,
    )
    expect(() => read({ ...env, MAIN_RPC_URLS: "137=http://secret-key.example" })).toThrow(`${ConfigError.RPC_URLS_MALFORMED} 137`)
    expect(() => read({ ...env, MAIN_RPC_URLS: "137=http://secret-key.example" })).not.toThrow("secret-key")
  })
})

describe("MAIN_TRANSACTIONS_FILE", () => {
  test("is the key folder's transactions.json unless said, `~` read as the home folder", () => {
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190" }).transactionsFile).toBe(join(HOME, "wts", "transactions.json"))
    expect(read({ LEBROKER_URL: "http://127.0.0.1:8190", MAIN_TRANSACTIONS_FILE: "~/signer/sent.json" }).transactionsFile).toBe(
      join(HOME, "signer", "sent.json"),
    )
  })
})
