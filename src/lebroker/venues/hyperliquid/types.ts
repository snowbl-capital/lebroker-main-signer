/** An action as /exchange takes it; key order matters, msgpack hashes it as written. */
type HyperliquidActionBody = Record<string, unknown>

/** An L1 action and its nonce; `expiresAfter`, in ms, when Hyperliquid rejects it from then on. */
type ActionHashProps = { action: HyperliquidActionBody; nonce: number; expiresAfter?: number }

export type { ActionHashProps, HyperliquidActionBody }
