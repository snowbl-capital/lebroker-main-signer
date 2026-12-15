// A stand-in for lebroker's hosted account process, for tests: its sign-in, session cookie, origin check, accounts,
// signature requests and event stream, each checked as the service checks them, and an address book listed as given,
// unchecked, as a service gone wrong may list it. Tests only.
import { randomUUID } from "node:crypto"
import { getAddress, verifyMessage, verifyTypedData } from "viem"
import { parseSiweMessage } from "viem/siwe"
import { ApiRoute, HttpMethod } from "../../api/enums"
import { ApiPath } from "../../lebroker/web/enums"
import { VENUE_DEPOSITS } from "../../lebroker/web/constants"
import { parseAddressBookMessage } from "../../lebroker/accounts/addressBookMessage/addressBookMessage"
import {
  AddressBookStatement,
  SignatureRequestState,
  SignaturePayloadKind,
  typedDataFromWire,
  UserAccess,
  WalletKind,
} from "../../lebroker/accounts/model"
import type { SignatureRequestView } from "../../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import {
  DECLINE_ROUTE,
  DEPLOYMENT_SETTINGS,
  FAKE_FUTURE_KIND,
  SESSION_COOKIE,
  SESSION_TTL_MS,
  SIGN_ROUTE,
  SIGNATURE_REQUESTS_FRAME,
} from "./constants"
import { LebrokerRefusalCode } from "../../walletSigner/enums"
import { declineBody, signBody, signInBody } from "./schema"
import type {
  Decline,
  FailSignProps,
  FakeApi,
  FakeApiProps,
  FakeEntry,
  FakeUser,
  JsonProps,
  RawItemProps,
  RequestProps,
  SessionBodyProps,
  SignIn,
  SignRouteProps,
  Submission,
  UserRequestProps,
  VerifyProps,
} from "./types"

async function verify({ address, payload, signature }: VerifyProps): Promise<boolean> {
  if (payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE) {
    return verifyMessage({ address, message: payload.message, signature })
  }
  // A transaction's hash: the real service reads it from its chain, which this fake doesn't reach.
  if (payload.kind === SignaturePayloadKind.TRANSACTION) {
    return /^0x[0-9a-fA-F]{64}$/.test(signature)
  }
  if (payload.kind !== SignaturePayloadKind.TYPED_DATA) {
    return false
  }
  return verifyTypedData({ address, signature, ...typedDataFromWire({ payload: payload.typedData }) })
}

function json({ body, status = 200, headers = {} }: JsonProps): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", ...headers } })
}

function sessionBody({ user }: SessionBodyProps) {
  return {
    user: { id: user.id, address: user.address, walletKind: WalletKind.EOA, access: UserAccess.ADMITTED },
    accountId: user.accounts[0]?.id ?? null,
    address: user.address,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  }
}

/** A change must come from the service's own origin, which the browser names: lebroker's `sameOrigin`. */
function sameOrigin({ request }: RequestProps): boolean {
  const origin = URL.parse(request.headers.get("origin") ?? "")
  return origin !== null && origin.host === request.headers.get("host")
}

