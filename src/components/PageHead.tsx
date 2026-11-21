import type { ReactNode } from 'react'

/** The head of every page: the h1, an optional line under it, and the page's actions on the right. */
export default function PageHead({ title, note, children }: { title: string; note?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 tabIndex={-1} className="font-display text-[28px] leading-8 font-bold">{title}</h1>
        {note && <p className="text-sm text-ink-muted">{note}</p>}
      </div>
      {children}
    </div>
  )
}
