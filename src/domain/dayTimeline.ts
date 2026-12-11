import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { DAY_FIRST_HOUR, DAY_LAST_HOUR, yardClock } from '../lib/time.ts'
import type { Task } from './types.ts'

/**
 * The Calendar's hour-by-hour view of one booked day. Jobs have a day and a Start by or Done by time but no length, so a
 * job with a time is a point on the hours, not a block. Each hour is a row and a job sits in the row of its time (the row
 * grows to hold them, so jobs close together stack, never overlap). Jobs with no time go in Any time.
 */

/** Without jobs, or with jobs inside it, the view shows 8 am to 6 pm (DAY_FIRST_HOUR to DAY_LAST_HOUR). */

export interface TimedJob {
  task: Task
  kind: 'Start by' | 'Done by'
  /** The time at the yard, 'HH:MM'. */
  clock: string
  /** Minutes since midnight at the yard, kept inside that day. */
  minute: number
  /** The time is on the day after the picked day, so the card says "tomorrow". */
  nextDay: boolean
}

export interface Timeline {
  /** Jobs with no time (or one that can't be read), in the order given. */
  anyTime: Task[]
  /** Every hour from the first to the last that is needed, with the jobs at that hour by time. */
  hours: { hour: number; jobs: TimedJob[] }[]
  /** Where the Now line sits: the hour, and how much of the hour has gone (0 to 1). Null when no `nowMinute` was given. */
  now: { hour: number; fraction: number } | null
}

/** A job's point on the day: Start by if it has one, else Done by (the same pick as the card's words). Null when it has none we can read. */
function pointOf(task: Task, day: string): TimedJob | null {
  // Start by if it can be read, else a readable Done by.
  const [kind, iso] = ([['Start by', task.startBy], ['Done by', task.doneBy]] as const).find(([, t]) => t && !Number.isNaN(Date.parse(t))) ?? [null, null]
  if (!kind || !iso) return null
  const clock = yardClock(iso)
  const [h, m] = clock.split(':').map(Number)
  // A time on another day (done by 12:30 am tomorrow) is held to the edge of this one: the card still says its real time.
  const date = yardDate(new Date(iso))
  const minute = date > day ? 24 * 60 - 1 : date < day ? 0 : h * 60 + m
  return { task, kind, clock, minute, nextDay: date > day }
}

/** `jobs` are the day's booked jobs; `nowMinute` (minutes since yard midnight) only when the picked day is today. */
export function dayTimeline(jobs: readonly Task[], day: string, nowMinute?: number): Timeline {
  const anyTime: Task[] = []
  const timed: TimedJob[] = []
  for (const task of jobs) {
    const point = pointOf(task, day)
    if (point) timed.push(point)
    else anyTime.push(task)
  }
  timed.sort((a, b) => a.minute - b.minute) // stable: equal times keep the order given

  const nowHour = nowMinute === undefined ? null : Math.floor(nowMinute / 60)
  const needed = [...timed.map((j) => Math.floor(j.minute / 60)), ...(nowHour === null ? [] : [nowHour])]
  const first = Math.min(DAY_FIRST_HOUR, ...needed)
  const last = Math.max(DAY_LAST_HOUR, ...needed)
  const hours = Array.from({ length: last - first + 1 }, (_, i) => ({ hour: first + i, jobs: timed.filter((j) => Math.floor(j.minute / 60) === first + i) }))
  return { anyTime, hours, now: nowMinute === undefined || nowHour === null ? null : { hour: nowHour, fraction: (nowMinute % 60) / 60 } }
}
