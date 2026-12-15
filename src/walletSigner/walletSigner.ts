import type { Hex } from "viem"
import { ApiError } from "../api/errors"
import { readEvents } from "../eventStream/eventStream"
import { issuesText } from "../helpers/readItems/readItems"
import { LogEvent, StreamStage } from "../log/enums"
import { approvedRecipientsOf, withinClock } from "../lebroker/accounts/addressBookMessage/addressBookMessage"
import { AccountKind, SignaturePayloadKind, SignatureRequestKind, SignatureRequestState } from "../lebroker/accounts/model"
import { shortAddress } from "../lebroker/core/model"
import { ApiRefusalCode } from "../lebroker/web/enums"
import { UNSEEN_RETRY_MS, UNSEEN_TRIES } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/constants"
import { attestedOf, checkAttestedTake } from "../lebroker/web/hooks/signatureRequests/useSignatureRequestsMutationSign/utils"
import { SignableRefusal } from "../signableRequest/enums"
import { signableRequest } from "../signableRequest/signableRequest"
import type { Signable } from "../signableRequest/types"
import { signPayload } from "../signPayload/signPayload"
import { ChainRefusal } from "../walletChains/errors"
import {
  DROP_CONFIRM_MS,
  LOOKUP_WAIT_FIRST_MS,
  LOOKUP_WAIT_MAX_MS,
  MAX_BLIND_PASSES,
  MAX_SEND_ATTEMPTS,
  POLL_MS,
  RATE_LIMIT_BACKOFF_MAX_MS,
  RATE_LIMIT_BACKOFF_MS,
  REPORT_BACKOFF_MAX_MS,
  RESEND_WAIT_FIRST_MS,
  RESEND_WAIT_MAX_MS,
  SAFETY_POLL_MS,
  SETTLED_STATUSES,
  SIGNATURE_REQUESTS_EVENT,
  STALE_AFTER_MS,
  STREAM_RETRY_FIRST_MS,
  STREAM_RETRY_MAX_MS,
  UNKNOWN_KIND,
} from "./constants"
import { DropCause, FailedStep, HttpStatus, KeptAnswer, PassOutcome, ReadFailure, ReadSubject, SignerAction, SignerRefusal } from "./enums"
import type {
  AfterPassProps,
  CreateWalletSignerProps,
  DeclineProps,
  DeclineUnreadableProps,
  DropConfirmedProps,
  FailedTransactionProps,
  FollowSentProps,
  ForgetFollowingProps,
  ForgetProps,
  GiveUpProps,
  HandleProps,
  HeldChains,
  LogReadFailedProps,
  LogUnreadableAccountsProps,
  NoteRateLimitProps,
  OutcomeOfProps,
  KeptProps,
  PostRefusedProps,
  TransactionOfProps,
  WaitsStillProps,
  WalletSigner,
} from "./types"
import {
  asksAddressBookEntry,
  createDepositAddressReader,
  createLighterAccountsReader,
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
} from "./utils"

/**
 * Signs one Main wallet's signature requests as they wait (D2, D37), and only those lebroker's allowlist accepts (D43):
 * the very rules the web app runs before its wallet opens, against the user's accounts read again from the service. A
 * request the allowlist refuses is never signed: it's logged once, told to lebroker, and left for the user, in the
 * browser. Deferred requests (Later) are the user's choice and wait too. A request of a shape this signer doesn't read
 * is never signed, and declined the same way; when it can't read what deciding needs, pass after pass, it lets its
 * event stream go, so lebroker stops counting it as connected and offers the requests in the browser.
 */
