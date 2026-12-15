import { isHex } from "viem"
import { ApiError } from "../api/errors"
import { isAddressBookMessage, verifiedAddressBookEntry } from "../lebroker/accounts/addressBookMessage/addressBookMessage"
import { issuesText } from "../helpers/readItems/readItems"
import { SignaturePayloadKind, SignatureRequestKind, SignatureRequestState } from "../lebroker/accounts/model"
import { VenueId } from "../lebroker/core/model"
import { ApiRefusalCode } from "../lebroker/web/enums"
import { withApiScope } from "../lebroker/web/helpers/fetchApi/fetchApi"
import {
  depositAddressOf,
  lighterAccountsOf,
  lighterIndexesOf,
} from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/utils"
import { POLYMARKET_PERPS_WITHDRAW_TYPE } from "../signableRequest/constants"
import type { ReadDepositAddress } from "../signableRequest/types"
import type { VerifiedEntry } from "../addressBookRecord/types"
import {
  DEPOSIT_ADDRESS_CACHE_MS,
  DEPOSIT_ADDRESS_PAUSE_MS,
  DEPOSIT_WITHDRAWAL_VENUES,
  FINAL_REFUSALS,
  HIGH_SURROGATE_FIRST,
  HIGH_SURROGATE_LAST,
  LIGHTER_ACCOUNTS_CACHE_MS,
  LIGHTER_ACCOUNTS_PAUSE_MS,
  LIGHTER_READS,
  MAX_DECLINE_REASON,
} from "./constants"
import { DeclineNote, HttpStatus, KeptAnswer, SignerRefusal } from "./enums"
import type {
  AsksAddressBookEntryProps,
  CreateDepositAddressReaderProps,
  CreateKeptReadsProps,
  CreateLighterAccountsReaderProps,
  CutTextProps,
  DeclineWordsProps,
  DepositAddressReader,
  DoublingWaitProps,
  ErrorTextProps,
  KeptAnswerOfProps,
  KeptReads,
  LighterAccountsReader,
  StatusOfProps,
  StillWaitsProps,
  Timers,
  TransientStatusProps,
  UnreadableReasonProps,
  VerifiedEntriesProps,
} from "./types"

