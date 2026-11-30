/**
 * Bad MAC self-heal tracker.
 *
 * When a contact's Signal session state changes on their side (new device,
 * reinstall, key rotation, a restore on our side), the session record we hold
 * no longer matches theirs and every incoming message from that sender fails
 * MAC verification forever — the decrypt path has no memory of past failures,
 * so the same stale record is retried on every message.
 *
 * This tracker counts those failures per sender, in memory only. When one
 * sender crosses a high threshold inside a window, the caller drops ONLY that
 * sender's session record (via the repository's deleteSession, which touches
 * the `session` key category and nothing else — credentials live elsewhere
 * and are unreachable from here). The next message from that sender then
 * establishes a fresh session, exactly like a first message from a new
 * contact.
 *
 * Safety rails:
 * - high threshold (default 10 failures / 30 min for the SAME sender)
 * - per-sender cooldown (default 6h) so a heal can never loop
 * - circuit breaker: if many distinct senders need healing at once, the
 *   problem is on our side, so healing pauses (default: 5 heals / 10 min
 *   trips a 1h pause)
 * - kill switch: BADMAC_HEAL=false disables tracking entirely
 */
export interface BadMacHealConfig {
	enabled: boolean
	/** failures from one sender inside the window required before a heal */
	maxFails: number
	/** counting window per sender */
	windowMs: number
	/** minimum time between two heals for the same sender */
	cooldownMs: number
	/** heals inside the breaker window that trip the circuit breaker */
	breakerMaxHeals: number
	breakerWindowMs: number
	/** how long healing pauses once the breaker trips */
	breakerPauseMs: number
}

const intFromEnv = (value: string | undefined, fallback: number): number => {
	const parsed = Number.parseInt(value ?? '', 10)
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function badMacHealConfigFromEnv(env: NodeJS.ProcessEnv = process.env): BadMacHealConfig {
	return {
		enabled: env.BADMAC_HEAL !== 'false',
		maxFails: intFromEnv(env.BADMAC_HEAL_MAX_FAILS, 10),
		windowMs: intFromEnv(env.BADMAC_HEAL_WINDOW_MIN, 30) * 60 * 1000,
		cooldownMs: intFromEnv(env.BADMAC_HEAL_COOLDOWN_H, 6) * 60 * 60 * 1000,
		breakerMaxHeals: intFromEnv(env.BADMAC_HEAL_BREAKER_MAX, 5),
		breakerWindowMs: 10 * 60 * 1000,
		breakerPauseMs: 60 * 60 * 1000
	}
}

/** True when an error is a Signal MAC verification failure (stale session). */
/**
 * True when a decrypt error means the stored session record for this sender
 * can no longer decrypt their messages. libsignal surfaces this three ways:
 * the raw MAC failure ('Bad MAC', thrown by its crypto layer), the aggregate
 * SessionError 'No matching sessions found for message' — thrown by
 * decryptWithSessions after every session in the record failed — and the
 * live decrypt error 'Failed to decrypt message with any known session...'
 * seen in production logs (SessionCipher.decryptWithSessions stack), which
 * matches neither of the first two. A missing record ('No session record')
 * is NOT matched: that state already heals itself on the next pre-key
 * message.
 */
export function isStaleSessionError(err: unknown): boolean {
	const message = err instanceof Error ? err.message : String(err ?? '')
	return (
		/bad mac/i.test(message) ||
		/no matching sessions found/i.test(message) ||
		/failed to decrypt message with any known session/i.test(message)
	)
}

interface SenderEntry {
	count: number
	windowStart: number
	lastHealAt: number
}

const MAX_ENTRIES = 5000

export class BadMacHealTracker {
	private readonly entries = new Map<string, SenderEntry>()
	private healEvents: number[] = []
	private breakerUntil = 0

	constructor(
		private readonly config: BadMacHealConfig,
		private readonly now: () => number = () => Date.now()
	) {}

	/**
	 * Record one Bad MAC failure for a sender.
	 * Returns true exactly once per heal decision — when the caller should
	 * drop that sender's session record now.
	 */
	noteFailure(jid: string): boolean {
		if (!this.config.enabled) {
			return false
		}

		const t = this.now()
		if (t < this.breakerUntil) {
			return false
		}

		let entry = this.entries.get(jid)
		if (!entry || t - entry.windowStart > this.config.windowMs) {
			entry = { count: 0, windowStart: t, lastHealAt: entry?.lastHealAt ?? Number.NEGATIVE_INFINITY }
			this.entries.set(jid, entry)
		}

		entry.count += 1
		if (entry.count < this.config.maxFails) {
			this.prune(t)
			return false
		}

		if (t - entry.lastHealAt < this.config.cooldownMs) {
			return false
		}

		this.healEvents = this.healEvents.filter(x => t - x < this.config.breakerWindowMs)
		if (this.healEvents.length >= this.config.breakerMaxHeals) {
			this.breakerUntil = t + this.config.breakerPauseMs
			return false
		}

		this.healEvents.push(t)
		entry.lastHealAt = t
		entry.count = 0
		entry.windowStart = t
		return true
	}

	private prune(t: number) {
		if (this.entries.size <= MAX_ENTRIES) {
			return
		}

		for (const [jid, entry] of this.entries) {
			if (t - entry.windowStart > this.config.windowMs && t - entry.lastHealAt > this.config.cooldownMs) {
				this.entries.delete(jid)
			}
		}
	}
}
