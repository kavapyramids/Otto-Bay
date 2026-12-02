import type { ReactNode } from 'react'

/** One card on a Profile page: a titled box. The id is the address of its `#section` link. */
export default function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-4 space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 id={`${id}-title`} className="font-display text-xl leading-6 font-bold">
        {title}
      </h2>
      {children}
    </section>
  )
}
