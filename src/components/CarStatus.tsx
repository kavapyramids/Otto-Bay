import { ArrowRightLeft, CircleCheck, CirclePause, Droplets, Fuel, Hammer, Sparkles, Tag, Wrench, type LucideIcon } from 'lucide-react'
import { STATUS_LABEL, type ShownStatus } from '../domain/cars.ts'

/**
 * How each car status looks. Always an icon and a word together, never colour alone (brand guide).
 * Colours are brand tokens: red for work to do, the amber "soon" while it's being done, green for ready.
 */
const STATUS_LOOK: Record<ShownStatus, { Icon: LucideIcon; text: string; stroke: string }> = {
  needs_groom: { Icon: Droplets, text: 'text-alert', stroke: 'var(--color-alert)' },
  being_groomed: { Icon: Sparkles, text: 'text-soon', stroke: 'var(--color-soon)' },
  ready: { Icon: CircleCheck, text: 'text-free', stroke: 'var(--color-free)' },
  // Phase 36: Needs service is the latte brown (its own chip tint, below); the jobs under way are amber, each with its own icon.
  needs_service: { Icon: Wrench, text: 'text-service', stroke: 'var(--color-service)' },
  being_serviced: { Icon: Hammer, text: 'text-soon', stroke: 'var(--color-soon)' },
  being_filled: { Icon: Fuel, text: 'text-soon', stroke: 'var(--color-soon)' },
  on_the_move: { Icon: ArrowRightLeft, text: 'text-soon', stroke: 'var(--color-soon)' },
  // Phase 38: still work to do on a sold car, so the red of Needs groom on the Sold tag.
  sold_needs_groom: { Icon: Tag, text: 'text-alert', stroke: 'var(--color-alert)' },
  sold: { Icon: Tag, text: 'text-ink', stroke: 'var(--color-ink)' },
  on_hold: { Icon: CirclePause, text: 'text-ink-muted', stroke: 'var(--color-ink-muted)' },
}

const STATUS_FALLBACK = STATUS_LOOK.on_hold

/** Just the icon, in its status colour, named by the status word (the accessible name and the tooltip): for a line that has no room for the word. */
export function StatusMark({ status }: { status: ShownStatus }) {
  const { Icon, text } = STATUS_LOOK[status] ?? STATUS_FALLBACK
  const word = STATUS_LABEL[status] ?? status
  return (
    <span role="img" aria-label={word} title={word} className={`inline-flex ${text}`}>
      <Icon className="size-5 shrink-0" aria-hidden />
    </span>
  )
}

/** "✓ Ready" as a small chip: the status icon in its colour, then the word. */
export function StatusTag({ status, label }: { status: ShownStatus; label?: string }) {
  // A status this build does not know (a newer one from the database) reads as its words, never a crash.
  const { Icon, text } = STATUS_LOOK[status] ?? STATUS_FALLBACK
  return (
    <span className={`inline-flex items-center gap-1 text-sm font-semibold ${text} ${status === 'needs_service' ? 'rounded-full bg-service-tint px-2 py-0.5' : ''}`}>
      <Icon className="size-4 shrink-0" aria-hidden />
      {label ?? STATUS_LABEL[status]}
    </span>
  )
}

/** The status badge on a bay: a small disc on the bay's corner, so it never hides the rego or the paint colour. */
export function StatusBadge({ status, cx, cy }: { status: ShownStatus; cx: number; cy: number }) {
  const { Icon, stroke } = STATUS_LOOK[status] ?? STATUS_FALLBACK
  const r = 7
  return (
    <g className="pointer-events-none" aria-hidden>
      <circle cx={cx} cy={cy} r={r} fill="var(--color-surface)" stroke={stroke} strokeWidth={1.5} />
      <Icon x={cx - 5} y={cy - 5} width={10} height={10} color={stroke} strokeWidth={2.5} />
    </g>
  )
}
