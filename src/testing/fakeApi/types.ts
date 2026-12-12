import type { Address, Hex } from "viem"
import type { SignaturePayload } from "../../lebroker/accounts/model"
import type { DepositProofVenue } from "../../lebroker/signer/model"
import type { SignatureRequestView } from "../../lebroker/web/hooks/signatureRequests/useSignatureRequestsQueryList/types"
import type { AccountView, SharedAccountView } from "../../lebroker/web/types"

/** A user of the fake service: Main's address, their accounts, Main first, and the sub-accounts shared with them, none by default. */
type FakeUser = { id: string; address: Address; accounts: AccountView[]; shared?: SharedAccountView[] }

/**
 * `answerAs`: a service gone wrong, whose session names this address as the signed-in user's, whoever signed in.
 * `deployment`: the settings its deployment.js gives, production's agents' names by default; null, none served.
 */
type FakeApiProps = { users: FakeUser[]; answerAs?: Address; deployment?: Record<string, unknown> | null }

/** A signature the fake took, checked: it recovers to Main's address. */
type Submission = { requestId: string; address: Address; signature: Hex }

/** A sign-in the fake accepted, as its message read. */
type SignIn = { address: Address; domain: string; uri: string; statement: string | null; chainId: number; resources: string[] }

/** A refusal the signer told the fake. */
type Decline = { requestId: string; reason: string }

type AddRequestProps = { userId: string; request: SignatureRequestView }

type UserProps = { userId: string }

/** `times`: how many calls in a row fail so, one by default. `code`: the refusal's code beside its words, none by default. */
type FailSignProps = { status: number; error: string; times?: number; code?: string }

/**
 * An address-book entry the fake lists, as given, unchecked, as a service gone wrong may list anything: `recipients`, the
 * service's own word of what it approves, none by default.
 */
type AddEntryProps = { userId: string; message: string; signature: string; recipients?: { address: string; label: string }[] }

/** A user's address-book entry, as the fake lists it. */
type FakeEntry = Omit<AddEntryProps, "userId" | "recipients"> & { recipients: { address: string; label: string }[] }

type RemoveEntryProps = { userId: string; message: string }

type FailAddressBookProps = { failing: boolean }

type RequestIdProps = { requestId: string }

/** Whether a read fails from now on, and with what status: 503 by default. */
type FailingProps = { failing: boolean; status?: number }

/** Whether the service answers a change with a request of a kind the signer doesn't read, as a newer service may. */
type AnswerOddlyProps = { odd: boolean }

/** An item listed as given, of a shape the signer may not read. */
type AddRawProps = { userId: string; item: unknown }

/** An account listed as given: among the user's own, or those shared with them when said. */
type AddRawAccountProps = AddRawProps & { shared?: boolean }

type RawItemProps = { item: unknown }

/** What the service answers the user's read of Main's deposit address on `venue`, Bybit or Binance, as given, unchecked. */
type SetVenueDepositProps = { userId: string; venue: DepositProofVenue; body: unknown }

type FakeApi = {
  url: URL
  submissions: Submission[]
  signIns: SignIn[]
  declines: Decline[]
  /** Every call the fake answered, `METHOD path`, in order. */
  calls: string[]
  /** The capabilities header of each stream opened, in order: null where none was sent. */
  streamCapabilities: (string | null)[]
  addRequest: (props: AddRequestProps) => void
  /** Tells the user's open streams a request was asked or settled, as the service does. */
  push: (props: UserProps) => void
  /** Ends every session: the next call of each answers 401. */
  expireSessions: () => void
  /** The next submission is refused with this status, as when the venue fails. */
  failNextSign: (props: FailSignProps) => void
  /** The next declines are refused with this status. */
  failNextDeclines: (props: FailSignProps) => void
  /** Answers the user's reads of Main's deposit address on the venue so from now on; none answered before (404). */
  setVenueDeposit: (props: SetVenueDepositProps) => void
  addEntry: (props: AddEntryProps) => void
  /** Stops listing an entry, as a service gone wrong may hide one. */
  removeEntry: (props: RemoveEntryProps) => void
  /** Every read of the address book fails from now on (503), or reads again. */
  failAddressBook: (props: FailAddressBookProps) => void
  /** Every read of the accounts fails from now on (503), or reads again. */
  failAccounts: (props: FailingProps) => void
  answerOddly: (props: AnswerOddlyProps) => void
  /** Lists a request as given, after the others. */
  addRawRequest: (props: AddRawProps) => void
  /** Lists an account as given, after the others. */
  addRawAccount: (props: AddRawAccountProps) => void
  /** Lists an address-book entry as given, after the others. */
  addRawEntry: (props: AddRawProps) => void
  /** Whether the user has an event stream open: whether the service counts the Main signer as connected. */
  connected: (props: UserProps) => boolean
  /** Resolves once a signature for this request is taken. */
  submitted: (props: RequestIdProps) => Promise<Submission>
  stop: () => Promise<void>
}

type VerifyProps = { address: Address; payload: SignaturePayload; signature: Hex }

type JsonProps = { body: unknown; status?: number; headers?: Record<string, string> }

type RequestProps = { request: Request }

type UserRequestProps = RequestProps & { user: FakeUser }

type SignRouteProps = UserRequestProps & { id: string }

type SessionBodyProps = { user: FakeUser }

export type {
  AddEntryProps,
  AddRawAccountProps,
  AddRawProps,
  AnswerOddlyProps,
  AddRequestProps,
  Decline,
  FailAddressBookProps,
  FailingProps,
  FakeEntry,
  FailSignProps,
  FakeApi,
  FakeApiProps,
  FakeUser,
  JsonProps,
  RawItemProps,
  RemoveEntryProps,
  RequestIdProps,
  RequestProps,
  SessionBodyProps,
  SetVenueDepositProps,
  SignIn,
  SignRouteProps,
  Submission,
  UserProps,
  UserRequestProps,
  VerifyProps,
}
