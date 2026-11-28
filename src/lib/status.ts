import { dayLabel } from '../domain/calendar.ts'
import type { JobRow } from '../domain/reports.ts'
import { isBooked, isBusy, isLive, upNext } from '../domain/queue.ts'
import type { Role, Staff, Task } from '../domain/types.ts'

/** What each role is called on screen (sign-in picker, Staff page). */
export const ROLE_NAME: Record<Role, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Branch manager', gm: 'General manager', admin: 'Admin (KP)' }

/**
 * The question asked before a task is sent to the groomer picked in "For", or null to send straight away. Their job
 * in progress is the one-job lock (the database insists on the answer); a break or being off is information only,
 * asked the same way. Any groomer (null) never asks: the job waits on the shared list. A job booked for a later day
 * (`scheduledFor`) never asks either: it is not live, so there is nothing to choose (placeRequest agrees).
 */
export function lockQuestion(staff: Staff[], tasks: Task[], assignedTo: string | null, scheduledFor: string | null = null, now: Date = new Date()): string | null {
  const groomer = staff.find((s) => s.id === assignedTo)
  if (!groomer || !isLive({ scheduledFor }, now)) return null
  const shift = groomer.shiftStatus
  const why = isBusy(tasks, groomer.id) ? 'is on a job' : shift === 'on_break' ? 'is on a break' : shift === 'off' ? 'is off' : null
  return why && `${groomer.name} ${why}. Add this to ${groomer.name}'s queue, or sort it yourself?`
}

interface BoardRow {
  /** The groomer's staff id. */
  id: string
  kind: 'busy' | 'free' | 'break'
  text: string
  task?: Task
}

/** The office board's status line, one row per active groomer who isn't Off: "Eyad: on GBA202", "Charlie: free". */
export function boardRows(staff: Staff[], tasks: Task[]): BoardRow[] {
  return staff
    .filter((s) => s.role === 'groomer' && s.active && s.shiftStatus !== 'off')
    .map((s): BoardRow => {
      const task = tasks.find((t) => t.status === 'in_progress' && t.assignedTo === s.id)
      if (task) return { id: s.id, kind: 'busy', text: `${s.name}: on ${task.rego ?? task.type}`, task }
      if (s.shiftStatus === 'on_break') return { id: s.id, kind: 'break', text: `${s.name}: on a break` }
      return { id: s.id, kind: 'free', text: `${s.name}: free` }
    })
}

const ordinal = (n: number) => {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')
  return `${n}${suffix}`
}

/** A job's 0-based place in a named groomer's Up next (-1 for a job booked for a later day), so Any-groomer jobs waiting ahead of it count. */
export const placeInUpNext = (tasks: Task[], staff: Staff[], groomerId: string, taskId: string, now: Date = new Date()): number =>
  upNext(tasks, staff, groomerId, now).findIndex((t) => t.id === taskId)

/** "Booked for Tue 1 Dec": the plain label for a job whose day hasn't come (the yard date, 'YYYY-MM-DD'). */
export const bookedLabel = (scheduledFor: string): string => `Booked for ${dayLabel(scheduledFor)}`

/** What to say after a job is sent or saved with a day that hasn't come, or null when it is on the board. */
export const bookedMessage = (t: Task | undefined, now: Date): string | null =>
  t?.scheduledFor && isBooked(t, now) ? `${bookedLabel(t.scheduledFor)}. It joins the board that morning.` : null

/** The "are you sure" for cancelling a job (the Office board and the Calendar). */
export const cancelQuestion = (jobName: string): string => `Cancel ${jobName}? It leaves the queue and can't be brought back.`

/** After an edit: where the job now sits. `place` is its 0-based spot in upNext() (placeInUpNext); `busy` is a job in progress. */
export function updatedMessage(name: string, place: number, busy: boolean): string {
  if (place === 0) return busy ? `Updated. It's next in ${name}'s queue.` : "Updated. It's up now."
  return `Updated. It's now ${ordinal(place + 1)} in ${name}'s queue.`
}

/** Squares are told apart by fill, not colour: solid done, hatched on the go, outlined waiting. */
export const SQUARE: Record<JobRow['status'], string> = {
  done: 'bg-ink',
  on_the_go: 'border-2 border-ink [background:repeating-linear-gradient(135deg,var(--color-ink)_0_2px,transparent_2px_6px)]',
  waiting: 'border-2 border-ink-muted bg-surface',
}
