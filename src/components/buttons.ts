/**
 * The seven button kinds (docs/handoffs/phase-30.md, "The seven button kinds"). Every kind is at least 44px tall,
 * dims to 45% and shows a not-allowed cursor when turned off; the focus ring is the global :focus-visible one in index.css.
 * Callers add layout only (flex, gap, width), never a new look.
 */
const OFF = 'disabled:cursor-not-allowed disabled:opacity-45'
const BOX = `min-h-11 rounded-sm border px-4 py-2 font-semibold ${OFF}`

/** Main: the one step that finishes the job on a screen (Save, Add a person). */
export const BTN_MAIN = `${BOX} border-transparent bg-brand text-on-brand hover:bg-brand-deep`
/** Secondary: most other actions. */
export const BTN = `${BOX} border-line bg-surface text-ink hover:border-ink`
/** Quiet: links and small extras, underlined teal text. */
export const BTN_QUIET = `min-h-11 px-1 font-semibold text-brand-text underline underline-offset-3 hover:text-ink hover:decoration-2 ${OFF}`
/** Quiet in red: only Remove car on the car pop-up. */
export const BTN_QUIET_DANGER = `min-h-11 px-1 font-semibold text-alert underline underline-offset-3 hover:decoration-2 ${OFF}`
/** Danger: a red outline for Turn off, Hide, Remove section, Remove bay. */
export const BTN_DANGER = `${BOX} border-alert bg-surface text-alert hover:bg-overdue-tint`
/** Danger, final: the red fill on the last "are you sure" button only. */
export const BTN_DANGER_FINAL = `${BOX} border-transparent bg-alert text-on-alert hover:brightness-88`
const SQUARE = `grid size-11 shrink-0 place-items-center rounded-sm border ${OFF}`
/** Icon: a 44px square; always give it an accessible name. */
export const BTN_ICON = `${SQUARE} border-line bg-surface text-ink hover:border-ink`
/** Icon in red: a danger action shown as an icon only (Remove section in the editor). */
export const BTN_ICON_DANGER = `${SQUARE} border-alert bg-surface text-alert hover:bg-overdue-tint`

/**
 * Segmented: one part of a toggle group; the caller sets the side padding. Use aria-pressed. The picked part is a 2px teal
 * line on the teal tint. Joined groups (the default) have a wrapper that draws the outer border; boxed parts (a grid of
 * options with a gap) each draw their own 4px-cornered border, which is half of the picked part's 2px line.
 */
export const SEGMENT = `min-h-11 py-2 font-semibold focus-visible:-outline-offset-2 ${OFF}`
export const segment = (picked: boolean, boxed = false) => {
  const look = picked ? `bg-brand-tint text-brand-text ring-inset ring-brand ${boxed ? 'border-brand ring-1' : 'ring-2'}` : `bg-surface text-ink hover:bg-surface-alt ${boxed ? 'border-line hover:border-ink' : ''}`
  return `${SEGMENT} ${boxed ? 'rounded-sm border' : ''} ${look}`
}

/** Tab: no box, a 2px line under the current one. */
export const TAB = `min-h-11 border-b-2 px-3 font-semibold ${OFF}`
export const tab = (current: boolean) => `${TAB} ${current ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`
