import { Network } from "../core/model"

/** lebroker runs on mainnet only: the signer signs for no other network. */
const SIGNED_NETWORK = Network.MAINNET

/** An unsigned 256-bit integer, written in decimal. */
const UNSIGNED_DECIMAL = /^\d{1,78}$/

/** A personal message longer than this isn't one the signer knows. */
const MAX_MESSAGE_LENGTH = 4_096

/** A venue endpoint's path longer than this isn't one the signer knows. */
const MAX_ENDPOINT_LENGTH = 128

export { MAX_ENDPOINT_LENGTH, MAX_MESSAGE_LENGTH, SIGNED_NETWORK, UNSIGNED_DECIMAL }
