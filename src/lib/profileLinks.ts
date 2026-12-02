/** Old `/profile#section` links (Phase 10 to 20) and the page each section lives on now. */
const MOVED = new Map<string, string>(Object.entries({
  'my-feedback': '/profile/feedback',
  alerts: '/profile/settings',
  appearance: '/profile/settings',
  tour: '/profile/settings',
}))

/** Where an old `/profile#...` link should go, or null when it already belongs on Profile (Change PIN, no hash). */
export function legacyProfilePath(hash: string): string | null {
  const page = MOVED.get(hash.slice(1))
  return page ? `${page}${hash}` : null
}