function createFakeApi({ users, answerAs, deployment = DEPLOYMENT_SETTINGS }: FakeApiProps): FakeApi {
  const nonces = new Set<string>()
  const sessions = new Map<string, FakeUser>()
  const requests = new Map<string, SignatureRequestView[]>()
  const streams = new Map<string, Set<ReadableStreamDefaultController<Uint8Array>>>()
  const waiters = new Map<string, (submission: Submission) => void>()
  const submissions: Submission[] = []
  const signIns: SignIn[] = []
  const declines: Decline[] = []
  // The answer each signed request took, by its id: a transaction's hash is taken again as its answer, never another.
  const answered = new Map<string, string>()
  const calls: string[] = []
  const streamCapabilities: (string | null)[] = []
  const books = new Map<string, FakeEntry[]>()
  /** Main's deposit address answers, by venue then user. */
  const venueDeposits = new Map<string, unknown>()
  const encoder = new TextEncoder()
  let failure: FailSignProps | null = null
  // Failures left for the next signatures or declines: each call takes one.
  let signFailuresLeft = 0
  let declineFailure: FailSignProps | null = null
  let declineFailuresLeft = 0
  let bookFails = false
  let accountsFail = false
  let accountsFailStatus = 503
  let oddAnswers = false
  // Items of a shape the signer may not read, listed as given: requests, accounts, shared accounts, address-book entries.
  const rawRequests = new Map<string, unknown[]>()
  const rawAccounts = new Map<string, unknown[]>()
  const rawShared = new Map<string, unknown[]>()
  const rawEntries = new Map<string, unknown[]>()

  /** A raw request's id, when it names one. */
  function rawIdOf({ item }: RawItemProps): string | null {
    if (typeof item !== "object" || item === null || !("id" in item)) {
      return null
    }
    return typeof item.id === "string" ? item.id : null
  }

  /** A request as the service answers a change of it: as listed, or, answering oddly, of a kind the signer doesn't read. */
  function answerOf({ item }: RawItemProps): unknown {
    if (!oddAnswers || typeof item !== "object" || item === null) {
      return { request: item }
    }
    return { request: { ...item, kind: FAKE_FUTURE_KIND } }
  }

  function userOf({ request }: RequestProps): FakeUser | null {
    const pair = (request.headers.get("cookie") ?? "")
      .split(";")
      .map(part => part.trim())
      .find(part => part.startsWith(`${SESSION_COOKIE}=`))
    return pair === undefined ? null : (sessions.get(pair.slice(SESSION_COOKIE.length + 1)) ?? null)
  }

  async function signIn({ request }: RequestProps): Promise<Response> {
    const body = signInBody.parse(await request.json())
    const fields = parseSiweMessage(body.message)
    if (fields.domain !== request.headers.get("host") || fields.nonce === undefined || !nonces.delete(fields.nonce)) {
      return json({ body: { error: "The sign-in message was made for another site" }, status: 400 })
    }
    const user = users.find(own => fields.address !== undefined && own.address === getAddress(fields.address))
    if (user === undefined || !(await verifyMessage({ address: user.address, message: body.message, signature: body.signature }))) {
      return json({ body: { error: "The signature doesn't match the wallet" }, status: 401 })
    }
    signIns.push({
      address: user.address,
      domain: fields.domain,
      uri: fields.uri ?? "",
      statement: fields.statement ?? null,
      chainId: fields.chainId ?? 0,
      resources: fields.resources ?? [],
    })
    const token = randomUUID()
    sessions.set(token, user)
    return json({
      body: sessionBody({ user: answerAs === undefined ? user : { ...user, address: answerAs } }),
      headers: { "set-cookie": `${SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=43200` },
    })
  }

  function events({ request, user }: UserRequestProps): Response {
    streamCapabilities.push(request.headers.get("x-lebroker-main-signer-capabilities"))
    let opened: ReadableStreamDefaultController<Uint8Array> | null = null
    const stream = new ReadableStream<Uint8Array>({
      start: controller => {
        opened = controller
        const set = streams.get(user.id) ?? new Set()
        set.add(controller)
        streams.set(user.id, set)
        controller.enqueue(encoder.encode(": open\n\n"))
      },
      cancel: () => {
        if (opened !== null) {
          streams.get(user.id)?.delete(opened)
        }
      },
    })
    return new Response(stream, { headers: { "content-type": "text/event-stream", "cache-control": "no-store" } })
  }

  async function sign({ request, user, id }: SignRouteProps): Promise<Response> {
    const body = signBody.parse(await request.json())
    const found = (requests.get(user.id) ?? []).find(own => own.id === id)
    if (found === undefined) {
      return json({ body: { error: "This signature request isn't yours, or it's gone", code: LebrokerRefusalCode.NOT_FOUND }, status: 404 })
    }
    // Signed already, it answers as signed: a transaction to its own hash only, another being a second one sent.
    if (found.state === SignatureRequestState.SIGNED) {
      const held = answered.get(id) ?? ""
      if (found.payload.kind === SignaturePayloadKind.TRANSACTION && held.toLowerCase() !== body.signature.toLowerCase()) {
        return json({
          body: { error: "Another transaction already answers this request", code: LebrokerRefusalCode.OTHER_TRANSACTION },
          status: 409,
        })
      }
      return json({ body: answerOf({ item: found }) })
    }
    if (found.state !== SignatureRequestState.WAITING && found.state !== SignatureRequestState.DEFERRED) {
      return json({ body: { error: "This signature request is no longer open", code: LebrokerRefusalCode.SETTLED }, status: 409 })
    }
    if (!(await verify({ address: user.address, payload: found.payload, signature: body.signature }))) {
      return json({ body: { error: "This signature isn't Main's: sign it with the wallet you signed in with" }, status: 400 })
    }
    if (failure !== null) {
      const failed = failure
      signFailuresLeft -= 1
      if (signFailuresLeft <= 0) {
        failure = null
      }
      return json({ body: { error: failed.error, ...(failed.code === undefined ? {} : { code: failed.code }) }, status: failed.status })
    }
    found.state = SignatureRequestState.SIGNED
    answered.set(id, body.signature)
    const submission = { requestId: id, address: user.address, signature: body.signature }
    submissions.push(submission)
    waiters.get(id)?.(submission)
    return json({ body: answerOf({ item: found }) })
  }

  async function decline({ request, user, id }: SignRouteProps): Promise<Response> {
    const body = declineBody.parse(await request.json())
    const found = (requests.get(user.id) ?? []).find(own => own.id === id)
    const raw = (rawRequests.get(user.id) ?? []).find(item => rawIdOf({ item }) === id)
    if (found === undefined && raw === undefined) {
      return json({ body: { error: "This signature request isn't yours, or it's gone" }, status: 404 })
    }
    if (declineFailure !== null) {
      const failed = declineFailure
      declineFailuresLeft -= 1
      if (declineFailuresLeft <= 0) {
        declineFailure = null
      }
      return json({ body: { error: failed.error }, status: failed.status })
    }
    if (found !== undefined) {
      found.signerDeclined = body.reason
    }
    declines.push({ requestId: id, reason: body.reason })
    return json({ body: answerOf({ item: found ?? raw }) })
  }

  async function route({ request }: RequestProps): Promise<Response> {
    const url = new URL(request.url)
    const key = `${request.method} ${url.pathname}`
    calls.push(key)
    if (request.method !== HttpMethod.GET && !sameOrigin({ request })) {
      return json({ body: { error: "This change must come from the executor's own page" }, status: 403 })
    }
    if (key === `${HttpMethod.POST} ${ApiRoute.NONCE}`) {
      const nonce = randomUUID().replaceAll("-", "")
      nonces.add(nonce)
      return json({ body: { nonce } })
    }
    if (key === `${HttpMethod.POST} ${ApiRoute.SESSION}`) {
      return signIn({ request })
    }
    // Public, as the executor serves the web's page its settings.
    if (key === `${HttpMethod.GET} ${ApiRoute.DEPLOYMENT}`) {
      if (deployment === null) {
        return json({ body: { error: "Not found" }, status: 404 })
      }
      return new Response(
        `window.LEBROKER_DEPLOYMENT = ${JSON.stringify(deployment)}
`,
        {
          headers: { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" },
        },
      )
    }
    const user = userOf({ request })
    if (user === null) {
      return json({ body: { error: "Sign in first" }, status: 401 })
    }
    switch (key) {
      case `${HttpMethod.GET} ${ApiRoute.SESSION}`:
        return json({ body: sessionBody({ user }) })
      case `${HttpMethod.GET} ${ApiRoute.ACCOUNTS}`:
        if (accountsFail) {
          return json({ body: { error: "The accounts can't be read now" }, status: accountsFailStatus })
        }
        return json({
          body: {
            activeAccountId: user.accounts[0]?.id ?? null,
            accounts: [...user.accounts, ...(rawAccounts.get(user.id) ?? [])],
            closed: [],
            shared: [...(user.shared ?? []), ...(rawShared.get(user.id) ?? [])],
          },
        })
      case `${HttpMethod.GET} ${ApiRoute.SIGNATURE_REQUESTS}`: {
        // A transaction its signer declined is no longer listed to it, open still, its hash still taken from it.
        const open = (requests.get(user.id) ?? []).filter(
          own =>
            (own.state === SignatureRequestState.WAITING || own.state === SignatureRequestState.DEFERRED) &&
            !(own.payload.kind === SignaturePayloadKind.TRANSACTION && own.signerDeclined !== null),
        )
        return json({
          body: {
            requests: [...open, ...(rawRequests.get(user.id) ?? [])],
            waiting: open.filter(own => own.state === SignatureRequestState.WAITING).length,
            mainSigner: { connected: (streams.get(user.id)?.size ?? 0) > 0, since: null },
          },
        })
      }
      case `${HttpMethod.GET} ${ApiRoute.ADDRESS_BOOK}`:
        return bookFails
          ? json({ body: { error: "The address book can't be read now" }, status: 503 })
          : json({
              body: {
                entries: [
                  ...(books.get(user.id) ?? []).map((entry, index) => ({
                    id: `entry-${index + 1}`,
                    ...entry,
                    // The service's word of what the entry says, read here from the message, which nothing checks.
                    statement: parseAddressBookMessage({ message: entry.message })?.statement ?? AddressBookStatement.APPROVE,
                    deployment: parseAddressBookMessage({ message: entry.message })?.deployment ?? "",
                    signedAt: new Date(0).toISOString(),
                    addedAt: new Date(0).toISOString(),
                  })),
                  ...(rawEntries.get(user.id) ?? []),
                ],
              },
            })
      case `${HttpMethod.GET} ${ApiRoute.EVENTS}`:
        return events({ request, user })
      case `${HttpMethod.GET} ${ApiRoute.API}${ApiPath.BYBIT_DEPOSIT_ADDRESS}`:
      case `${HttpMethod.GET} ${ApiRoute.API}${ApiPath.BINANCE_DEPOSIT_ADDRESS}`: {
        const deposit = venueDeposits.get(`${url.pathname}:${user.id}`)
        return deposit === undefined ? json({ body: { error: "No key on this venue" }, status: 404 }) : json({ body: deposit })
      }
      default:
        break
    }
    const action = SIGN_ROUTE.exec(url.pathname)
    if (request.method === HttpMethod.POST && action !== null) {
      return sign({ request, user, id: action[1] ?? "" })
    }
    const declining = DECLINE_ROUTE.exec(url.pathname)
    if (request.method === HttpMethod.POST && declining !== null) {
      return decline({ request, user, id: declining[1] ?? "" })
    }
    return json({ body: { error: "Not found" }, status: 404 })
  }

  const server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: request => route({ request }) })

  return {
    url: new URL(`http://127.0.0.1:${server.port}`),
    submissions,
    signIns,
    declines,
    calls,
    streamCapabilities,
    addRequest: ({ userId, request }) => {
      requests.set(userId, [...(requests.get(userId) ?? []), request])
    },
    push: ({ userId }) => {
      for (const controller of streams.get(userId) ?? []) {
        controller.enqueue(encoder.encode(SIGNATURE_REQUESTS_FRAME))
      }
    },
    expireSessions: () => sessions.clear(),
    failNextSign: props => {
      failure = props
      signFailuresLeft = props.times ?? 1
    },
    failNextDeclines: props => {
      declineFailure = props
      declineFailuresLeft = props.times ?? 1
    },
    setVenueDeposit: ({ userId, venue, body }) => {
      venueDeposits.set(`${ApiRoute.API}${VENUE_DEPOSITS[venue].path}:${userId}`, body)
    },
    addEntry: ({ userId, message, signature, recipients = [] }) => {
      books.set(userId, [...(books.get(userId) ?? []), { message, signature, recipients }])
    },
    removeEntry: ({ userId, message }) => {
      books.set(
        userId,
        (books.get(userId) ?? []).filter(entry => entry.message !== message),
      )
    },
    failAddressBook: ({ failing }) => {
      bookFails = failing
    },
    failAccounts: ({ failing, status = 503 }) => {
      accountsFail = failing
      accountsFailStatus = status
    },
    answerOddly: ({ odd }) => {
      oddAnswers = odd
    },
    addRawRequest: ({ userId, item }) => {
      rawRequests.set(userId, [...(rawRequests.get(userId) ?? []), item])
    },
    addRawAccount: ({ userId, item, shared }) => {
      const lists = shared === true ? rawShared : rawAccounts
      lists.set(userId, [...(lists.get(userId) ?? []), item])
    },
    addRawEntry: ({ userId, item }) => {
      rawEntries.set(userId, [...(rawEntries.get(userId) ?? []), item])
    },
    connected: ({ userId }) => (streams.get(userId)?.size ?? 0) > 0,
    submitted: ({ requestId }) =>
      new Promise(resolve => {
        const already = submissions.find(own => own.requestId === requestId)
        if (already !== undefined) {
          resolve(already)
          return
        }
        waiters.set(requestId, resolve)
      }),
    stop: async () => {
      for (const set of streams.values()) {
        for (const controller of set) {
          try {
            controller.close()
          } catch {
            // Already closed by its reader.
          }
        }
      }
      await server.stop(true)
    },
  }
}

export { createFakeApi }
