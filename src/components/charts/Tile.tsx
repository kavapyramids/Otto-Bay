import { ArrowDown, ArrowUp } from 'lucide-react'
import type { Change } from '../../domain/reports.ts'

/** The small trend arrow beside a change in words. Decorative: the words always say which way it moved. */
export function Arrow({ dir, className = '' }: { dir: Change['dir']; className?: string }) {
  if (!dir) return null
  const Icon = dir === 'up' ? ArrowUp : ArrowDown
  return <Icon aria-hidden className={`mt-px size-4 flex-none ${className}`} />
}

/** A small figure tile (Reports and Office): a short label, one big value, and how it moved in words with an arrow. */
export default function Tile({ label, value, change, heading: Heading = 'h2' }: { label: string; value: string; change: Change | null; heading?: 'h2' | 'h3' }) {
  return (
    <section aria-label={label} className="flex min-w-0 flex-col gap-0.5 rounded-[10px] border border-line bg-surface p-2.5 sm:px-3.5 sm:py-3">
      <Heading className="text-xs text-ink-muted sm:text-[13px]">{label}</Heading>
      <p className="font-display text-[22px] leading-[1.15] font-bold sm:text-[28px]">{value}</p>
      {change && (
        <p className="flex gap-1 text-xs leading-[1.35] text-ink-muted sm:text-[12.5px]">
          <Arrow dir={change.dir} />
          {change.words}
        </p>
      )}
    </section>
  )
}
