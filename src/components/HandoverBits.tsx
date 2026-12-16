import { ArrowRightLeft, Pause } from 'lucide-react'
import { partDone } from '../domain/queue.ts'
import { isWorker, staffName } from '../domain/permissions.ts'
import type { Task } from '../domain/types.ts'
import { useApp, useMe } from '../state.tsx'

const CHIP = 'inline-flex items-center gap-1 rounded-full border px-2 text-xs font-semibold'

/** A job under way that nobody is working on right now (Phase 38). A word and an icon, never colour alone. `tone` is the border and text colour. */
export function PausedChip({ tone = 'border-soon text-soon' }: { tone?: string }) {
  return (
    <span className={`${CHIP} ${tone}`}>
      <Pause className="size-3" aria-hidden />
      Paused
    </span>
  )
}

/** A job someone began and handed over (Phase 38). */
export function PartDoneChip({ tone = 'border-brand text-brand-text' }: { tone?: string }) {
  return (
    <span className={`${CHIP} ${tone}`}>
      <ArrowRightLeft className="size-3" aria-hidden />
      Part done
    </span>
  )
}

/** The Paused and Part done chips a job earns, for a card's chip row. */
export function JobMarks({ task, tone }: { task: Task; tone?: { paused?: string; partDone?: string } }) {
  const { state } = useApp()
  const open = task.status === 'queued' || task.status === 'in_progress'
  return (
    <>
      {task.status === 'queued' && task.pausedAt && <PausedChip tone={tone?.paused} />}
      {open && partDone(state.handovers, task) && <PartDoneChip tone={tone?.partDone} />}
    </>
  )
}

/** "From Eyad", their note, and (for a worker whose turn it is) when their own time starts. Nothing for a job never handed over. */
export function HandoverNote({ task, className = 'text-sm' }: { task: Task; className?: string }) {
  const { state } = useApp()
  const me = useMe()
  const h = task.status === 'queued' || task.status === 'in_progress' ? partDone(state.handovers, task) : undefined
  if (!h) return null
  const from = staffName(state.staff, h.fromId, 'Someone', me)
  const waiting = task.status === 'queued' && !task.pausedAt
  return (
    <div className={`grid gap-0.5 ${className}`}>
      <p className="font-semibold">From {from}</p>
      {/* A manager may hand over someone else's job: the note is then the manager's, so it says so. */}
      {h.note && <p>{h.byId === h.fromId ? h.note : `${staffName(state.staff, h.byId, 'Someone', me)}: ${h.note}`}</p>}
      {waiting && isWorker(me) && <p className="opacity-80">Your time starts when you tap Start.</p>}
    </div>
  )
}
