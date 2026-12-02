import { createSiweMessage } from "viem/siwe"
import { LogEvent, SessionStage } from "../log/enums"
import { MAIN_SIGNER_RESOURCE } from "../lebroker/accounts/constants"
import { readItems } from "../helpers/readItems/readItems"
import { issuedNonce } from "../lebroker/web/hooks/session/useSessionMutationSignIn/schema"
import { SIGN_IN_STATEMENT, SIGN_IN_TTL_MS } from "../lebroker/web/hooks/session/useSessionMutationSignIn/constants"
import { sameAddress } from "../lebroker/web/helpers/sameAddress/sameAddress"
import { signatureRequestView } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/schema"
import { accountView, sharedAccountView } from "../lebroker/web/schema"
import {
  DEPLOYMENT_CONTENT_TYPE,
  EVENT_STREAM_CONTENT_TYPE,
  JSON_CONTENT_TYPE,
  MAIN_SIGNER_CAPABILITIES_HEADER,
  SENDS_TRANSACTIONS,
  SIGN_IN_DEFAULT_CHAIN_ID,
  SIWE_VERSION,
} from "./constants"
import { AccountList, ApiErrorText, ApiRoute, HttpMethod, RequestAction } from "./enums"
import { ApiError } from "./errors"
import { accountsEnvelope, addressBookEnvelope, sessionBody, signatureRequestsEnvelope } from "./schema"
import type { AccountsRead, ApiClient, CallProps, CreateApiClientProps, Session, SignatureRequestsRead } from "./types"
import { agentNamesOf, readAnswer, readOk, sessionCookie, unreadableAccountOf, unreadableRequestOf } from "./utils"

/**
 * One Main wallet's client of lebroker's hosted service, signed in as the web app signs in (Sign-In with Ethereum: a
 * fresh nonce from the service, a message naming the service's own host, the wallet's signature), its session kept in
 * its cookie. A call the service answers 401, its session gone or expired, signs in again once and is sent again.
 */
