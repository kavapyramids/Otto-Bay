import type { AppState, LogEntry } from '../data/store.ts'
import { timedLabel } from '../lib/time.ts'
import { queueOrder } from './queue.ts'
import type { Staff, Task } from './types.ts'

/**
 * Who hears about what (Phase 5 handoff, task 1). Realtime only says "something changed" and the app reloads,
 * so alerts come from comparing the state before and after: every log entry that's new is one event.
 * - Eyad: a new job, or a queued job bumped to High that goes to the top of his queue. With a sound.
 * - The person who asked: their job started, finished or flagged.
 * - Tracy and RJ: any job flagged.
 * Nobody hears about their own actions.
 */

export interface Alert {
  /** Stable for the same change, so a banner is never shown twice. */
  id: string
  text: string
  /** Only Eyad's alerts make a sound. */
  sound: boolean
}

/** More than this at once (a phone waking up after a while) becomes one summary instead of a pile of banners. */
export const MAX_ALERTS = 3

const entryId = (e: LogEntry) => `${e.at}|${e.staffId}|${e.action}|${e.taskId ?? ''}`
const title = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`
const isBoss = (s: Staff) => s.role === 'manager' || s.role === 'gm'

function textFor(me: Staff, e: LogEntry, actor: string, before: AppState, after: AppState, now: Date): string | null {
  const task = after.tasks.find((t) => t.id === e.taskId)
  if (!task) return null
  const groomer = me.role === 'groomer'
  const mine = task.createdBy === me.id

  if (e.action === 'created' && groomer) {
    const timed = timedLabel(task, now)
    const when = timed ? `, ${timed.charAt(0).toLowerCase()}${timed.slice(1)}` : ''
    return `${task.priority === 'high' ? 'Urgent job' : 'New job'} from ${actor}: ${title(task)}${when}`
  }
  if (e.action === 'edited' && groomer && task.priority === 'high') {
    const topNow = queueOrder(after.tasks, after.staff)[0]?.id === task.id
    const topBefore = queueOrder(before.tasks, before.staff)[0]?.id === task.id
    return topNow && !topBefore ? `${actor} moved ${title(task)} to the top of your queue` : null
  }
  if (e.action === 'started' && mine) return `${actor} started ${title(task)}`
  if (e.action === 'finished' && task.flagged && (mine || isBoss(me))) {
    return `${actor} flagged ${task.rego ?? task.type}${task.finishNote ? `: ${task.finishNote}` : ''}`
  }
  if (e.action === 'finished' && mine) return `${actor} finished ${title(task)}`
  return null
}

/** The alerts for `me` from one reload. `before` is null on the first load, which never alerts. */
export function alertsFor(me: Staff, before: AppState | null, after: AppState, now: Date): Alert[] {
  if (!before) return []
  const seen = new Set(before.log.map(entryId))
  const sound = me.role === 'groomer'
  const alerts: Alert[] = []
  for (const e of after.log) {
    if (seen.has(entryId(e)) || e.staffId === me.id) continue
    const actor = after.staff.find((s) => s.id === e.staffId)?.name ?? 'Someone'
    const text = textFor(me, e, actor, before, after, now)
    if (text) alerts.push({ id: entryId(e), text, sound })
  }
  if (alerts.length <= MAX_ALERTS) return alerts
  return [{ id: alerts.map((a) => a.id).join(','), text: `${alerts.length} new updates. Check the board.`, sound }]
}
