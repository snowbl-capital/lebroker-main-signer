// Why a request wasn't signed, before anything was sent.
enum SignRequestError {
  SIGNED_OUT = "Sign in before signing a request.",
  /** The user's accounts list shows no Main, whose signed deposit address the request pays. */
  NO_MAIN_ACCOUNT = "Your Main account couldn't be read just now: nothing was signed. Try again in a moment.",
  NOT_CONNECTED = "Your wallet isn't connected to this page: unlock it or connect it, then try again.",
  DECLINED = "You declined the signature in your wallet: nothing was sent.",
  /** The typed data names another chain than its allowlist's: the wallet is never switched to it. */
  NOT_ALLOWED_CHAIN = "This request names a chain leneutre never signs on: nothing was signed.",
  SWITCH_DECLINED = "Switch your wallet to the chain this request names to sign it: it's a signature, with no transaction and no gas. Nothing was sent.",
  /** LaMarge's attestation the request carries doesn't verify against its deployment's attester, for Main, over this request. */
  NOT_ATTESTED = "LaMarge's attestation of this request doesn't hold: nothing was signed.",
  /** A take's payment LaMarge sent without its attestation, which both its deployments give every take. */
  UNATTESTED = "LaMarge didn't attest this take: nothing is signed without LaMarge's attestation.",
  /** The transaction was mined, and the chain refused it. */
  REVERTED = "Your transaction failed on chain: nothing was moved. Sign it again to retry.",
  /** The transaction was cancelled or replaced in the wallet before it was mined. */
  DROPPED = "Your transaction was cancelled or replaced in your wallet: nothing was sent.",
}

enum SignatureMutationError {
  COMPLETED = "This request has already been completed.",
  PENDING = "This request is already open in your wallet.",
}

export { SignRequestError, SignatureMutationError }
