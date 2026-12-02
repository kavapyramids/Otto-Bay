/**
 * "Someone's session ended on this screen" (a sign-out or an expiry), kept in sessionStorage so it survives a reload of a
 * shared tablet. While it is set, no address is remembered for after sign-in: the next person never lands on the last one's page.
 * It is cleared by the next successful sign-in. Storage can be blocked, so every call is guarded (blocked means not set).
 */
const KEY = 'gb-session-ended'

export function sessionEnded(): boolean {
  try {
    return sessionStorage.getItem(KEY) !== null
  } catch {
    return false
  }
}

export function markSessionEnded(): void {
  try {
    sessionStorage.setItem(KEY, '1')
  } catch {
    // Storage blocked: App still keeps its own in-memory record for this page load.
  }
}

export function clearSessionEnded(): void {
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
