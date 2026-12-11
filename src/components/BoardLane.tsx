import type { ReactNode } from 'react'
import type { Task } from '../domain/types.ts'
import { MARKER, daySegments, laneLine, markerWord, type Lane, type LaneDay } from '../lib/lanes.ts'
import { SQUARE } from '../lib/status.ts'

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

/** A thin bar for the column's day, one segment per job: solid done, hatched on the go, outlined waiting (the Today strip's fills). */
function DayBar({ name, day, words }: { name: string; day: LaneDay; words: string }) {
  const segments = daySegments(day)
  if (!segments.length) return null
  return (
    <span role="img" aria-label={`${name}'s day: ${words}`} className="flex gap-[3px] overflow-hidden">
      {segments.map((s, i) => (
        <span key={i} className={`h-[9px] max-w-[46px] min-w-[3px] flex-1 rounded-[2px] ${SQUARE[s]}`} />
      ))}
    </span>
  )
}

const SUBHEAD = 'font-display text-sm font-semibold text-ink-muted'

interface BoardLaneProps {
  lane: Lane
  /** The column's day so far (laneDay): the bar and the line under the name. */
  day: LaneDay
  /** A column on a laptop, with its own head; on a phone the Fold around it already shows the name. */
  column: boolean
  renderCurrent: (task: Task) => ReactNode
  renderQueued: (task: Task) => ReactNode
}

/** One column of the office board: the day bar, the job in progress under Now, then Up next in queue order. */
export default function BoardLane({ lane, day, column, renderCurrent, renderQueued }: BoardLaneProps) {
  const line = laneLine(lane, day)
  const head = (
    <div className={column ? 'grid gap-2 rounded-lg border border-line bg-surface px-4 py-3.5' : 'grid gap-2'}>
      <div className="flex items-center gap-2">
        {column && <h3 className="min-w-0 truncate font-display text-[21px] leading-7 font-bold">{lane.name}</h3>}
        <span className={column ? 'ml-auto' : ''}>
          <LaneMarker kind={lane.kind} />
        </span>
      </div>
      <DayBar name={lane.name} day={day} words={line} />
      <p className="text-sm text-ink-muted">{line}</p>
    </div>
  )
  return (
    <section aria-label={lane.name} className="grid min-w-0 content-start gap-3">
      {head}
      {lane.current.length > 0 && (
        <>
          <h4 className={SUBHEAD}>
            Now<span className="sr-only"> for {lane.name}</span>
          </h4>
          <ul className="grid gap-3">
            {lane.current.map((t) => (
              <li key={t.id}>{renderCurrent(t)}</li>
            ))}
          </ul>
        </>
      )}
      <h4 className={SUBHEAD}>
        Up next<span className="sr-only"> for {lane.name} ({lane.queued.length})</span>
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
