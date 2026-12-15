import type { MirroredFile } from "./types"

const SIGNABLE = "apps/web/src/helpers/signableRequest"

/** A venue's file, the web's own and the signer package's, which the web reads some of its venues' rules from. */
function VENUE(name: string): string[] {
  return [`apps/web/src/venues/${name}`, `packages/signer/src/venues/${name}`]
}

const WHOLE_SIGNABLE = [
  "constants.ts",
  "enums.ts",
  "errors.ts",
  "lamargeRules.ts",
  "relayRules.ts",
  "relayRules.test.ts",
  "setupRules.ts",
  "signableRequest.ts",
  "signableRequest.test.ts",
  "transferRules.ts",
  "types.ts",
  "utils.ts",
  "testing/fixtures.ts",
  "testing/types.ts",
].map(name => ({ mirror: `src/signableRequest/${name}`, source: `${SIGNABLE}/${name}`, whole: true }))

/** Every file this repository copies from lebroker, and where it comes from there (README.md, "Kept in sync with lebroker"). */
const MIRRORED_FILES: readonly MirroredFile[] = [
  ...WHOLE_SIGNABLE,
  { mirror: "src/lebroker/core/helpers/isRecord/isRecord.ts", source: "packages/core/src/helpers/isRecord/isRecord.ts", whole: true },
  ...["shortAddress/shortAddress", "shortAddress/constants", "shortAddress/types"].map(name => ({
    mirror: `src/lebroker/core/helpers/${name}.ts`,
    source: `packages/core/src/helpers/${name}.ts`,
    whole: true,
  })),
  ...["typedValueWithIntegers", "constants", "types"].map(name => ({
    mirror: `src/lebroker/core/helpers/typedValueWithIntegers/${name}.ts`,
    source: `packages/core/src/helpers/typedValueWithIntegers/${name}.ts`,
    whole: true,
  })),
  ...["chainInfo", "types"].map(name => ({
    mirror: `src/lebroker/core/helpers/chainInfo/${name}.ts`,
    source: `apps/web/src/domain/core/helpers/chainInfo/${name}.ts`,
    whole: true,
  })),
  ...["constants", "types"].map(name => ({
    mirror: `src/lebroker/core/chains/${name}.ts`,
    source: [`apps/web/src/domain/core/chains/${name}.ts`, `packages/core/src/chains/${name}.ts`],
    whole: false,
  })),
  { mirror: "src/lebroker/core/chains/enums.ts", source: "packages/core/src/chains/enums.ts", whole: false },
  { mirror: "src/lebroker/core/enums.ts", source: ["packages/core/src/enums.ts", "apps/web/src/domain/core/enums.ts"], whole: false },
  {
    mirror: "src/lebroker/accounts/enums.ts",
    // The grants' enums now come from the service's generated types.
    source: ["packages/accounts/src/enums.ts", "apps/web/src/accounts/enums.ts", "apps/web/src/api/generated/enums.ts"],
    whole: false,
  },
  { mirror: "src/lebroker/accounts/types.ts", source: "apps/web/src/accounts/types.ts", whole: false },
  {
    mirror: "src/lebroker/accounts/signatureRequests/schema.ts",
    source: "apps/web/src/accounts/signatureRequests/schema.ts",
    whole: false,
  },
  {
    mirror: "src/lebroker/accounts/lighterKeyIndex/lighterKeyIndex.ts",
    source: "apps/web/src/accounts/lighterKeyIndex/lighterKeyIndex.ts",
    whole: false,
  },
  { mirror: "src/lebroker/accounts/lighterKeyIndex/types.ts", source: "apps/web/src/accounts/lighterKeyIndex/types.ts", whole: false },
  {
    mirror: "src/lebroker/accounts/typedDataFromWire/typedDataFromWire.ts",
    source: "apps/web/src/accounts/typedDataFromWire/typedDataFromWire.ts",
    whole: true,
  },
  { mirror: "src/lebroker/accounts/typedDataFromWire/types.ts", source: "apps/web/src/accounts/typedDataFromWire/types.ts", whole: true },
  { mirror: "src/lebroker/signer/policy/enums.ts", source: "packages/signer/src/policy/enums.ts", whole: false },
  { mirror: "src/lebroker/signer/proof/constants.ts", source: "packages/signer/src/proof/constants.ts", whole: false },
  { mirror: "src/lebroker/signer/proof/proof.ts", source: "packages/signer/src/proof/proof.ts", whole: false },
  { mirror: "src/lebroker/signer/lighterPolicy/constants.ts", source: "packages/signer/src/lighterPolicy/constants.ts", whole: false },
  ...["lighterPolicy", "types"].map(name => ({
    mirror: `src/lebroker/signer/lighterPolicy/${name}.ts`,
    source: `packages/signer/src/lighterPolicy/${name}.ts`,
    whole: false,
  })),
  { mirror: "src/lebroker/venues/aster/signing.ts", source: "packages/signer/src/venues/aster/signing.ts", whole: false },
  { mirror: "src/lebroker/signer/lamargePolicy/constants.ts", source: "packages/signer/src/lamargePolicy/constants.ts", whole: false },
  { mirror: "src/lebroker/signer/lamargePolicy/enums.ts", source: "packages/signer/src/lamargePolicy/enums.ts", whole: false },
  {
    mirror: "src/lebroker/signer/lamargePolicy/takeRecipient.ts",
    source: "packages/signer/src/lamargePolicy/takeRecipient.ts",
    whole: true,
  },
  {
    mirror: "src/lebroker/signer/lamargePolicy/types.ts",
    source: ["packages/signer/src/lamargePolicy/types.ts", "packages/signer/src/types.ts"],
    whole: false,
  },
  ...["relayPolicy", "constants", "enums", "types", "fixtures/lighterBridge"].map(name => ({
    mirror: `src/lebroker/signer/relayPolicy/${name}.ts`,
    source: `packages/signer/src/relayPolicy/${name}.ts`,
    whole: true,
  })),
  {
    mirror: "src/lebroker/signer/relayPolicy/fixtures/relay-orders.json",
    source: "packages/signer/src/relayPolicy/fixtures/relay-orders.json",
    whole: true,
  },
  ...["digest/digest", "digest/types", "digest/utils", "chainTransfer/chainTransfer", "chainTransfer/types"].map(name => ({
    mirror: `src/lebroker/signer/${name}.ts`,
    source: `packages/signer/src/${name}.ts`,
    whole: true,
  })),
  ...["schema", "types", "enums", "constants"].map(name => ({
    mirror: `src/lebroker/signer/${name}.ts`,
    source: `packages/signer/src/${name}.ts`,
    whole: false,
  })),
  { mirror: "src/lebroker/core/constants.ts", source: "packages/core/src/constants.ts", whole: false },
  { mirror: "src/lebroker/venues/types.ts", source: "packages/signer/src/venues/types.ts", whole: false },
  { mirror: "src/lebroker/venues/hyperliquid/signing.ts", source: "packages/signer/src/venues/hyperliquid/signing.ts", whole: true },
  { mirror: "src/lebroker/venues/hyperliquid/types.ts", source: VENUE("hyperliquid/types.ts"), whole: false },
  ...["relay", "types"].map(name => ({
    mirror: `src/lebroker/venues/gmx/relay/${name}.ts`,
    source: `packages/signer/src/venues/gmx/relay/${name}.ts`,
    whole: true,
  })),
  { mirror: "src/lebroker/venues/bybit/enums.ts", source: "packages/signer/src/venues/bybit/enums.ts", whole: false },
  { mirror: "src/lebroker/venues/bybit/constants.ts", source: "packages/signer/src/venues/bybit/constants.ts", whole: false },
  { mirror: "src/lebroker/venues/binance/enums.ts", source: "packages/signer/src/venues/binance/enums.ts", whole: false },
  { mirror: "src/lebroker/venues/binance/constants.ts", source: "packages/signer/src/venues/binance/constants.ts", whole: false },
  { mirror: "src/lebroker/venues/hyperliquid/constants.ts", source: VENUE("hyperliquid/constants.ts"), whole: false },
  { mirror: "src/lebroker/venues/hyperliquid/enums.ts", source: VENUE("hyperliquid/enums.ts"), whole: false },
  { mirror: "src/lebroker/venues/hyperliquid/agents/constants.ts", source: VENUE("hyperliquid/agents/constants.ts"), whole: false },
  { mirror: "src/lebroker/venues/aster/constants.ts", source: VENUE("aster/constants.ts"), whole: false },
  ...["enums", "types"].map(name => ({ mirror: `src/lebroker/venues/aster/${name}.ts`, source: VENUE(`aster/${name}.ts`), whole: false })),
  { mirror: "src/lebroker/venues/aster/labels.ts", source: VENUE("aster/labels.ts"), whole: false },
  ...["agents", "types"].map(name => ({
    mirror: `src/lebroker/venues/hyperliquid/agents/${name}.ts`,
    source: [...VENUE(`hyperliquid/agents/${name}.ts`), ...VENUE(`aster/${name === "agents" ? "labels" : "types"}.ts`)],
    whole: false,
  })),
  ...["deploymentName", "types"].map(name => ({
    mirror: `src/lebroker/venues/helpers/deploymentName/${name}.ts`,
    source: `apps/web/src/venues/helpers/deploymentName/${name}.ts`,
    whole: true,
  })),
  { mirror: "src/lebroker/venues/constants.ts", source: VENUE("constants.ts"), whole: false },
  { mirror: "src/lebroker/venues/gmx/constants.ts", source: VENUE("gmx/constants.ts"), whole: false },
  { mirror: "src/lebroker/venues/gmx/relay/constants.ts", source: VENUE("gmx/relay/constants.ts"), whole: false },
  { mirror: "src/lebroker/venues/polymarket/constants.ts", source: VENUE("polymarket/constants.ts"), whole: false },
  ...["depositWallet", "enums", "signing", "types"].map(name => ({
    mirror: `src/lebroker/venues/polymarket/${name}.ts`,
    // Main's Deposit Wallet batch now lives with the allowlist's test builders.
    source: [...VENUE(`polymarket/${name}.ts`), `${SIGNABLE}/testing/builders.ts`, `${SIGNABLE}/testing/types.ts`],
    whole: false,
  })),
  ...["constants", "enums"].map(name => ({
    mirror: `src/lebroker/venues/lighter/${name}.ts`,
    source: VENUE(`lighter/${name}.ts`),
    whole: false,
  })),
  {
    mirror: "src/lebroker/signer/depositAddresses/constants.ts",
    source: "packages/signer/src/depositAddresses/constants.ts",
    whole: true,
  },
  { mirror: "src/lebroker/web/enums.ts", source: "apps/web/src/enums.ts", whole: false },
  ...["constants", "schema"].map(name => ({
    mirror: `src/lebroker/web/config/runtime/${name}.ts`,
    source: `apps/web/src/config/runtime/${name}.ts`,
    whole: false,
  })),
  { mirror: "src/lebroker/web/constants.ts", source: "apps/web/src/constants.ts", whole: false },
  ...["depositProofVenue", "types"].map(name => ({
    mirror: `src/lebroker/web/helpers/depositProofVenue/${name}.ts`,
    source: `apps/web/src/helpers/depositProofVenue/${name}.ts`,
    whole: true,
  })),
  { mirror: "src/lebroker/web/helpers/sameAddress/sameAddress.ts", source: "apps/web/src/helpers/sameAddress/sameAddress.ts", whole: true },
  { mirror: "src/lebroker/web/helpers/sameAddress/types.ts", source: "apps/web/src/helpers/sameAddress/types.ts", whole: true },
  ...["sharedAccountName", "constants", "types"].map(name => ({
    mirror: `src/lebroker/web/helpers/sharedAccountName/${name}.ts`,
    source: `apps/web/src/helpers/sharedAccountName/${name}.ts`,
    whole: true,
  })),
  ...["venueDepositAddress.test", "constants", "enums", "schema", "types"].map(name => ({
    mirror: `src/lebroker/web/helpers/venueDepositAddress/${name}.ts`,
    source: `apps/web/src/helpers/venueDepositAddress/${name}.ts`,
    whole: true,
  })),
  ...["polymarketBridgeAddress", "polymarketBridgeAddress.test", "constants", "enums", "schema", "types"].map(name => ({
    mirror: `src/lebroker/web/helpers/polymarketBridgeAddress/${name}.ts`,
    source: `apps/web/src/helpers/polymarketBridgeAddress/${name}.ts`,
    whole: true,
  })),
  ...["lighterAccountAddresses", "lighterAccountAddresses.test", "constants", "enums", "schema", "types"].map(name => ({
    mirror: `src/lebroker/web/helpers/lighterAccountAddresses/${name}.ts`,
    source: `apps/web/src/helpers/lighterAccountAddresses/${name}.ts`,
    whole: true,
  })),
  ...["enums"].map(name => ({
    mirror: `src/lebroker/web/hooks/venueDeposit/useVenueDepositQuery/${name}.ts`,
    source: `apps/web/src/hooks/venueDeposit/useVenueDepositQuery/${name}.ts`,
    whole: false,
  })),
  ...[
    { name: "utils", whole: false },
    { name: "types", whole: false },
    { name: "constants", whole: true },
    { name: "enums", whole: true },
  ].map(file => ({
    mirror: `src/lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/${file.name}.ts`,
    source: `apps/web/src/hooks/signatureRequests/useSignatureRequestsMutationSign/${file.name}.ts`,
    whole: file.whole,
  })),
  {
    mirror: "src/lebroker/web/hooks/session/useSessionMutationSignIn/constants.ts",
    source: "apps/web/src/hooks/session/useSessionMutationSignIn/constants.ts",
    whole: false,
  },
]

export { MIRRORED_FILES }
