import { z } from "zod"

/** A missing or malformed setting reads as empty and falls through to the next source. */
const setting = z.string().catch("")

/** What deployment.js sets: a setting it leaves out is unset; one of another type throws, never read as unset. */
const deploymentSettings = z.object({
  appUrl: z.string().optional(),
  landingUrl: z.string().optional(),
  apiUrl: z.string().optional(),
  publicApiUrl: z.string().optional(),
  lamargeUrl: z.string().optional(),
  docsUrl: z.string().optional(),
  walletConnectProjectId: z.string().optional(),
  contactUrl: z.string().optional(),
  hyperliquidAgentName: z.string().optional(),
  asterAgentName: z.string().optional(),
  builderCodes: z.record(z.string(), z.string()).optional(),
  referralCodes: z.record(z.string(), z.string()).optional(),
})

export { deploymentSettings, setting }
