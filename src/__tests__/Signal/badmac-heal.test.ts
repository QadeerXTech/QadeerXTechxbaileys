import { BadMacHealTracker, isStaleSessionError, type BadMacHealConfig } from '../../Signal/badmac-heal'

const baseConfig: BadMacHealConfig = {
	enabled: true,
	maxFails: 3,
	windowMs: 30 * 60 * 1000,
	cooldownMs: 6 * 60 * 60 * 1000,
	breakerMaxHeals: 2,
	breakerWindowMs: 10 * 60 * 1000,
	breakerPauseMs: 60 * 60 * 1000
}

function makeTracker(config: Partial<BadMacHealConfig> = {}) {
	let now = 1_000_000
	const tracker = new BadMacHealTracker({ ...baseConfig, ...config }, () => now)
	return {
		tracker,
		advance: (ms: number) => {
			now += ms
		}
	}
}

const fail = (tracker: BadMacHealTracker, jid: string, times: number): boolean[] =>
	Array.from({ length: times }, () => tracker.noteFailure(jid))

describe('BadMacHealTracker', () => {
	it('never heals when disabled', () => {
		const { tracker } = makeTracker({ enabled: false })
		expect(fail(tracker, 'a@lid', 10)).toEqual(Array(10).fill(false))
	})

	it('heals only at the threshold, exactly once', () => {
		const { tracker } = makeTracker()
		expect(fail(tracker, 'a@lid', 2)).toEqual([false, false])
		expect(tracker.noteFailure('a@lid')).toBe(true)
		// counter was reset by the heal: two more failures are not enough
		expect(fail(tracker, 'a@lid', 2)).toEqual([false, false])
	})

	it('counts per sender independently', () => {
		const { tracker } = makeTracker()
		expect(fail(tracker, 'a@lid', 2)).toEqual([false, false])
		expect(fail(tracker, 'b@lid', 2)).toEqual([false, false])
		expect(tracker.noteFailure('b@lid')).toBe(true)
		expect(tracker.noteFailure('a@lid')).toBe(true)
	})

	it('resets the count when the window expires', () => {
		const { tracker, advance } = makeTracker()
		expect(fail(tracker, 'a@lid', 2)).toEqual([false, false])
		advance(31 * 60 * 1000)
		// window restarted: this is failure #1 of a new window, not #3
		expect(tracker.noteFailure('a@lid')).toBe(false)
		expect(fail(tracker, 'a@lid', 2)).toEqual([false, true])
	})

	it('blocks a second heal during the per-sender cooldown', () => {
		const { tracker, advance } = makeTracker()
		expect(fail(tracker, 'a@lid', 3)).toEqual([false, false, true])
		advance(60 * 60 * 1000) // 1h later: past window, inside 6h cooldown
		expect(fail(tracker, 'a@lid', 3)).toEqual([false, false, false])
		advance(5 * 60 * 60 * 1000 + 1) // past the cooldown
		expect(fail(tracker, 'a@lid', 3)).toEqual([false, false, true])
	})

	it('trips the circuit breaker when many senders heal at once', () => {
		const { tracker, advance } = makeTracker()
		expect(fail(tracker, 'a@lid', 3)).toEqual([false, false, true])
		expect(fail(tracker, 'b@lid', 3)).toEqual([false, false, true])
		// third distinct sender inside the breaker window: no heal
		expect(fail(tracker, 'c@lid', 3)).toEqual([false, false, false])
		advance(61 * 60 * 1000) // past the 1h breaker pause
		expect(fail(tracker, 'c@lid', 3)).toEqual([false, false, true])
	})
})

describe('isStaleSessionError', () => {
	it('matches libsignal MAC failures', () => {
		expect(isStaleSessionError(new Error('Bad MAC Error: Bad MAC'))).toBe(true)
		expect(isStaleSessionError(new Error('bad mac'))).toBe(true)
		expect(isStaleSessionError('Bad MAC')).toBe(true)
	})

	it('matches the aggregate stale-session error from decryptWithSessions', () => {
		expect(isStaleSessionError(new Error('No matching sessions found for message'))).toBe(true)
	})

	it('matches the live decrypt error seen in production logs', () => {
		expect(isStaleSessionError(new Error('Failed to decrypt message with any known session, message type: msg'))).toBe(
			true
		)
	})

	it('ignores unrelated errors', () => {
		expect(isStaleSessionError(new Error('No session record'))).toBe(false)
		expect(isStaleSessionError(new Error('Connection closed'))).toBe(false)
		expect(isStaleSessionError(undefined)).toBe(false)
		expect(isStaleSessionError(null)).toBe(false)
	})
})
