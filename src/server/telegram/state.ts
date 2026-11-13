/**
 * In-memory conversation state of the bot worker, keyed by chat id with a
 * TTL. Lost on restart on purpose: users just start the step again.
 */
const TTL_MS = 15 * 60_000

export class ExpiringMap<TValue> {
  private readonly items = new Map<string, { value: TValue; expires: number }>()

  constructor(private readonly ttl = TTL_MS) {}

  set(key: string, value: TValue): void {
    this.sweep()
    this.items.set(key, { value, expires: Date.now() + this.ttl })
  }

  get(key: string): TValue | undefined {
    const item = this.items.get(key)
    if (!item) return undefined
    if (item.expires < Date.now()) {
      this.items.delete(key)
      return undefined
    }
    return item.value
  }

  delete(key: string): void {
    this.items.delete(key)
  }

  private sweep(): void {
    const now = Date.now()
    for (const [key, item] of this.items) {
      if (item.expires < now) this.items.delete(key)
    }
  }
}

/** A receipt the member sent, waiting for circle and month choices. */
export interface PendingReceipt {
  fileId: string
  name: string
  type: string
  membershipId?: string
}

/** A rejection waiting for the manager's written reason. */
export interface PendingReason {
  kind: "payment" | "registration"
  id: string
  /** The card the buttons were on, to update after the reason arrives. */
  messageId: number
  hasMedia: boolean
  originalText: string
}

export const pendingReceipts = new ExpiringMap<PendingReceipt>()
export const pendingReasons = new ExpiringMap<PendingReason>()
