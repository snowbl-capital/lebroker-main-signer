import { mainRelayCall, mainRelayMessage, mainRelayTyped, relayBridge, RelayPrimaryType } from "../lebroker/signer/relayPolicy/relayPolicy"
import { PayeeKind, RelayAction, SignableRefusal, SignSummaryLabel } from "./enums"
import type { RelayCallRuleProps, RelayMessageRuleProps, RelaySummaryProps, RelayTypedRuleProps, SignSummary } from "./types"
import { deploymentOf, provenDeposit, refuse } from "./utils"

/** A bridge's prompt: the move it's part of, as LaMarge recorded it, and the part it carries. */
function relaySummary({ bridge, action, chainId }: RelaySummaryProps): SignSummary {
  const read = relayBridge.parse(bridge)
  const end = (point: typeof read.terms.from): string =>
    point.chain_id === undefined ? point.venue : `${point.venue} on chain ${point.chain_id}`
  return {
    action,
    chainId,
    lines: [
      { label: SignSummaryLabel.FROM, value: end(read.terms.from) },
      { label: SignSummaryLabel.TO, value: end(read.terms.to) },
      { label: SignSummaryLabel.AMOUNT, value: read.amountIn },
      { label: SignSummaryLabel.RECIPIENT, value: read.terms.recipient },
      { label: SignSummaryLabel.MINIMUM, value: read.terms.min_out },
    ],
    payees: [{ address: read.terms.recipient, kind: PayeeKind.ADDRESS, name: null }],
  }
}

/**
 * A LaMarge move's Relay bridge from Main's HyperCore account: its nonce mapping or its `SendAsset`, held to the very
 * checks the signer holds a sub-account's key to, Main the payer. Delivered to Main, to a Bybit or Binance deposit
 * address Main signed, or to a Lighter account Lighter itself reported Main owns, alone; Relay's order matching the move, signed
 * exactly as LaMarge's SDK rebuilds it.
 */
function relayTypedRule({ typedData, bridge, user, depositAddress, lighterAccounts, now }: RelayTypedRuleProps): SignSummary {
  const decision = mainRelayTyped({
    typedData,
    bridge,
    payer: user.address,
    venueDeposit: provenDeposit({ depositAddress }),
    lighterOwners: lighterAccounts,
    now,
  })
  if (!decision.allowed) {
    return refuse({ refusal: SignableRefusal.RELAY_BRIDGE })
  }
  const action = typedData.primaryType === RelayPrimaryType.NONCE_MAPPING ? RelayAction.MAPPING : RelayAction.SEND
  const chainId = Number(typedData.domain.chainId)
  return relaySummary({ bridge, action, chainId: Number.isSafeInteger(chainId) ? chainId : null })
}

/** A bridge's `approve` or deposit from Main's wallet, held to the same checks: exactly as Relay's order asks, on its chain. */
function relayCallRule({ transaction, bridge, user, depositAddress, lighterAccounts, now }: RelayCallRuleProps): SignSummary {
  const decision = mainRelayCall({
    transaction,
    bridge,
    payer: user.address,
    venueDeposit: provenDeposit({ depositAddress }),
    lighterOwners: lighterAccounts,
    now,
  })
  if (!decision.allowed) {
    return refuse({ refusal: SignableRefusal.RELAY_BRIDGE })
  }
  return relaySummary({ bridge, action: RelayAction.CALL, chainId: transaction.chainId })
}

/**
 * A bridge out of Main's Lighter account: the owner message of the transfer LaMarge's key, at the index of the
 * deployment the request is for, sends to Relay's pinned account for the move's order, held to the same checks, Main
 * the payer.
 */
function relayMessageRule({ message, bridge, lamarge, user, depositAddress, lighterAccounts, now }: RelayMessageRuleProps): SignSummary {
  const decision = mainRelayMessage({
    message,
    bridge,
    payer: user.address,
    venueDeposit: provenDeposit({ depositAddress }),
    lighterOwners: lighterAccounts,
    now,
    apiKey: deploymentOf({ lamarge }).lighterKeyIndex,
  })
  if (!decision.allowed) {
    return refuse({ refusal: SignableRefusal.RELAY_BRIDGE })
  }
  return relaySummary({ bridge, action: RelayAction.LIGHTER, chainId: null })
}

export { relayCallRule, relayMessageRule, relayTypedRule }
