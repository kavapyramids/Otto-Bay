export type Appearance = 'system' | 'light' | 'dark'

/** Where the choice is kept on this device. public/theme-init.js reads the same key before first paint. */
export const APPEARANCE_KEY = 'gb-appearance'

const DARK_QUERY = '(prefers-color-scheme: dark)'
/** The browser bar colour: the page surface in each mode (public/theme-init.js sets the same two values before first paint). */
const BAR_COLOUR = { light: '#ffffff', dark: '#141413' }

/** The saved choice; anything else (or no storage, as in private mode) means follow the device. */
export function readAppearance(): Appearance {
  try {
    const v = localStorage.getItem(APPEARANCE_KEY)
    return v === 'light' || v === 'dark' ? v : 'system'
  } catch {
    return 'system'
  }
}

/** Sets `data-theme` on <html> to the resolved light or dark (Match my device asks the device), and the browser bar colour. */
export function applyAppearance(a: Appearance): void {
  const theme = a === 'system' ? (window.matchMedia(DARK_QUERY).matches ? 'dark' : 'light') : a
  document.documentElement.dataset.theme = theme
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOUR[theme])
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

/** Call once at startup: while the choice is Match my device, the page follows the device when it switches. */
export function followDevice(): void {
  window.matchMedia(DARK_QUERY).addEventListener('change', () => {
    if (readAppearance() === 'system') applyAppearance('system')
  })
}
