/** The hosts plain http is allowed to: this machine only. The session cookie and Main's signatures cross the wire. */
const LOOPBACK_HOSTNAMES: readonly string[] = ["localhost", "[::1]"]

/** 127.0.0.0/8, written as an address. */
const LOOPBACK_IPV4 = /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/

const HTTP_PROTOCOL = "http:"
const HTTPS_PROTOCOL = "https:"

const LABEL_SEPARATOR = ","

/** Between a chain's id and its RPC address, in one entry of MAIN_RPC_URLS. */
const RPC_URL_SEPARATOR = "="

/** A chain's id, as MAIN_CHAIN_ID and MAIN_RPC_URLS write it: decimal digits. */
const CHAIN_ID_PATTERN = /^\d{1,15}$/

export { CHAIN_ID_PATTERN, HTTP_PROTOCOL, HTTPS_PROTOCOL, LABEL_SEPARATOR, LOOPBACK_HOSTNAMES, LOOPBACK_IPV4, RPC_URL_SEPARATOR }
