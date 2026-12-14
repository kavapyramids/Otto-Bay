import type { ReactNode } from 'react'

/**
 * The head of every page: the h1, an optional line under it, and the page's actions on the right.
 * `quiet` (the tab pages): the tab row already says where you are, so the h1 is for screen readers only
 * and only the note and actions show.
 */
export default function PageHead({ title, note, quiet, children }: { title: string; note?: ReactNode; quiet?: boolean; children?: ReactNode }) {
  const h1 = (
    <h1 tabIndex={-1} className={quiet ? 'sr-only' : 'font-display text-[28px] leading-8 font-bold'}>
      {title}
    </h1>
  )
  if (quiet && !note && !children) return h1
  return (
    <div className={`flex flex-wrap justify-between gap-3 ${quiet ? 'items-center' : 'items-end'}`}>
      <div>
        {h1}
        {note && <p className="text-sm text-ink-muted">{note}</p>}
      </div>
      {children}
    </div>
  )
}