function createWalletSigner({
  wallet,
  client,
  chainId,
  appOrigin,
  record,
  chains,
  sent,
  log,
  timers = runtimeTimers,
  now = Date.now,
}: CreateWalletSignerProps): WalletSigner {
  const stopping = new AbortController()
  // The deployment the address book's entries must name (D70): LEBROKER_URL's host, as the web writes its page's own.
  const deployment = new URL(appOrigin).host
  // Whether the last read of the address book failed: logged once, until one succeeds.
  let bookUnread = false
  // Requests this signer is done with: signed, or gone or settled when it sent its signature. Not looked at again.
  const done = new Set<string>()
  // Requests this signer gave up on (Main's key couldn't sign, or lebroker didn't take the signature): never signed,
  // declined with this reason on each stream.
  const gaveUp = new Map<string, string>()
  // Requests refused and logged: checked again on each pass, in case the user's accounts change, but told once.
  const refused = new Set<string>()
  // What didn't read and was told to the logs: told once.
  const unreadLogged = new Set<string>()
  // Refusals told to lebroker since the stream last opened: told again after, as lebroker keeps them in memory only.
  const declined = new Set<string>()
  const attempts = new Map<string, number>()
  // Tries of a transaction that failed before its hash went to lebroker, by request: signing it until it's kept, then
  // sending it to its chain, each counted on its own.
  const transactionAttempts = new Map<string, number>()
  const broadcastAttempts = new Map<string, number>()
  // Reports of a transaction's hash lebroker didn't see on chain yet (`TRANSACTION_UNSEEN`), by request.
  const unseenReports = new Map<string, number>()
  // Transactions this run sent to their chain, by request: each sent once, its hash reported again as often as needed.
  const broadcast = new Set<string>()
  // Main's transactions whose receipt was told to the logs, and those its chain reverted, by request: told once.
  const receiptsTold = new Set<string>()
  const reverted = new Set<string>()
  // Kept transactions whose hash lebroker answered for good, its request settled, gone or another wallet's: never sent
  // again, by request; forgotten once the request is back in this signer's own pass.
  const settledKept = new Set<string>()
  // Kept transactions first read as never to be mined nor sent, the chain not knowing them, by request: since when.
  const dropSince = new Map<string, number>()
  // Kept transactions unknown to their chain, asked of lebroker and sent again, by request: how many times, and not
  // again before when.
  const resendTries = new Map<string, number>()
  const resendNotBefore = new Map<string, number>()
  // Mined transactions' hashes reported again and not answered for good, by request: how many times, and not again
  // before when.
  const reportTries = new Map<string, number>()
  const reportNotBefore = new Map<string, number>()
  // Kept transactions no pass sends, read unknown to their chain with their nonce free, by request: since when, read so
  // in a row. Read so for `DROP_CONFIRM_MS`, one holds its chain for nothing the chain knows (`stuck`); for
  // `STALE_AFTER_MS`, it's dropped.
  const unknownSince = new Map<string, number>()
  const stuck = new Set<string>()
  // Kept transactions no pass sends, looked up on their chain, by request: how many times since they were last
  // followed by their request's pass, and not again before when.
  const lookupTries = new Map<string, number>()
  const lookupNotBefore = new Map<string, number>()
  const readDepositAddress = createDepositAddressReader({
    address: wallet.info.address,
    client,
    now,
    onFailure: ({ request, error }) => {
      log({
        event: LogEvent.READ_FAILED,
        wallet: wallet.info,
        request: { id: request.id, kind: request.kind, venue: request.venue },
        fields: { subject: ReadSubject.DEPOSIT_ADDRESS, error: errorText({ error }) },
      })
    },
  })
  const readLighterAccounts = createLighterAccountsReader({
    now,
    onFailure: ({ request, error }) => {
      log({
        event: LogEvent.READ_FAILED,
        wallet: wallet.info,
        request: { id: request.id, kind: request.kind, venue: request.venue },
        fields: { subject: ReadSubject.LIGHTER_ACCOUNTS, error: errorText({ error }) },
      })
    },
  })
  let running: Promise<void> | null = null
  let again = false
  let streamUp = false
  let lastPass = Number.NEGATIVE_INFINITY
  let stopPolling: (() => void) | null = null
  let watching: Promise<void> | null = null
  // Passes in a row that couldn't read what deciding needs: at `MAX_BLIND_PASSES`, the stream is let go.
  let blindPasses = 0
  // Stops the stream open now, when the signer lets it go; null while none is open.
  let streamStop: AbortController | null = null
  // Signatures to send again, not before this time: after a 429.
  const notBefore = new Map<string, number>()
  // Signatures refused for a lapsed session time and again: tried again on the next stream, or once this signer lets
  // its stream go; meanwhile each pass counts as blind.
  const heldForStream = new Set<string>()
  // Whether the last pass left a signature to send again: passes then run every few seconds.
  let retryPending = false
  // Whether a decline of this pass wasn't taken for now: the pass then counts as blind.
  let declineFailed = false
  // Whether lebroker rate limited a call of this pass (429), and how many passes in a row it did: passes then wait.
  let rateLimited = false
  let rateLimitedPasses = 0
  // No pass runs before this time, after passes lebroker rate limited.
  let passesNotBefore = Number.NEGATIVE_INFINITY
  // What waits for a pass that reads before the stream is opened again.
  const readableWaiters: (() => void)[] = []

  /**
   * The allowlist's reading of a request, with what it reads besides, as the web reads it before its wallet opens
   * (`signRequest`): a venue's deposit address and Lighter's accounts read by this signer itself, LaMarge's attestation
   * verified here, and a take's payment refused without one.
   */
  async function signableOf({ request, accounts, shared, approved, session, agentNames }: HandleProps): Promise<Signable> {
    // Only the user approves a recipient, in their wallet (D70): this signer never signs an address-book entry.
    if (asksAddressBookEntry({ request })) {
      return { ok: false, refusal: SignerRefusal.ADDRESS_BOOK_ENTRY }
    }
    // A transaction sent already, once the allowlist accepted it: its hash is reported, whatever a later check would say,
    // as one refused now would be left to the browser, which might send a second.
    const kept = sent.get({ main: wallet.info.address, requestId: request.id })
    if (request.payload.kind === SignaturePayloadKind.TRANSACTION && kept !== undefined) {
      return { ok: true, summary: { action: SignerAction.SENT_BEFORE, lines: [], chainId: kept.chainId } }
    }
    let attested
    try {
      // LaMarge's attestation, verified against its deployment's pinned attester, over what this wallet would sign.
      attested = await attestedOf({ request, address: session.user.address })
    } catch (error) {
      return { ok: false, refusal: errorText({ error }) }
    }
    const signable = signableRequest({
      request,
      user: session.user,
      accounts,
      shared,
      walletChainId: chainId,
      ...agentNames,
      // A payment into a venue goes only to the address this signer read itself, for its own wallet (D56).
      depositAddress: await readDepositAddress({ request }),
      // Lighter names its accounts by index alone: their owners as this signer read them from Lighter itself.
      lighterAccounts: await readLighterAccounts({ request }),
      attested,
      // Funds from Main go to another account only when an entry this wallet's own key signed approves it (D70); unread,
      // none is approved, and the allowlist says so (`ADDRESS_BOOK_UNREAD`), as the web's does.
      approvedRecipients: approved ?? undefined,
    })
    if (!signable.ok) {
      return signable
    }
    try {
      checkAttestedTake({ action: signable.summary.action, attested })
    } catch (error) {
      return { ok: false, refusal: errorText({ error }) }
    }
    return signable
  }

  /** A request's pass: signed, declined, or held because the address book it needs is unread (true then). */
  async function handle(props: HandleProps): Promise<boolean> {
    const request = props.request
    const logged = { id: request.id, kind: request.kind, venue: request.venue }
    const signable = await signableOf(props)
    // Unread, the address book decides nothing: a request that needs it is neither signed nor declined this pass.
    if (!signable.ok && signable.refusal === SignableRefusal.ADDRESS_BOOK_UNREAD) {
      return true
    }
    if (!signable.ok) {
      if (!refused.has(request.id)) {
        refused.add(request.id)
        log({ event: LogEvent.REFUSED, wallet: wallet.info, request: logged, fields: { reason: signable.refusal } })
      }
      await decline({ id: request.id, reason: signable.refusal, logged })
      return false
    }
    let signature: Hex
    const payload = request.payload
    const transaction = payload.kind === SignaturePayloadKind.TRANSACTION
    if (payload.kind === SignaturePayloadKind.TRANSACTION) {
      // Main's wallet sends what the allowlist accepted, exactly as asked: its hash is what lebroker takes as its answer.
      const hash = await transactionOf({
        request,
        transaction: payload.transaction,
        logged,
        busy: props.busy,
        heldBy: props.heldBy,
      })
      if (hash === null) {
        return false
      }
      signature = hash
    } else {
      try {
        signature = await signPayload({ account: wallet.account(), payload, chainId: signable.summary.chainId })
      } catch (error) {
        log({
          event: LogEvent.FAILED,
          wallet: wallet.info,
          request: logged,
          fields: { step: FailedStep.SIGN, error: errorText({ error }) },
        })
        await giveUp({ id: request.id, reason: SignerRefusal.SIGN_FAILED, logged })
        return false
      }
    }
    try {
      await client.sign({ id: request.id, signature })
    } catch (error) {
      // A hash lebroker doesn't see on chain yet: just sent, the same hash is reported again a few seconds apart.
      if (transaction && error instanceof ApiError && error.code === ApiRefusalCode.TRANSACTION_UNSEEN) {
        const reports = (unseenReports.get(request.id) ?? 0) + 1
        unseenReports.set(request.id, reports)
        const retry = reports < UNSEEN_TRIES
        log({
          event: LogEvent.FAILED,
          wallet: wallet.info,
          request: logged,
          fields: { step: FailedStep.SEND, error: errorText({ error }), hash: signature, attempt: reports, retry },
        })
        if (retry) {
          retryPending = true
          notBefore.set(request.id, now() + UNSEEN_RETRY_MS)
          return false
        }
        await postRefused({ id: request.id, hash: signature, error, logged })
        return false
      }
      const attempt = (attempts.get(request.id) ?? 0) + 1
      attempts.set(request.id, attempt)
      noteRateLimit({ error })
      const status = statusOf({ error })
      const retry = transientStatus({ status }) && attempt < MAX_SEND_ATTEMPTS
      log({
        event: LogEvent.FAILED,
        wallet: wallet.info,
        request: logged,
        fields: { step: FailedStep.SEND, error: errorText({ error }), status, attempt, retry },
      })
      if (retry) {
        retryPending = true
        if (status === HttpStatus.RATE_LIMITED) {
          notBefore.set(request.id, now() + RATE_LIMIT_BACKOFF_MS * 2 ** (attempt - 1))
        }
        return false
      }
      // Gone, settled meanwhile, or refused by its venue, which settles it: nothing is left to decline.
      if (status !== null && SETTLED_STATUSES.has(status)) {
        done.add(request.id)
        forget({ id: request.id })
        return false
      }
      // A session that lapses time and again is no reason to give the request up for good: tried on the next stream.
      if (status === HttpStatus.UNAUTHORIZED) {
        heldForStream.add(request.id)
        forget({ id: request.id })
        return true
      }
      // Refused, or failed time and again: the browser's, told so in lebroker's words, rather than left silent.
      if (transaction) {
        await postRefused({ id: request.id, hash: signature, error, logged })
        return false
      }
      await giveUp({ id: request.id, reason: `${SignerRefusal.SEND_REFUSED} ${errorText({ error })}`, logged })
      return false
    }
    done.add(request.id)
    forget({ id: request.id })
    unseenReports.delete(request.id)
    log({
      event: LogEvent.SIGNED,
      wallet: wallet.info,
      request: logged,
      fields: { action: signable.summary.action, chainId: signable.summary.chainId, ...(transaction ? { hash: signature } : {}) },
    })
    return false
  }

  /**
   * The hash of Main's transaction for a request: the one sent already, by this run or one before it, kept on disk
   * (`sent`), never a second one; or, the request read again as still waiting just before, Main's transaction signed
   * with its key, kept on disk, then sent. One at a time per chain: while one sent before isn't mined, the next waits for
   * a later pass, as a deposit's gas estimate needs its approval mined; while one its chain doesn't know holds it
   * (`heldBy`), the next is declined, the browser's rather than left to lapse. Null when there's nothing to report this
   * pass: it waits, or it was declined.
   */
  async function transactionOf({ request, transaction, logged, busy, heldBy }: TransactionOfProps): Promise<Hex | null> {
    const main = wallet.info.address
    let kept = sent.get({ main, requestId: request.id })
    if (kept === undefined) {
      const holder = heldBy.get(transaction.chainId)
      if (busy.has(transaction.chainId) && holder === undefined) {
        retryPending = true
        return null
      }
      if (holder !== undefined) {
        // Nothing was signed for it: its words name the earlier transaction cut short, never a hash lebroker would read
        // as this request's.
        const reason = `${SignerRefusal.CHAIN_HELD} ${shortAddress({ address: holder })}`
        if (!refused.has(request.id)) {
          refused.add(request.id)
          log({ event: LogEvent.REFUSED, wallet: wallet.info, request: logged, fields: { reason, hash: holder } })
        }
        await giveUp({ id: request.id, reason, logged })
        return null
      }
      // Read again just before anything is sent: one settled, put off or expired meanwhile is left alone.
      if (!(await waitsStill({ id: request.id }))) {
        return null
      }
      let signed
      try {
        signed = await chains.sign(transaction)
      } catch (error) {
        if (error instanceof ChainRefusal) {
          if (!refused.has(request.id)) {
            refused.add(request.id)
            log({ event: LogEvent.REFUSED, wallet: wallet.info, request: logged, fields: { reason: error.message } })
          }
          // Never sent here later, once the browser may have sent it: given up for good.
          await giveUp({ id: request.id, reason: error.message, logged })
          return null
        }
        return await failedTransaction({ id: request.id, error, logged, step: FailedStep.TRANSACTION })
      }
      kept = { main, requestId: request.id, chainId: transaction.chainId, hash: signed.hash, raw: signed.raw }
      try {
        // On disk before it's sent: a restart then reports this hash, and never sends a second transaction.
        await sent.keep({ transaction: kept })
      } catch (error) {
        log({
          event: LogEvent.FAILED,
          wallet: wallet.info,
          request: logged,
          fields: { step: FailedStep.RECORD, error: errorText({ error }) },
        })
        retryPending = true
        return null
      }
      // Signed and kept: its sending's failures are counted from none.
      transactionAttempts.delete(request.id)
    }
    busy.add(kept.chainId)
    if (!broadcast.has(request.id)) {
      try {
        await chains.broadcast(kept)
      } catch (error) {
        return await failedTransaction({ id: request.id, error, logged, step: FailedStep.BROADCAST })
      }
      broadcastAttempts.delete(request.id)
      broadcast.add(request.id)
      log({ event: LogEvent.SENT, wallet: wallet.info, request: logged, fields: { hash: kept.hash, chainId: kept.chainId } })
    }
    return kept.hash
  }

  /**
   * A transaction that failed before its hash went to lebroker, signing it or sending it to its chain: tried again on
   * the next passes, `MAX_SEND_ATTEMPTS` times in all for each, then the browser's. One never signed is declined as
   * nothing sent. One signed may have reached its chain all the same, as an RPC may fail once its chain took it: its
   * decline names its hash, so lebroker keeps its send this signer's and no window sends a second, and it stays in the
   * record, followed after (`followSent`).
   */
  async function failedTransaction({ id, error, logged, step }: FailedTransactionProps): Promise<null> {
    const tries = step === FailedStep.BROADCAST ? broadcastAttempts : transactionAttempts
    const attempt = (tries.get(id) ?? 0) + 1
    tries.set(id, attempt)
    const retry = attempt < MAX_SEND_ATTEMPTS
    const kept = sent.get({ main: wallet.info.address, requestId: id })
    log({
      event: LogEvent.FAILED,
      wallet: wallet.info,
      request: logged,
      fields: { step, error: errorText({ error }), attempt, retry, ...(kept === undefined ? {} : { hash: kept.hash }) },
    })
    if (retry) {
      retryPending = true
      return null
    }
    tries.delete(id)
    const reason = kept === undefined ? SignerRefusal.TRANSACTION_FAILED : `${SignerRefusal.SENT_UNCONFIRMED} ${kept.hash}`
    await giveUp({ id, reason, logged })
    return null
  }

  /**
   * lebroker didn't take the hash of a transaction this signer sent: the browser's, told the hash so the user checks it
   * before sending another; told it failed on chain, rather than lebroker's words, when its receipt says it reverted.
   */
  async function postRefused({ id, hash, error, logged }: PostRefusedProps): Promise<void> {
    unseenReports.delete(id)
    // lebroker refuses a reverted transaction's hash as not Main's: its receipt, read now, says what happened.
    const kept = sent.get({ main: wallet.info.address, requestId: id })
    const receipt = kept === undefined ? null : await chains.receipt({ chainId: kept.chainId, hash }).catch(() => null)
    const failed = reverted.has(id) || receipt?.reverted === true
    const reason = failed ? `${SignerRefusal.REVERTED} ${hash}` : `${SignerRefusal.SENT_UNTAKEN} ${hash}: ${errorText({ error })}`
    await giveUp({ id, reason, logged })
  }

  /** Whether lebroker lists a request as still waiting, read again now; a read that fails says no, for now. */
  async function waitsStill({ id }: WaitsStillProps): Promise<boolean> {
    try {
      const listed = await client.signatureRequests()
      return listed.requests.some(
        request => request.id === id && request.state === SignatureRequestState.WAITING && Date.parse(request.expiresAt) > now(),
      )
    } catch (error) {
      logReadFailed({ subject: ReadSubject.REQUESTS, error })
      retryPending = true
      return false
    }
  }

  /**
   * Main's transactions this signer sent, followed to their receipt at each pass: a mined one is told to the logs once,
   * mined or reverted. One whose request waits for this signer, not given up on, is its pass's to send and report. Any
   * other is settled here (`settleUnmined`, `reportMined`), and leaves the record once mined or reverted and its hash
   * answered for good, or once it can never be mined, never on a failed read alone. The chains where one may still be
   * mined, or can't be read: the next transaction there waits (`busy`), or is declined where one its chain hasn't known
   * for a while holds it (`heldBy`).
   */
  async function followSent({ waiting }: FollowSentProps): Promise<HeldChains> {
    const busy = new Set<number>()
    const heldBy = new Map<number, Hex>()
    for (const kept of sent.sentOf({ main: wallet.info.address })) {
      const id = kept.requestId
      const logged = { id, kind: SignatureRequestKind.LAMARGE_MOVE, venue: null }
      // Its request waits for this signer, not given up on: that request's pass sends it and reports its hash, and what
      // was read of it while it didn't says nothing more.
      const ownPass = waiting.has(id) && !gaveUp.has(id)
      if (ownPass) {
        settledKept.delete(id)
        forgetFollowing({ id })
      }
      let receipt
      try {
        receipt = await chains.receipt({ chainId: kept.chainId, hash: kept.hash })
      } catch (error) {
        log({
          event: LogEvent.FAILED,
          wallet: wallet.info,
          request: logged,
          fields: { step: FailedStep.RECEIPT, error: errorText({ error }) },
        })
        busy.add(kept.chainId)
        continue
      }
      if (receipt === null) {
        const dropped = !ownPass && (await settleUnmined({ kept, logged }))
        if (!dropped) {
          busy.add(kept.chainId)
        }
        if (!dropped && stuck.has(id)) {
          heldBy.set(kept.chainId, kept.hash)
        }
        continue
      }
      forgetFollowing({ id })
      if (!receiptsTold.has(id)) {
        receiptsTold.add(id)
        if (receipt.reverted) {
          reverted.add(id)
        }
        log({
          event: receipt.reverted ? LogEvent.REVERTED : LogEvent.MINED,
          wallet: wallet.info,
          request: logged,
          fields: { hash: kept.hash, chainId: kept.chainId },
        })
      }
      if (ownPass) {
        continue
      }
      // Mined, its hash goes to lebroker until it answers for good: it's the request's answer, whenever it landed.
      if (!done.has(id) && !receipt.reverted && !(await reportMined({ kept, logged }))) {
        continue
      }
      await forgetKept({ kept, logged })
    }
    return { busy, heldBy }
  }

  /**
   * A kept transaction not mined whose request no pass sends: given up on, no longer listed to this signer, or its hash
   * taken already while it was waiting to be mined. Its chain is read first (`lookup`), no sooner than
   * `LOOKUP_WAIT_FIRST_MS` after the last time, twice as long after each, its receipt meanwhile read at each pass. Known
   * there, it waits. Unknown, its nonce taken by another transaction, it can never be mined: dropped
   * (`dropConfirmed`). Unknown, its nonce free, it may still be: the same transaction is sent again, as signed, once its
   * hash is lebroker's already, or lebroker answers it still waits for it, unseen on chain (`TRANSACTION_UNSEEN`); asked
   * and sent no sooner than `RESEND_WAIT_FIRST_MS` after the last time, twice as long after each. lebroker answering its
   * request settled, gone or another wallet's, it's never sent again, and dropped. Unknown so for `DROP_CONFIRM_MS`, it
   * holds its chain for nothing the chain knows (`stuck`); for `STALE_AFTER_MS`, its chain refuses it for good: dropped,
   * and the next transaction there takes its nonce, so the two can't both land. True once it left the record.
   */
  async function settleUnmined({ kept, logged }: KeptProps): Promise<boolean> {
    const id = kept.requestId
    if (now() < (lookupNotBefore.get(id) ?? Number.NEGATIVE_INFINITY)) {
      return false
    }
    const lookups = (lookupTries.get(id) ?? 0) + 1
    lookupTries.set(id, lookups)
    const nextLookup = now() + doublingWait({ tries: lookups, first: LOOKUP_WAIT_FIRST_MS, max: LOOKUP_WAIT_MAX_MS })
    lookupNotBefore.set(id, nextLookup)
    let lookup
    try {
      lookup = await chains.lookup(kept)
    } catch (error) {
      log({
        event: LogEvent.FAILED,
        wallet: wallet.info,
        request: logged,
        fields: { step: FailedStep.LOOKUP, error: errorText({ error }), hash: kept.hash },
      })
      dropSince.delete(id)
      return false
    }
    if (lookup.known) {
      dropSince.delete(id)
      unknownSince.delete(id)
      stuck.delete(id)
      return false
    }
    if (lookup.nonceUsed) {
      unknownSince.delete(id)
      stuck.delete(id)
      return await dropConfirmed({ kept, logged, cause: DropCause.NONCE_USED })
    }
    const since = unknownSince.get(id) ?? now()
    unknownSince.set(id, since)
    if (now() - since >= STALE_AFTER_MS) {
      return await dropKept({ kept, logged, cause: DropCause.STALE })
    }
    if (now() - since >= DROP_CONFIRM_MS) {
      stuck.add(id)
    }
    // Read again by the time it'd hold its chain for nothing it knows, then by the time it'd be stale, whatever the
    // reads' own wait: one known long before is read so soon after its chain let it go.
    lookupNotBefore.set(id, Math.min(nextLookup, since + (stuck.has(id) ? STALE_AFTER_MS : DROP_CONFIRM_MS)))
    if (!settledKept.has(id) && now() >= (resendNotBefore.get(id) ?? Number.NEGATIVE_INFINITY)) {
      const answer = done.has(id) ? null : await reportKept({ kept, logged })
      if (answer === KeptAnswer.FINAL) {
        settledKept.add(id)
      } else {
        const resends = (resendTries.get(id) ?? 0) + 1
        resendTries.set(id, resends)
        resendNotBefore.set(id, now() + doublingWait({ tries: resends, first: RESEND_WAIT_FIRST_MS, max: RESEND_WAIT_MAX_MS }))
      }
      // lebroker holds this hash as the request's answer, or still waits for it: the same transaction, never another.
      if (done.has(id) || answer === KeptAnswer.UNSEEN) {
        await sendAgain({ kept, logged })
      }
    }
    if (!done.has(id) && settledKept.has(id)) {
      return await dropConfirmed({ kept, logged, cause: DropCause.SETTLED })
    }
    dropSince.delete(id)
    return false
  }

  /**
   * Drops from the record a kept transaction read as never to be mined nor sent, for `cause`, once read so on two
   * passes `DROP_CONFIRM_MS` apart: read again then, whatever the reads' own wait. True once dropped.
   */
  async function dropConfirmed({ kept, logged, cause }: DropConfirmedProps): Promise<boolean> {
    const id = kept.requestId
    const since = dropSince.get(id) ?? now()
    dropSince.set(id, since)
    if (now() - since < DROP_CONFIRM_MS) {
      lookupNotBefore.set(id, since + DROP_CONFIRM_MS)
      return false
    }
    return await dropKept({ kept, logged, cause })
  }

  /** Drops a kept transaction from the record for `cause`, told to the logs with its hash. True once dropped. */
  async function dropKept({ kept, logged, cause }: DropConfirmedProps): Promise<boolean> {
    if (!(await forgetKept({ kept, logged }))) {
      return false
    }
    forgetFollowing({ id: kept.requestId })
    log({ event: LogEvent.DROPPED, wallet: wallet.info, request: logged, fields: { hash: kept.hash, chainId: kept.chainId, cause } })
    return true
  }

  /** Forgets what was read of a kept transaction on its chain, and when it's read or sent again next. */
  function forgetFollowing({ id }: ForgetFollowingProps): void {
    dropSince.delete(id)
    unknownSince.delete(id)
    stuck.delete(id)
    lookupTries.delete(id)
    lookupNotBefore.delete(id)
    resendTries.delete(id)
    resendNotBefore.delete(id)
  }

  /**
   * A mined transaction's hash reported to lebroker, whose request no pass reports: given up on, or no longer listed to
   * this signer. True once lebroker answered for good, taken or not; false while it may yet take it, reported again
   * `UNSEEN_TRIES` times `UNSEEN_RETRY_MS` apart, as a request's own report, then twice as long after each.
   */
  async function reportMined({ kept, logged }: KeptProps): Promise<boolean> {
    const id = kept.requestId
    if (now() < (reportNotBefore.get(id) ?? Number.NEGATIVE_INFINITY)) {
      return false
    }
    const answer = await reportKept({ kept, logged })
    if (answer === KeptAnswer.TAKEN || answer === KeptAnswer.FINAL) {
      reportTries.delete(id)
      reportNotBefore.delete(id)
      return true
    }
    const tries = (reportTries.get(id) ?? 0) + 1
    reportTries.set(id, tries)
    const wait = tries < UNSEEN_TRIES ? UNSEEN_RETRY_MS : Math.min(UNSEEN_RETRY_MS * 2 ** (tries - UNSEEN_TRIES + 1), REPORT_BACKOFF_MAX_MS)
    reportNotBefore.set(id, now() + wait)
    // A few seconds apart at first, as a pass every few seconds runs while one waits; on the passes' own pace after.
    if (tries < UNSEEN_TRIES) {
      retryPending = true
    }
    return false
  }

  /** Reports a kept transaction's hash as its request's answer, again: what lebroker says of it. */
  async function reportKept({ kept, logged }: KeptProps): Promise<KeptAnswer> {
    let error: unknown = null
    try {
      await client.sign({ id: kept.requestId, signature: kept.hash })
    } catch (caught) {
      noteRateLimit({ error: caught })
      error = caught
    }
    const answer = keptAnswerOf({ error })
    if (answer === KeptAnswer.TAKEN) {
      if (!done.has(kept.requestId)) {
        done.add(kept.requestId)
        forget({ id: kept.requestId })
        log({
          event: LogEvent.SIGNED,
          wallet: wallet.info,
          request: logged,
          fields: { action: SignerAction.SENT_BEFORE, chainId: kept.chainId, hash: kept.hash },
        })
      }
      return answer
    }
    log({
      event: LogEvent.FAILED,
      wallet: wallet.info,
      request: logged,
      fields: {
        step: FailedStep.SEND,
        error: errorText({ error }),
        status: statusOf({ error }),
        hash: kept.hash,
        retry: answer !== KeptAnswer.FINAL,
      },
    })
    return answer
  }

  /**
   * Sends a kept transaction again, exactly as Main's key signed it, never signed afresh: a chain that has it knows it.
   * Taken or known there, what was read of it as unknown is forgotten.
   */
  async function sendAgain({ kept, logged }: KeptProps): Promise<void> {
    try {
      await chains.broadcast(kept)
    } catch (error) {
      log({
        event: LogEvent.FAILED,
        wallet: wallet.info,
        request: logged,
        fields: { step: FailedStep.BROADCAST, error: errorText({ error }), hash: kept.hash },
      })
      return
    }
    broadcast.add(kept.requestId)
    // Its chain took it again, or knew it: unknown there, it's counted afresh, and holds its chain for nothing it knows no
    // more.
    unknownSince.delete(kept.requestId)
    stuck.delete(kept.requestId)
    dropSince.delete(kept.requestId)
    log({ event: LogEvent.SENT, wallet: wallet.info, request: logged, fields: { hash: kept.hash, chainId: kept.chainId } })
  }

  /** Drops a transaction from the record; true once done, false when the file couldn't be written (tried again later). */
  async function forgetKept({ kept, logged }: KeptProps): Promise<boolean> {
    try {
      await sent.forget({ main: wallet.info.address, requestId: kept.requestId })
      return true
    } catch (error) {
      log({
        event: LogEvent.FAILED,
        wallet: wallet.info,
        request: logged,
        fields: { step: FailedStep.RECORD, error: errorText({ error }) },
      })
      return false
    }
  }

  /** Gives a request up for good: never signed, declined now and on each stream after. */
  async function giveUp({ id, reason, logged }: GiveUpProps): Promise<void> {
    gaveUp.set(id, reason)
    forget({ id })
    await decline({ id, reason, logged })
  }

  /** Drops what was kept to send a request's signature again, once its sending ended. */
  function forget({ id }: ForgetProps): void {
    attempts.delete(id)
    notBefore.delete(id)
  }

  /** Notes a call lebroker rate limited (429): the passes after this one wait. */
  function noteRateLimit({ error }: NoteRateLimitProps): void {
    if (statusOf({ error }) === HttpStatus.RATE_LIMITED) {
      rateLimited = true
    }
  }

  /**
   * Tells lebroker this signer won't sign a request, once per stream: the user's pages then offer it in the browser at
   * once, and their channels hear it, rather than waiting on this signer. Told again on the next pass when lebroker
   * didn't answer, failed, rate limited it, or didn't take this session as its signer's; the pass then counts as blind,
   * so a decline that keeps failing lets the stream go. Its words name the hash of the transaction this signer signed for
   * it, if any, whatever the reason: lebroker then keeps its send this signer's, so no window sends a second.
   */
  async function decline({ id, reason, logged }: DeclineProps): Promise<void> {
    if (declined.has(id)) {
      return
    }
    declined.add(id)
    const hash = sent.get({ main: wallet.info.address, requestId: id })?.hash
    try {
      await client.decline({ id, reason: declineWords({ reason, hash }) })
    } catch (error) {
      noteRateLimit({ error })
      const status = statusOf({ error })
      if (transientStatus({ status }) || status === HttpStatus.FORBIDDEN) {
        declined.delete(id)
        declineFailed = true
      }
      log({
        event: LogEvent.FAILED,
        wallet: wallet.info,
        request: logged,
        fields: { step: FailedStep.DECLINE, error: errorText({ error }), status },
      })
    }
  }

  /**
   * The recipients this wallet's own key approves now (D70): the service's entries, each checked here, never its word,
   * added to those this machine kept, and for each address the latest dated one holding. A withdrawal seen once holds
   * though the service stops listing it; one dated past this machine's clock by more than `ADDRESS_BOOK_MAX_SKEW_MS`
   * says nothing. Null when the address book can't be read: logged once until a read succeeds.
   */
  async function readApproved(): Promise<string[] | null> {
    let listed
    try {
      listed = (await client.addressBook()).entries
    } catch (error) {
      noteRateLimit({ error })
      if (!bookUnread) {
        bookUnread = true
        logReadFailed({ subject: ReadSubject.ADDRESS_BOOK, error })
      }
      return null
    }
    bookUnread = false
    const main = wallet.info.address
    try {
      const checked = await verifiedEntries({ entries: listed, main, deployment })
      // An entry dated past this machine's clock by more than the skew is never kept: it'd hold over every withdrawal after it.
      await record.keep({ entries: checked.filter(entry => withinClock({ at: entry.content.at, now: now() })) })
    } catch (error) {
      // Kept for this run all the same; the file is written again on the next pass.
      log({ event: LogEvent.FAILED, wallet: wallet.info, fields: { step: FailedStep.RECORD, error: errorText({ error }) } })
    }
    return approvedRecipientsOf({ statements: record.statementsOf({ main }), now: now() }).map(recipient => recipient.address)
  }

  function logReadFailed({ subject, error }: LogReadFailedProps): void {
    noteRateLimit({ error })
    log({ event: LogEvent.READ_FAILED, wallet: wallet.info, fields: { subject, error: errorText({ error }) } })
  }

  /**
   * Declines each waiting request that didn't read, with the fields that didn't, and tells the logs once: never signed,
   * and offered in the browser at once. True when one that may still wait doesn't read enough to be declined (its
   * id): it's then left silent, which makes the pass a blind one.
   */
  async function declineUnreadable({ unreadable }: DeclineUnreadableProps): Promise<boolean> {
    let blind = false
    for (const request of unreadable) {
      const issues = issuesText({ issues: request.issues })
      const id = request.id
      // Put off, settled or expired, so far as those read: nothing waits on this signer.
      if (!stillWaits({ request, now: now() })) {
        continue
      }
      if (id === null) {
        blind = true
        const key = `${ReadSubject.REQUESTS}:${issues}`
        if (!unreadLogged.has(key)) {
          unreadLogged.add(key)
          log({ event: LogEvent.UNREADABLE, wallet: wallet.info, fields: { subject: ReadSubject.REQUESTS, issues } })
        }
        continue
      }
      if (done.has(id)) {
        continue
      }
      const logged = { id, kind: request.kind ?? UNKNOWN_KIND, venue: request.venue }
      if (!unreadLogged.has(id)) {
        unreadLogged.add(id)
        log({ event: LogEvent.UNREADABLE, wallet: wallet.info, request: logged, fields: { subject: ReadSubject.REQUESTS, issues } })
      }
      await decline({ id, reason: unreadableReason({ issues: request.issues }), logged })
    }
    return blind
  }

  /** Tells the logs once of each account that didn't read: it's no destination meanwhile. */
  function logUnreadableAccounts({ unreadable }: LogUnreadableAccountsProps): void {
    for (const account of unreadable) {
      const issues = issuesText({ issues: account.issues })
      const key = `${account.list}:${account.id ?? ""}:${issues}`
      if (unreadLogged.has(key)) {
        continue
      }
      unreadLogged.add(key)
      log({
        event: LogEvent.UNREADABLE,
        wallet: wallet.info,
        fields: { subject: ReadSubject.ACCOUNTS, list: account.list, accountId: account.id, issues },
      })
    }
  }

  /** A pass's outcome: blind when it was, or when a decline wasn't taken. */
  function outcomeOf({ blind }: OutcomeOfProps): PassOutcome {
    return blind || declineFailed ? PassOutcome.BLIND : PassOutcome.READ
  }

  async function passOnce(): Promise<PassOutcome> {
    // Rate limited by lebroker: no call until the wait ends, whatever asks for the pass.
    if (now() < passesNotBefore) {
      return PassOutcome.WAITED
    }
    lastPass = now()
    retryPending = false
    declineFailed = false
    rateLimited = false
    let listed
    try {
      listed = await client.signatureRequests()
    } catch (error) {
      logReadFailed({ subject: ReadSubject.REQUESTS, error })
      return PassOutcome.BLIND
    }
    let blind = await declineUnreadable({ unreadable: listed.unreadable })
    const waiting = listed.requests.filter(
      request => request.state === SignatureRequestState.WAITING && Date.parse(request.expiresAt) > now() && !done.has(request.id),
    )
    // Main's transactions sent before, followed to their receipt: a chain where one isn't mined yet holds the next.
    const chainsHeld = await followSent({ waiting: new Set(waiting.map(request => request.id)) })
    const session = client.session()
    if (waiting.length === 0 || session === null) {
      return outcomeOf({ blind })
    }
    // The user's accounts, and the sub-accounts shared with them, as the service lists them now, as the web reads them
    // before each signature: where funds may go. One that doesn't read is no destination.
    let read
    try {
      read = await client.accounts()
    } catch (error) {
      logReadFailed({ subject: ReadSubject.ACCOUNTS, error })
      return PassOutcome.BLIND
    }
    logUnreadableAccounts({ unreadable: read.unreadable })
    // Every request is Main's: with Main's own account unread, none can be checked, and none is refused for it.
    if (read.unreadable.length > 0 && !read.accounts.some(account => account.kind === AccountKind.MAIN)) {
      logReadFailed({ subject: ReadSubject.ACCOUNTS, error: new Error(ReadFailure.NO_MAIN) })
      return PassOutcome.BLIND
    }
    // This deployment's agents' names, as the web reads them from its deployment.js: the only ones a setup approves.
    let agentNames
    try {
      agentNames = await client.agentNames()
    } catch (error) {
      logReadFailed({ subject: ReadSubject.DEPLOYMENT, error })
      return PassOutcome.BLIND
    }
    const approved = await readApproved()
    for (const request of waiting) {
      if (stopping.signal.aborted) {
        break
      }
      if (heldForStream.has(request.id)) {
        blind = true
        continue
      }
      if (now() < (notBefore.get(request.id) ?? Number.NEGATIVE_INFINITY)) {
        retryPending = true
        continue
      }
      const reason = gaveUp.get(request.id)
      if (reason !== undefined) {
        await decline({ id: request.id, reason, logged: { id: request.id, kind: request.kind, venue: request.venue } })
        continue
      }
      const held = await handle({
        request,
        accounts: read.accounts,
        shared: read.shared,
        approved,
        session,
        agentNames,
        busy: chainsHeld.busy,
        heldBy: chainsHeld.heldBy,
      })
      blind ||= held
    }
    return outcomeOf({ blind })
  }

  /**
   * Counts the passes in a row that couldn't read what deciding needs. At `MAX_BLIND_PASSES`, the stream is let go:
   * lebroker stops counting this signer as connected, and the user's pages offer the requests in the browser (the
   * signer's presence reaches the pages only, not Main's channels). A pass that reads lets the stream open again.
   */
  function afterPass({ outcome }: AfterPassProps): void {
    if (outcome === PassOutcome.WAITED) {
      return
    }
    // A pass lebroker rate limited makes the next ones wait, longer at each such pass in a row.
    rateLimitedPasses = rateLimited ? rateLimitedPasses + 1 : 0
    passesNotBefore = rateLimited
      ? now() + Math.min(RATE_LIMIT_BACKOFF_MS * 2 ** (rateLimitedPasses - 1), RATE_LIMIT_BACKOFF_MAX_MS)
      : Number.NEGATIVE_INFINITY
    if (outcome === PassOutcome.READ) {
      blindPasses = 0
      for (const resolve of readableWaiters.splice(0)) {
        resolve()
      }
      return
    }
    blindPasses += 1
    if (blindPasses >= MAX_BLIND_PASSES && streamUp && streamStop !== null && !streamStop.signal.aborted) {
      log({ event: LogEvent.STREAM, wallet: wallet.info, fields: { stage: StreamStage.RELEASED, passes: blindPasses } })
      streamStop.abort()
      // A session refused time and again may hold once the signer signs in afresh: those signatures are tried again.
      heldForStream.clear()
    }
  }

  /** Resolves at once unless the stream was let go for blind passes: then once a pass reads, or the signer stops. */
  function untilReadable(): Promise<void> {
    if (blindPasses < MAX_BLIND_PASSES || stopping.signal.aborted) {
      return Promise.resolve()
    }
    return new Promise(resolve => {
      readableWaiters.push(resolve)
    })
  }

  /** One pass at a time: a call while one runs asks for one more after it, and waits for that one. */
  function pass(): Promise<void> {
    if (running !== null) {
      again = true
      return running
    }
    running = (async () => {
      let outcome
      do {
        again = false
        outcome = await passOnce()
        afterPass({ outcome })
      } while (again && outcome !== PassOutcome.WAITED && !stopping.signal.aborted)
    })().finally(() => {
      running = null
    })
    return running
  }

  /**
   * The service's event stream, opened again whenever it drops: each `signature-requests` event starts a pass. Let go
   * after blind passes in a row, it's opened again only once a pass reads, its backoff still doubling.
   */
  async function watchStream(): Promise<void> {
    let wait = STREAM_RETRY_FIRST_MS
    let released = false
    while (!stopping.signal.aborted) {
      await untilReadable()
      if (stopping.signal.aborted) {
        return
      }
      const current = new AbortController()
      streamStop = current
      try {
        const response = await client.events({ signal: AbortSignal.any([stopping.signal, current.signal]) })
        if (response.body !== null) {
          streamUp = true
          // After a stream let go, the backoff goes on: reads failing again soon don't open and close it in a loop.
          if (!released) {
            wait = STREAM_RETRY_FIRST_MS
          }
          // A new stream may be a restarted service's, which forgot what this signer refused; a session that lapsed may
          // hold again.
          declined.clear()
          heldForStream.clear()
          log({ event: LogEvent.STREAM, wallet: wallet.info, fields: { stage: StreamStage.CONNECTED } })
          // What was asked while it was down.
          void pass()
          await readEvents({
            body: response.body,
            signal: current.signal,
            onEvent: name => {
              if (name === SIGNATURE_REQUESTS_EVENT) {
                void pass()
              }
            },
          })
        }
      } catch (error) {
        if (!stopping.signal.aborted && !streamUp) {
          logReadFailed({ subject: ReadSubject.EVENTS, error })
        }
      }
      streamStop = null
      released = current.signal.aborted
      if (streamUp) {
        streamUp = false
        if (!stopping.signal.aborted && !released) {
          log({ event: LogEvent.STREAM, wallet: wallet.info, fields: { stage: StreamStage.DROPPED } })
        }
      }
      if (stopping.signal.aborted) {
        return
      }
      await timers.sleep({ ms: wait, signal: stopping.signal })
      wait = Math.min(wait * 2, STREAM_RETRY_MAX_MS)
    }
  }

  function start(): void {
    log({ event: LogEvent.STARTED, wallet: wallet.info })
    // Polling covers the stream's absence, and its silence now and then; every few seconds too while reads or declines
    // fail, so blind passes let the stream go soon, and while a signature waits to be sent again.
    stopPolling = timers.every({
      ms: POLL_MS,
      run: () => {
        if (!streamUp || blindPasses > 0 || retryPending || now() - lastPass >= SAFETY_POLL_MS) {
          void pass()
        }
      },
    })
    watching = (async () => {
      try {
        await client.signIn()
      } catch (error) {
        // The first pass or the stream signs in again; until then, polling tries.
        log({ event: LogEvent.SESSION_FAILED, wallet: wallet.info, fields: { subject: ReadSubject.SIGN_IN, error: errorText({ error }) } })
      }
      await watchStream()
    })()
  }

  async function stop(): Promise<void> {
    stopping.abort()
    stopPolling?.()
    for (const resolve of readableWaiters.splice(0)) {
      resolve()
    }
    await Promise.all([running, watching])
    log({ event: LogEvent.STOPPED, wallet: wallet.info })
  }

  return { start, pass, stop }
}

export { createWalletSigner }
