import type { LogEntry } from '../data/store.ts'
import { format } from 'date-fns'
import { TZDate } from '@date-fns/tz'
import { lateMinutes, YARD_TZ, yardMidnight } from '../lib/time.ts'
import { anyWords } from './forList.ts'
import { nameIs, staffName } from './permissions.ts'
import { eitherTeamType } from './jobs.ts'
import type { Staff, Task } from './types.ts'

/**
 * Recent activity for the office page: the log turned into plain lines ("Kiz sent GBA202 Groom car to Charlie").
 * Only job and car actions; staff, PIN, shift and yard-layout changes never show. Names, never his or her.
 */

export interface ActivityLine {
  id: string
  at: string
  /** The line is before + rego + after; the rego is split out so the page can draw it as a plate. */
  before: string
  rego: string | null
  after: string
  /** "6 min late", for a job finished after its Done by time. */
  late: string | null
  /** A finish note. (A note about a car is in its Notes, not the feed.) */
  note: string | null
}

export const lineText = (l: ActivityLine): string => `${l.before}${l.rego ?? ''}${l.after}${l.late ? `, ${l.late}` : ''}`

/** "12:55" for an entry from today at the yard, "Mon 16" for an earlier day, so an old entry never reads as today's. */
export const activityWhen = (at: string, now: Date): string => {
  const when = new TZDate(at, YARD_TZ)
  return format(when, Date.parse(at) >= yardMidnight(now).getTime() ? 'h:mm' : 'EEE d')
}

type Action = LogEntry['action']

/** The verb and tail for each shown action. withType adds the job type after the rego. */
const SHOWN: Partial<Record<Action, { verb: string; tail?: string; withType?: boolean }>> = {
  created: { verb: 'sent', withType: true },
  started: { verb: 'started', withType: true },
  finished: { verb: 'finished', withType: true },
  cancelled: { verb: 'cancelled', withType: true },
  edited: { verb: 'edited', withType: true },
  released: { verb: 'put', tail: ' back in the queue' },
  paused: { verb: 'paused', withType: true },
  resumed: { verb: 'resumed', withType: true },
  handed_over: { verb: 'handed over', withType: true },
  already_groomed: { verb: 'said', tail: ' is already groomed' },
  photo_added: { verb: 'added a photo to' },
  photo_removed: { verb: 'removed a photo from' },
  car_saved: { verb: 'updated' },
  car_moved: { verb: 'moved' },
  car_removed: { verb: 'removed', tail: ' from the yard' },
  car_status: { verb: 'changed the status of' },
  car_flag: { verb: 'marked' },
  car_picked_up: { verb: 'marked', tail: ' as picked up' },
  car_registered: { verb: 'registered' },
  colour_added: { verb: 'added the colour' },
}

/** car_flag's note says what changed; the feed reads "Rosie marked GBA101 as sold". */
const FLAG_TAIL: Record<string, string> = { Sold: ' as sold', 'Not sold': ' as not sold', Unavailable: ' as unavailable', Available: ' as available' }

export function activityLines(log: LogEntry[], tasks: Task[], staff: Staff[], meId: string, limit: number): ActivityLine[] {
  const viewer = staff.find((s) => s.id === meId)
  const nameOf = (id: string | null) => (id === meId ? 'you' : staffName(staff, id, 'Any groomer', viewer))
  const who = (id: string) => (id === meId ? 'You' : staffName(staff, id, 'Someone', viewer))

  return log
    .filter((e) => e.action in SHOWN || e.action === 'sorted_myself' || e.action === 'claimed' || e.action === 'reassigned')
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit)
    .map((e, i): ActivityLine => {
      const task = tasks.find((t) => t.id === e.taskId)
      const rego = e.rego ?? task?.rego ?? null
      const type = task?.type ?? null
      const actor = who(e.staffId)
      const target = task?.assignedTo ? nameOf(task.assignedTo) : 'Any groomer'
      const line = (before: string, after: string, withType = false): Pick<ActivityLine, 'before' | 'rego' | 'after'> =>
        rego
          ? { before, rego, after: (withType && type ? ` ${type}` : '') + after }
          : { before: before + (withType && type ? type : 'a job'), rego: null, after }

      let parts: Pick<ActivityLine, 'before' | 'rego' | 'after'>
      let late: string | null = null
      let note: string | null = null
      if (e.action === 'claimed') parts = line(`${e.staffId === meId ? "You're" : nameIs(actor)} on `, '')
      else if (e.action === 'sorted_myself') parts = line(`${actor} sorted `, e.staffId === meId ? ' out yourself' : ' out themselves')
      else if (e.action === 'reassigned') {
        parts = rego
          ? { before: '', rego, after: `'s job moved to ${target}${e.note ? `: ${e.note}` : ''}` }
          : { before: `A job moved to ${target}${e.note ? `: ${e.note}` : ''}`, rego: null, after: '' }
      } else {
        const shown = SHOWN[e.action]!
        // A move says where the car went (Phase 33): "Tracy moved GBA101 to Moorhouse, row 1, bay 4".
        const where = e.action === 'car_moved' && e.note ? ` to ${e.note}` : ''
        // Registering names the stock number it had (the note); a car_flag note says which flag.
        const registered = e.action === 'car_registered' && e.note ? ` (it was stock ${e.note})` : ''
        const flagged = e.action === 'car_flag' ? (FLAG_TAIL[e.note ?? ''] ?? ' as changed') : ''
        // A colour has no car: "Tracy added the colour Teal".
        if (e.action === 'colour_added') return { id: `${e.at}-${e.staffId}-${e.action}-${i}`, at: e.at, before: `${actor} ${shown.verb} ${e.note ?? ''}`.trimEnd(), rego: null, after: '', late, note }
        parts = line(`${actor} ${shown.verb} `, (e.action === 'created' ? ` to ${target}` : e.action === 'handed_over' ? ` to ${e.targetId ? nameOf(e.targetId) : task ? anyWords({ team: task.team, eitherTeam: eitherTeamType(task.type) }) : 'Any'}` : '') + where + registered + flagged + (shown.tail ?? ''), shown.withType)
        if (e.action === 'finished') {
          note = task?.finishNote ?? null
          const mins = lateMinutes(task?.doneBy ?? null, e.at)
          if (mins) late = `${mins} min late`
        }
      }
      return { id: `${e.at}-${e.staffId}-${e.action}-${e.taskId ?? e.rego ?? ''}-${i}`, at: e.at, ...parts, late, note }
    })
}

/** A groomer's feed: lines about their own jobs (and jobs for Any groomer) first, then the rest, newest first within each. */
export function activityLinesFor(log: LogEntry[], tasks: Task[], staff: Staff[], meId: string, limit: number): ActivityLine[] {
  const mine = (e: LogEntry) => {
    const task = tasks.find((t) => t.id === e.taskId)
    return e.staffId === meId || (!!task && (task.assignedTo === meId || task.assignedTo === null))
  }
  const first = activityLines(log.filter(mine), tasks, staff, meId, limit)
  return [...first, ...activityLines(log.filter((e) => !mine(e)), tasks, staff, meId, limit - first.length)]
}
