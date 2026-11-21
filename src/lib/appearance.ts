export type Appearance = 'system' | 'light' | 'dark'

/** Where the choice is kept on this device. index.html reads the same key before first paint. */
export const APPEARANCE_KEY = 'gb-appearance'

/** The saved choice; anything else (or no storage, as in private mode) means follow the device. */
export function readAppearance(): Appearance {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Sets `data-theme` on <html> for Light or Dark; Match my device leaves it off so the CSS follows the device. */
export function applyAppearance(a: Appearance): void {
  if (a === 'system') delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = a
}

/** Applies the choice now and remembers it on this device. */
export function saveAppearance(a: Appearance): void {
  applyAppearance(a)
  try {
    if (a === 'system') localStorage.removeItem(APPEARANCE_KEY)
    else localStorage.setItem(APPEARANCE_KEY, a)
  } catch {
    // Private mode: it applies for this visit only.
  }
}
