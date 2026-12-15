import { ArrowRightLeft, CircleCheck, CirclePause, Droplets, Fuel, Hammer, Sparkles, Tag, Wrench, type LucideIcon } from 'lucide-react'
import { STATUS_LABEL, type ShownStatus } from '../domain/cars.ts'

/**
 * How each car status looks. Always an icon and a word together, never colour alone (brand guide).
 * Colours are brand tokens: red for work to do, the amber "soon" while it's being done, green for ready.
 */
const STATUS_LOOK: Record<ShownStatus, { Icon: LucideIcon; text: string; stroke: string; fill: string }> = {
  needs_groom: { Icon: Droplets, text: 'text-alert', stroke: 'var(--color-alert)', fill: 'bg-alert' },
  being_groomed: { Icon: Sparkles, text: 'text-soon', stroke: 'var(--color-soon)', fill: 'bg-soon' },
  ready: { Icon: CircleCheck, text: 'text-free', stroke: 'var(--color-free)', fill: 'bg-free' },
  // Phase 36: Needs service is the latte brown (its own chip tint, below); the jobs under way are amber, each with its own icon.
  needs_service: { Icon: Wrench, text: 'text-service', stroke: 'var(--color-service)', fill: 'bg-service' },
  being_serviced: { Icon: Hammer, text: 'text-soon', stroke: 'var(--color-soon)', fill: 'bg-soon' },
  being_filled: { Icon: Fuel, text: 'text-soon', stroke: 'var(--color-soon)', fill: 'bg-soon' },
  on_the_move: { Icon: ArrowRightLeft, text: 'text-soon', stroke: 'var(--color-soon)', fill: 'bg-soon' },
  sold: { Icon: Tag, text: 'text-ink', stroke: 'var(--color-ink)', fill: 'bg-ink' },
  on_hold: { Icon: CirclePause, text: 'text-ink-muted', stroke: 'var(--color-ink-muted)', fill: 'bg-ink-muted' },
}

const STATUS_FALLBACK = STATUS_LOOK.on_hold

/** Just the icon, in the surrounding text colour (e.g. on a pressed button). */
export function StatusIcon({ status }: { status: ShownStatus }) {
  const { Icon } = STATUS_LOOK[status] ?? STATUS_FALLBACK
  return <Icon className="size-4 shrink-0" aria-hidden />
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

/**
 * One thin bar of cars split by status (the Map panel's "Yard at a glance"), each part as wide as its count, in the
 * status colours. Hidden from screen readers: the legend beside it says every status and count in words.
 */
export function StatusBar({ parts, onPick }: { parts: { status: ShownStatus; count: number }[]; onPick?: (status: ShownStatus) => void }) {
  return (
    <span aria-hidden className="flex h-2.5 gap-[3px] overflow-hidden rounded-[2px]">
      {/* A click on a part does what its legend entry does (mouse only: the legend entries are the real buttons). */}
      {parts.map((p) => (
        <span
          key={p.status}
          data-status={p.status}
          title={onPick ? `${STATUS_LABEL[p.status]}, ${p.count}` : undefined}
          onClick={onPick && (() => onPick(p.status))}
          style={{ flexGrow: p.count }}
          className={`min-w-[3px] basis-0 rounded-[2px] ${STATUS_LOOK[p.status].fill} ${onPick ? 'cursor-pointer hover:opacity-80' : ''}`}
        />
      ))}
    </span>
  )
}