function createApiClient({ baseUrl, wallet, chainId, log, fetch = globalThis.fetch, now = Date.now }: CreateApiClientProps): ApiClient {
  let cookie: string | null = null
  let current: Session | null = null
  // One sign-in at a time: the stream and a pass refused together sign in once.
  let signingIn: Promise<Session> | null = null

  /**
   * A call as the browser makes it: the session's cookie, and on a change the service's own origin, which it checks
   * against its host (`sameOrigin` in lebroker's executor).
   */
  async function call({ method, route, suffix = "", body, signal, accept = JSON_CONTENT_TYPE, extra = {} }: CallProps): Promise<Response> {
    const headers: Record<string, string> = { ...extra, accept }
    if (cookie !== null) {
      headers.cookie = cookie
    }
    if (method !== HttpMethod.GET) {
      headers.origin = baseUrl.origin
    }
    if (body !== undefined) {
      headers["content-type"] = JSON_CONTENT_TYPE
    }
    const init: RequestInit = {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      ...(signal ? { signal } : {}),
    }
    return fetch(new URL(`${route}${suffix}`, baseUrl), init).catch((error: unknown) => {
      if (signal?.aborted === true) {
        throw error
      }
      throw new ApiError({ message: ApiErrorText.UNREACHABLE, status: null })
    })
  }

  async function openSession(): Promise<Session> {
    const issued = await readAnswer({ response: await call({ method: HttpMethod.POST, route: ApiRoute.NONCE }), schema: issuedNonce })
    const issuedAt = new Date(now())
    const account = wallet.account()
    const message = createSiweMessage({
      address: account.address,
      chainId: chainId ?? SIGN_IN_DEFAULT_CHAIN_ID,
      domain: baseUrl.host,
      uri: baseUrl.origin,
      version: SIWE_VERSION,
      nonce: issued.nonce,
      statement: SIGN_IN_STATEMENT,
      // Says, in what the wallet signs, that the session is this signer's: lebroker then counts it as connected while its
      // event stream is open, and leaves the requests it signs to it rather than to the browser.
      resources: [MAIN_SIGNER_RESOURCE],
      issuedAt,
      expirationTime: new Date(issuedAt.getTime() + SIGN_IN_TTL_MS),
    })
    const signature = await account.signMessage({ message })
    // A sign-in replaces the session it names: the old cookie goes with it, so a refused one is never kept.
    const response = await call({ method: HttpMethod.POST, route: ApiRoute.SESSION, body: { message, signature } })
    const opened = await readAnswer({ response, schema: sessionBody })
    const pair = sessionCookie({ response })
    if (pair === null) {
      throw new ApiError({ message: ApiErrorText.NO_SESSION_COOKIE, status: response.status })
    }
    if (opened.user === null || opened.user === undefined) {
      throw new ApiError({ message: ApiErrorText.NO_USER, status: response.status })
    }
    // Every rule that names Main's own address reads it from the session: it must be this wallet's, whatever the service
    // answers, or a service that lied would name a destination of its own as Main's.
    if (
      !sameAddress({ address: opened.user.address, other: account.address }) ||
      !sameAddress({ address: opened.address, other: account.address })
    ) {
      throw new ApiError({ message: ApiErrorText.OTHER_USER, status: response.status })
    }
    const renewed = current !== null
    cookie = pair
    current = { user: opened.user, accountId: opened.accountId ?? null }
    log({ event: LogEvent.SESSION, wallet: wallet.info, fields: { stage: renewed ? SessionStage.RENEWED : SessionStage.SIGNED_IN } })
    return current
  }

  function signIn(): Promise<Session> {
    signingIn ??= openSession().finally(() => {
      signingIn = null
    })
    return signingIn
  }

  /** A call under the session: signed in first when there's none, and again once when the service says it ended. */
  async function authed(props: CallProps): Promise<Response> {
    if (cookie === null) {
      await signIn()
    }
    const sent = cookie
    const response = await call(props)
    if (response.status !== 401) {
      return response
    }
    await response.body?.cancel()
    // Another call may have signed in again meanwhile, or be signing in: its session is the one to use.
    if (cookie === sent) {
      cookie = null
    }
    if (cookie === null) {
      await signIn()
    }
    return call(props)
  }

  return {
    signIn,
    session: () => current,
    signatureRequests: async (): Promise<SignatureRequestsRead> => {
      const listed = await readAnswer({
        response: await authed({ method: HttpMethod.GET, route: ApiRoute.SIGNATURE_REQUESTS }),
        schema: signatureRequestsEnvelope,
      })
      const requests = readItems({ items: listed.requests, schema: signatureRequestView })
      return {
        requests: requests.read,
        unreadable: requests.unreadable.map(unread => unreadableRequestOf({ item: unread.item, issues: unread.issues })),
      }
    },
    accounts: async (): Promise<AccountsRead> => {
      const listed = await readAnswer({
        response: await authed({ method: HttpMethod.GET, route: ApiRoute.ACCOUNTS }),
        schema: accountsEnvelope,
      })
      const own = readItems({ items: listed.accounts, schema: accountView })
      const shared = readItems({ items: listed.shared, schema: sharedAccountView })
      return {
        accounts: own.read,
        shared: shared.read,
        unreadable: [
          ...own.unreadable.map(unread => unreadableAccountOf({ list: AccountList.OWN, item: unread.item, issues: unread.issues })),
          ...shared.unreadable.map(unread => unreadableAccountOf({ list: AccountList.SHARED, item: unread.item, issues: unread.issues })),
        ],
      }
    },
    addressBook: async () =>
      readAnswer({ response: await authed({ method: HttpMethod.GET, route: ApiRoute.ADDRESS_BOOK }), schema: addressBookEnvelope }),
    sign: async ({ id, signature }) =>
      readOk({
        response: await authed({
          method: HttpMethod.POST,
          route: ApiRoute.SIGNATURE_REQUESTS,
          suffix: `/${encodeURIComponent(id)}/${RequestAction.SIGN}`,
          body: { signature },
        }),
      }),
    decline: async ({ id, reason }) =>
      readOk({
        response: await authed({
          method: HttpMethod.POST,
          route: ApiRoute.SIGNATURE_REQUESTS,
          suffix: `/${encodeURIComponent(id)}/${RequestAction.DECLINE}`,
          body: { reason },
        }),
      }),
    apiGet: ({ path }) => authed({ method: HttpMethod.GET, route: ApiRoute.API, suffix: path }),
    agentNames: async () => {
      // Public, as the web's page loads it: no session needed.
      const response = await call({ method: HttpMethod.GET, route: ApiRoute.DEPLOYMENT, accept: DEPLOYMENT_CONTENT_TYPE })
      if (!response.ok) {
        await response.body?.cancel()
        throw new ApiError({ message: ApiErrorText.FAILED, status: response.status })
      }
      return agentNamesOf({ script: await response.text() })
    },
    events: async ({ signal }) => {
      const response = await authed({
        method: HttpMethod.GET,
        route: ApiRoute.EVENTS,
        signal,
        accept: EVENT_STREAM_CONTENT_TYPE,
        // This signer sends Main's wallet transactions: lebroker leaves them to it while its stream is open.
        extra: { [MAIN_SIGNER_CAPABILITIES_HEADER]: SENDS_TRANSACTIONS },
      })
      if (!response.ok) {
        await response.body?.cancel()
        throw new ApiError({ message: ApiErrorText.FAILED, status: response.status })
      }
      return response
    },
  }
}

export { createApiClient }
