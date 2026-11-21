import type { ReactNode } from 'react'
import type { Task } from '../domain/types.ts'
import { markerWord, type Lane } from '../lib/lanes.ts'

/** The marker beside a groomer's name: a colour, and always the word too (markerWord). */
export const MARKER: Record<Exclude<Lane['kind'], 'any'>, { dot: string; text: string }> = {
  busy: { dot: 'bg-red', text: 'text-red-text' },
  free: { dot: 'bg-free', text: 'text-free' },
  break: { dot: 'bg-soon', text: 'text-soon' },
  off: { dot: 'bg-ink-muted', text: 'text-ink-muted' },
}

function LaneMarker({ kind }: { kind: Lane['kind'] }) {
  if (kind === 'any') return null
  const m = MARKER[kind]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border border-current px-2.5 py-0.5 text-sm font-semibold ${m.text}`}>
      <span aria-hidden className={`size-2 rounded-full ${m.dot}`} />
      {markerWord(kind)}
    </span>
  )
}

interface BoardLaneProps {
  lane: Lane
  line: string
  /** A column on a laptop, with its own head; on a phone the Fold around it already shows the name. */
  column: boolean
  renderCurrent: (task: Task) => ReactNode
  renderQueued: (task: Task) => ReactNode
}

/** One column of the office board: their job in progress, then Up next in queue order. */
export default function BoardLane({ lane, line, column, renderCurrent, renderQueued }: BoardLaneProps) {
  const head = (
    <div className={column ? 'grid gap-1 rounded-md border border-line bg-surface p-3.5' : 'grid gap-1'}>
      <div className="flex items-center gap-2">
        {column && <h3 className="min-w-0 truncate font-display text-[22px] leading-7 font-semibold">{lane.name}</h3>}
        <span className={column ? 'ml-auto' : ''}>
          <LaneMarker kind={lane.kind} />
        </span>
      </div>
      <p className="text-sm text-ink-muted">{line}</p>
    </div>
  )
  return (
    <section aria-label={lane.name} className="grid min-w-0 content-start gap-3">
      {head}
      {lane.current.length > 0 && (
        <ul className="grid gap-3">
          {lane.current.map((t) => (
            <li key={t.id}>{renderCurrent(t)}</li>
          ))}
        </ul>
      )}
      <h4 className="label">
        Up next for {lane.name} ({lane.queued.length})
      </h4>
      {lane.queued.length ? (
        <ol className="grid gap-3">
          {lane.queued.map((t) => (
            <li key={t.id}>{renderQueued(t)}</li>
          ))}
        </ol>
      ) : (
        <p className="text-sm text-ink-muted">{lane.kind === 'any' ? 'Nothing waiting. Jobs for any groomer land here.' : `Nothing waiting. Jobs sent to ${lane.name} land here.`}</p>
      )}
    </section>
  )
}
