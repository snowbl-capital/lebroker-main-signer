import { issuesOf, issuesText } from "../helpers/readItems/readItems"
import { DeploymentEnvironment } from "../lebroker/core/model"
import { asterAgentName, hyperliquidAgentName } from "../lebroker/venues/model"
import { DEPLOYMENT_GLOBAL } from "../lebroker/web/config/runtime/constants"
import { deploymentSettings } from "../lebroker/web/config/runtime/schema"
import { SESSION_COOKIES } from "./constants"
import { ApiErrorText } from "./enums"
import { ApiError } from "./errors"
import { accountIdentity, errorBody, requestIdentity } from "./schema"
import type {
  AgentNames,
  AgentNamesOfProps,
  ReadOkProps,
  ReadProps,
  SessionCookieProps,
  UnreadableAccount,
  UnreadableAccountOfProps,
  UnreadableRequest,
  UnreadableRequestOfProps,
} from "./types"

/** A refusal's error: lebroker's own words when it gives them, its status, and its code where it gives one. */
async function refusalOf({ response }: ReadOkProps): Promise<ApiError> {
  const answer: unknown = await response.json().catch(() => null)
  const refused = errorBody.safeParse(answer)
  return new ApiError({
    message: refused.success ? refused.data.error : ApiErrorText.FAILED,
    status: response.status,
    code: refused.success ? (refused.data.code ?? null) : null,
  })
}

/**
 * An answer read against its schema; a refusal throws lebroker's own words and status, and an answer that doesn't
 * read throws where it didn't.
 */
async function readAnswer<T>({ response, schema }: ReadProps<T>): Promise<T> {
  if (!response.ok) {
    throw await refusalOf({ response })
  }
  const answer: unknown = await response.json().catch(() => null)
  const parsed = schema.safeParse(answer)
  if (!parsed.success) {
    // Where it didn't read, by paths and codes alone: never a value, which may be anything the answer held.
    throw new ApiError({
      message: `${ApiErrorText.UNEXPECTED}: ${issuesText({ issues: issuesOf({ error: parsed.error }) })}`,
      status: response.status,
    })
  }
  return parsed.data
}

/**
 * A change the service took: any success, whatever its answer's body, which this signer doesn't need, so a body of a
 * newer shape never reads as a failure of what was done. A refusal throws lebroker's own words and status.
 */
async function readOk({ response }: ReadOkProps): Promise<void> {
  if (!response.ok) {
    throw await refusalOf({ response })
  }
  await response.body?.cancel()
}

/** What can still be read of a request that doesn't read whole, and where it didn't. */
function unreadableRequestOf({ item, issues }: UnreadableRequestOfProps): UnreadableRequest {
  const identity = requestIdentity.safeParse(item)
  if (!identity.success) {
    return { id: null, kind: null, venue: null, state: null, expiresAt: null, issues }
  }
  return { ...identity.data, issues }
}

/** What can still be read of an account that doesn't read whole, and where it didn't. */
function unreadableAccountOf({ list, item, issues }: UnreadableAccountOfProps): UnreadableAccount {
  const identity = accountIdentity.safeParse(item)
  return { list, id: identity.success ? identity.data.id : null, issues }
}

/** The session's cookie, `name=value`, as a sign-in sets it; null when it sets none. */
function sessionCookie({ response }: SessionCookieProps): string | null {
  const pair = response.headers
    .getSetCookie()
    .map(cookie => cookie.split(";")[0]?.trim() ?? "")
    .find(cookie => SESSION_COOKIES.some(name => cookie.startsWith(`${name}=`) && cookie.length > name.length + 1))
  return pair ?? null
}

/**
 * This deployment's agents' names, read from its deployment.js as the web reads them (`resolveRuntime`): the
 * deployment's, or where it names none, a local executor's, as the web's own defaults. A script that isn't the
 * executor's assignment of its settings throws: nothing is read from it.
 */
function agentNamesOf({ script }: AgentNamesOfProps): AgentNames {
  const prefix = `window.${DEPLOYMENT_GLOBAL} = `
  const text = script.trim()
  if (!text.startsWith(prefix)) {
    throw new ApiError({ message: ApiErrorText.NOT_DEPLOYMENT, status: null })
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text.slice(prefix.length))
  } catch {
    throw new ApiError({ message: ApiErrorText.NOT_DEPLOYMENT, status: null })
  }
  // A setting of another type than lebroker writes is no deployment's: never read as unset.
  const deployed = deploymentSettings.safeParse(parsed)
  if (!deployed.success) {
    throw new ApiError({ message: ApiErrorText.NOT_DEPLOYMENT, status: null })
  }
  return {
    hyperliquidAgentName: deployed.data.hyperliquidAgentName?.trim() || hyperliquidAgentName({ environment: DeploymentEnvironment.LOCAL }),
    asterAgentName: deployed.data.asterAgentName?.trim() || asterAgentName({ environment: DeploymentEnvironment.LOCAL }),
  }
}

export { agentNamesOf, readAnswer, readOk, sessionCookie, unreadableAccountOf, unreadableRequestOf }
