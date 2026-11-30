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
    enabled: boolean;
    /** failures from one sender inside the window required before a heal */
    maxFails: number;
    /** counting window per sender */
    windowMs: number;
    /** minimum time between two heals for the same sender */
    cooldownMs: number;
    /** heals inside the breaker window that trip the circuit breaker */
    breakerMaxHeals: number;
    breakerWindowMs: number;
    /** how long healing pauses once the breaker trips */
    breakerPauseMs: number;
}
export declare function badMacHealConfigFromEnv(env?: NodeJS.ProcessEnv): BadMacHealConfig;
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
export declare function isStaleSessionError(err: unknown): boolean;
export declare class BadMacHealTracker {
    private readonly config;
    private readonly now;
    private readonly entries;
    private healEvents;
    private breakerUntil;
    constructor(config: BadMacHealConfig, now?: () => number);
    /**
     * Record one Bad MAC failure for a sender.
     * Returns true exactly once per heal decision — when the caller should
     * drop that sender's session record now.
     */
    noteFailure(jid: string): boolean;
    private prune;
}
//# sourceMappingURL=badmac-heal.d.ts.map