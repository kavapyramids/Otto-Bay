import { useCallback, useSyncExternalStore } from 'react'

/** True while the screen matches a CSS media query, e.g. useMedia('(min-width: 1024px)'). */
export function useMedia(query: string): boolean {
  // Stable per query, so React doesn't re-subscribe on every render.
  const subscribe = useCallback(
    (onChange: () => void) => {
      const m = window.matchMedia(query)
      m.addEventListener('change', onChange)
      return () => m.removeEventListener('change', onChange)
    },
    [query],
  )
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  )
}
