import { useId } from 'react'
import { todayRing } from '../domain/reports.ts'
import { dayLine, type DayCounts } from '../lib/dayLine.ts'
import Ring from './charts/Ring.tsx'

/** Your day on My jobs (Phase 32): a ring of jobs done out of the day (the same maths as Office's Today so far) and the rest in words. */
export default function YourDay({ className = '', ...counts }: DayCounts & { className?: string }) {
  const id = useId()
  const ring = todayRing(counts)
  const [open, average] = dayLine(counts)
  return (
    <section aria-labelledby={id} className={`flex items-center gap-4 rounded-lg border border-line bg-surface p-4 ${className}`}>
      <div role="img" aria-label={`${ring.done} of ${ring.total} jobs done today`}>
        <Ring percent={ring.percent} size={76} label={String(ring.done)} sub={`of ${ring.total}`} />
      </div>
      <div className="grid gap-0.5">
        <h2 id={id} className="font-display text-xl font-bold">
          Your day
        </h2>
        <p>{open}</p>
        {average && <p className="text-sm text-ink-muted">{average}</p>}
      </div>
    </section>
  )
}
