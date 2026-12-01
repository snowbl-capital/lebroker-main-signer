type ReadEventsProps = {
  body: ReadableStream<Uint8Array>
  /** Each event's name, as the service names it: `signature-requests`, `message` when it names none. */
  onEvent: (name: string) => void
  /** Ends the read when it aborts, the stream let go: its body is cancelled, which closes the connection. */
  signal?: AbortSignal
}

type EventNameProps = { block: string }

export type { EventNameProps, ReadEventsProps }
