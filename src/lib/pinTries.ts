/**
 * Wrong PINs on this device (Phase 7): after 5 wrong tries in a row, sign-in for that person waits a minute.
 * The Supabase sign-in rate limit is the real guard (it can't be got around by clearing the browser);
 * this just says so plainly before the server has to. A right PIN clears the count.
 */

export const MAX_TRIES = 5
export const WAIT_MS = 60_000

/** Times (ms) of the wrong tries in a row, oldest first. */
export type Fails = number[]

/** Milliseconds left to wait, or 0 when another try is allowed. */
export function waitLeft(fails: Fails, now: number): number {
  if (fails.length < MAX_TRIES) return 0
  return Math.max(0, fails[fails.length - 1] + WAIT_MS - now)
}

/** One more wrong try. After a finished wait, the count starts again from this try. */
export function addFail(fails: Fails, now: number): Fails {
  const fresh = fails.length >= MAX_TRIES && waitLeft(fails, now) === 0 ? [] : fails
  return [...fresh, now].slice(-MAX_TRIES)
}

const key = (personId: string) => `groomers-bay-pin-fails-${personId}`

export function readFails(personId: string): Fails {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(key(personId)) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((n): n is number => typeof n === 'number') : []
  } catch {
    return []
  }
}

export function writeFails(personId: string, fails: Fails): void {
  try {
    if (fails.length) localStorage.setItem(key(personId), JSON.stringify(fails))
    else localStorage.removeItem(key(personId))
  } catch {
    // Private mode: the count lasts until the page reloads. The server's rate limit still applies.
  }
}