/** An error's words for a log line: its message, never the object, which may carry what it was called with. */
function errorText({ error }: ErrorTextProps): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Reads kept a while once they answer, so passes every few seconds don't call a venue each time, and paused a while once
 * one fails (a read hides the venue's status, so a 429 or a 418 is among them): `key` names what's read, `pause` the
 * reads one failure stops. A failed or paused read gives nothing, which the allowlist refuses: nothing is signed. A read
 * that gives nothing isn't kept. A failure is told to `onFailure`, which logs it: the pause it starts says it once.
 */
function createKeptReads<T>({ now, keepMs, pauseMs }: CreateKeptReadsProps): KeptReads<T> {
  const answers = new Map<string, { value: T; at: number }>()
  const pausedUntil = new Map<string, number>()
  return async ({ key, pause, read, onFailure }) => {
    const kept = answers.get(key)
    if (kept !== undefined && now() - kept.at < keepMs) {
      return kept.value
    }
    if (now() < (pausedUntil.get(pause) ?? Number.NEGATIVE_INFINITY)) {
      return undefined
    }
    try {
      const value = await read()
      for (const [old, answer] of answers) {
        if (now() - answer.at >= keepMs) {
          answers.delete(old)
        }
      }
      if (value !== undefined) {
        answers.set(key, { value, at: now() })
      }
      return value
    } catch (error) {
      pausedUntil.set(pause, now() + pauseMs)
      onFailure({ error })
      return undefined
    }
  }
}

/**
 * One wallet's reads of its deposit address on a venue, for Main's withdrawal or LaMarge take paid straight into it
 * (lebroker's D49, D56): read by the signer itself, for the wallet's own address, just before it signs, as the web reads
 * it (`depositAddressOf`), never the request's word: Lighter's from Lighter; Bybit's and Binance's the one Main signed
 * there, read under the wallet's own session and taken only once Main's signature of it, under that venue's own type,
 * recovers here; through Polymarket's bridge, the address the bridge answers this signer itself. Read only for a request whose rule reads it, a withdrawal from a venue
 * that pays one or a LaMarge move, so no other request makes this machine call a venue. Kept and paused per what it
 * reads: the venue paid into, whether through the bridge, and whether it's the Perps margin's step to its Deposit
 * Wallet, which reads nothing.
 */
function createDepositAddressReader({ address, client, now, onFailure }: CreateDepositAddressReaderProps): DepositAddressReader {
  const reads = createKeptReads<ReadDepositAddress>({ now, keepMs: DEPOSIT_ADDRESS_CACHE_MS, pauseMs: DEPOSIT_ADDRESS_PAUSE_MS })
  return ({ request }) => {
    const payload = request.payload
    const read =
      request.kind === SignatureRequestKind.LAMARGE_MOVE ||
      (request.kind === SignatureRequestKind.WITHDRAWAL && request.venue !== null && DEPOSIT_WITHDRAWAL_VENUES.has(request.venue))
    if (payload.depositVenue === undefined || !read) {
      return Promise.resolve(undefined)
    }
    const toWallet = payload.kind === SignaturePayloadKind.TYPED_DATA && payload.typedData.primaryType === POLYMARKET_PERPS_WITHDRAW_TYPE
    const key = [payload.depositVenue, request.venue === VenueId.POLYMARKET_PERPS, toWallet].join(":")
    return reads({
      key,
      pause: key,
      read: () =>
        withApiScope({
          scope: { get: client.apiGet },
          run: () => depositAddressOf({ request, address, userId: client.session()?.user.id ?? null }),
        }),
      onFailure: ({ error }) => onFailure({ request, error }),
    })
  }
}

/**
 * The reads of the Lighter accounts a request names by index, a Main's Lighter transfer or a LaMarge move's Relay bridge
 * into Lighter, as the web reads them (`lighterAccountsOf`): from Lighter itself, never lebroker. Kept per set of
 * indexes, and paused all together once one fails.
 */
function createLighterAccountsReader({ now, onFailure }: CreateLighterAccountsReaderProps): LighterAccountsReader {
  const reads = createKeptReads<ReadonlyMap<number, string>>({
    now,
    keepMs: LIGHTER_ACCOUNTS_CACHE_MS,
    pauseMs: LIGHTER_ACCOUNTS_PAUSE_MS,
  })
  return ({ request }) => {
    return reads({
      key: lighterIndexesOf({ request }).join(","),
      pause: LIGHTER_READS,
      read: () => lighterAccountsOf({ request }),
      onFailure: ({ error }) => onFailure({ request, error }),
    })
  }
}

/**
 * The entries of the service's list this wallet's own key signed (lebroker's D70), each checked here: an entry counts
 * only when its message names this wallet's own address as Main and this deployment, and its signature recovers to
 * that address. What it says is read from the message as signed, never from the service's own fields.
 */
async function verifiedEntries({ entries, main, deployment }: VerifiedEntriesProps): Promise<VerifiedEntry[]> {
  const verified = await Promise.all(
    entries.map(async entry => {
      const signature = entry.signature
      if (!isHex(signature)) {
        return null
      }
      const content = await verifiedAddressBookEntry({ main, deployment, message: entry.message, signature })
      return content === null ? null : { message: entry.message, signature, content }
    }),
  )
  return verified.filter(entry => entry !== null)
}

/** Whether a request asks Main to sign an address-book entry, or a text that carries one: only the user does, in their wallet. */
function asksAddressBookEntry({ request }: AsksAddressBookEntryProps): boolean {
  return request.payload.kind === SignaturePayloadKind.PERSONAL_MESSAGE && isAddressBookMessage({ message: request.payload.message })
}

/** A call's status, as lebroker answered it; null when nothing answered. */
function statusOf({ error }: StatusOfProps): number | null {
  return error instanceof ApiError ? error.status : null
}

/**
 * Whether lebroker may take the call later: it didn't answer, failed (5xx), rate limited it (429), or the session
 * lapsed though it was opened again once (401).
 */
function transientStatus({ status }: TransientStatusProps): boolean {
  return status === null || status >= HttpStatus.SERVER_ERROR || status === HttpStatus.RATE_LIMITED || status === HttpStatus.UNAUTHORIZED
}

/**
 * Whether a request that didn't read still waits for a signature, so far as its state and expiry read: one whose state
 * doesn't read is taken as waiting, so it's declined rather than left silent; one put off or settled isn't.
 */
function stillWaits({ request, now }: StillWaitsProps): boolean {
  if (request.state !== null && request.state !== SignatureRequestState.WAITING) {
    return false
  }
  const expiresAt = request.expiresAt === null ? Number.NaN : Date.parse(request.expiresAt)
  return !(expiresAt <= now)
}

/**
 * A text cut to at most `max` characters as JavaScript counts them, as lebroker counts a decline's: never between the
 * two halves of a surrogate pair, whose first half the cut then leaves out.
 */
function cutText({ text, max }: CutTextProps): string {
  if (text.length <= max) {
    return text
  }
  const last = text.charCodeAt(max - 1)
  return text.slice(0, last >= HIGH_SURROGATE_FIRST && last <= HIGH_SURROGATE_LAST ? max - 1 : max)
}

/** The reason a request that didn't read is declined with: the fields that didn't, paths and codes only, cut to fit. */
function unreadableReason({ issues }: UnreadableReasonProps): string {
  return cutText({ text: `${SignerRefusal.UNREADABLE} ${issuesText({ issues })}`, max: MAX_DECLINE_REASON })
}

/**
 * A decline's words as lebroker takes them, cut to `MAX_DECLINE_REASON`. Where this signer signed a transaction for the
 * request, they name its hash, whole, whatever the reason: it may have reached its chain, and lebroker then keeps its
 * send this signer's, so no window sends a second, while its chain doesn't show it reverted.
 */
function declineWords({ reason, hash }: DeclineWordsProps): string {
  const words = cutText({ text: reason, max: MAX_DECLINE_REASON })
  if (hash === undefined || words.includes(hash)) {
    return words
  }
  const named = ` ${DeclineNote.SIGNED_TRANSACTION} ${hash}`
  return `${cutText({ text: reason, max: MAX_DECLINE_REASON - named.length })}${named}`
}

/**
 * What lebroker's answer to a kept transaction's hash reported again says: taken; not on chain yet for a request that
 * still waits for it (`TRANSACTION_UNSEEN`); final, a refusal that settles the request for this signer
 * (`FINAL_REFUSALS`); or anything else, which says nothing for good.
 */
function keptAnswerOf({ error }: KeptAnswerOfProps): KeptAnswer {
  if (error === null) {
    return KeptAnswer.TAKEN
  }
  const code = error instanceof ApiError ? error.code : null
  if (code === ApiRefusalCode.TRANSACTION_UNSEEN) {
    return KeptAnswer.UNSEEN
  }
  return code !== null && FINAL_REFUSALS.has(code) ? KeptAnswer.FINAL : KeptAnswer.LATER
}

/** How long to wait after `tries` tries: `first` after the first, twice as long after each, never more than `max`. */
function doublingWait({ tries, first, max }: DoublingWaitProps): number {
  return Math.min(first * 2 ** (tries - 1), max)
}

const runtimeTimers: Timers = {
  every: ({ ms, run }) => {
    const interval = setInterval(run, ms)
    return () => clearInterval(interval)
  },
  sleep: ({ ms, signal }) =>
    new Promise(resolve => {
      if (signal.aborted) {
        resolve()
        return
      }
      const timeout = setTimeout(done, ms)
      function done() {
        clearTimeout(timeout)
        signal.removeEventListener("abort", done)
        resolve()
      }
      signal.addEventListener("abort", done)
    }),
}

export {
  asksAddressBookEntry,
  createDepositAddressReader,
  createKeptReads,
  createLighterAccountsReader,
  cutText,
  declineWords,
  doublingWait,
  errorText,
  keptAnswerOf,
  runtimeTimers,
  statusOf,
  stillWaits,
  transientStatus,
  unreadableReason,
  verifiedEntries,
}
