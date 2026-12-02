import type { Hex } from "viem"
import type { z } from "zod"
import type { Logger } from "../log/types"
import type { ItemIssue } from "../helpers/readItems/types"
import type { SignatureRequestView } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import type { AccountView, SessionUser, SharedAccountView } from "../lebroker/web/types"
import type { ApiPath } from "../lebroker/web/enums"
import type { SignableRequestProps } from "../signableRequest/types"
import type { WalletKey } from "../wallets/wallets"
import type { AccountList, ApiRoute, HttpMethod } from "./enums"
import type { addressBookEnvelope, sessionBody, signedEntry } from "./schema"

type SessionBody = z.output<typeof sessionBody>

/** A session of the hosted service's: its user, Main, whose wallet signs. */
type Session = { user: SessionUser; accountId: string | null }

/**
 * A request that doesn't read whole, as much of it as reads (each null when it doesn't), and where it didn't read:
 * never signed, and declined when it waits.
 */
type UnreadableRequest = {
  id: string | null
  kind: string | null
  venue: string | null
  state: string | null
  expiresAt: string | null
  issues: ItemIssue[]
}

/** The requests that read, and those that didn't. */
type SignatureRequestsRead = { requests: SignatureRequestView[]; unreadable: UnreadableRequest[] }

/** An account that doesn't read whole: the list it's in, its id when that reads, and where it didn't read. */
type UnreadableAccount = { list: AccountList; id: string | null; issues: ItemIssue[] }

/** The user's accounts and those shared with them that read, and those that didn't, which are no destination. */
type AccountsRead = { accounts: AccountView[]; shared: SharedAccountView[]; unreadable: UnreadableAccount[] }

/** Main's address book as the service lists it (D70): its word only, each entry checked again before it's used. */
type AddressBookList = z.output<typeof addressBookEnvelope>

/** An entry of Main's address book as this signer reads it: the message Main signed, and its signature. */
type SignedEntry = z.output<typeof signedEntry>

type UnreadableRequestOfProps = { item: unknown; issues: ItemIssue[] }

type UnreadableAccountOfProps = { list: AccountList; item: unknown; issues: ItemIssue[] }

type ReadOkProps = { response: Response }

type CreateApiClientProps = {
  /** The service's origin. */
  baseUrl: URL
  wallet: WalletKey
  /** The chain a sign-in message names; null for Ethereum's. */
  chainId: number | null
  log: Logger
  fetch?: typeof globalThis.fetch
  now?: () => number
}

type SignProps = { id: string; signature: Hex }

/** `reason`: the allowlist's refusal, in its words. */
type DeclineProps = { id: string; reason: string }

type EventsProps = { signal: AbortSignal }

/** A read of the web's own, by its path: what its `fetchApi` reads under the session. */
type ApiGetProps = { path: ApiPath }

/**
 * lebroker's agents' names on Main's Hyperliquid and Aster in this deployment, as its deployment.js gives them to the
 * web: the only names an approval may go under.
 */
type AgentNames = Pick<SignableRequestProps, "hyperliquidAgentName" | "asterAgentName">

/** The deployment.js the executor serves, as text. */
type AgentNamesOfProps = { script: string }

/** One wallet's calls to lebroker, under its own session: signed in on first use, and again when it ends (401). */
type ApiClient = {
  signIn: () => Promise<Session>
  /** The session's user, once signed in; null before. */
  session: () => Session | null
  /** The requests, each read on its own: one that doesn't read is set aside, never the whole list. */
  signatureRequests: () => Promise<SignatureRequestsRead>
  /** The accounts, each read on its own: one that doesn't read is left out, never the whole list. */
  accounts: () => Promise<AccountsRead>
  addressBook: () => Promise<AddressBookList>
  /** Sends the signature; resolves once the service took it, whatever else its answer says. */
  sign: (props: SignProps) => Promise<void>
  /**
   * Tells lebroker this signer won't sign the request, and why: the user is offered it in the browser. Resolves once
   * the service took it, whatever else its answer says.
   */
  decline: (props: DeclineProps) => Promise<void>
  /** The event stream's open response, its body still to read. */
  events: (props: EventsProps) => Promise<Response>
  /** A read the web makes with its `fetchApi`, under this session: its answer, unread. */
  apiGet: (props: ApiGetProps) => Promise<Response>
  /** This deployment's agents' names, as its deployment.js gives them to the web, read again at each call. */
  agentNames: () => Promise<AgentNames>
}

/** `code`: the refusal's code where lebroker gives one beside its words (`ApiRefusalCode`), null otherwise. */
type ApiErrorProps = { message: string; status: number | null; code?: string | null }

type CallProps = {
  method: HttpMethod
  route: ApiRoute
  /** After the route: `/<id>/sign`, or a web path after `/api`. */
  suffix?: string
  body?: unknown
  signal?: AbortSignal
  accept?: string
  /** Headers this call adds: the stream's capabilities. */
  extra?: Readonly<Record<string, string>>
}

type ReadProps<T> = { response: Response; schema: z.ZodType<T> }

type SessionCookieProps = { response: Response }

export type {
  AccountsRead,
  AddressBookList,
  AgentNames,
  AgentNamesOfProps,
  ApiClient,
  ApiGetProps,
  ApiErrorProps,
  CallProps,
  CreateApiClientProps,
  DeclineProps,
  EventsProps,
  ReadOkProps,
  ReadProps,
  Session,
  SessionBody,
  SessionCookieProps,
  SignatureRequestsRead,
  SignedEntry,
  SignProps,
  UnreadableAccount,
  UnreadableAccountOfProps,
  UnreadableRequest,
  UnreadableRequestOfProps,
}
