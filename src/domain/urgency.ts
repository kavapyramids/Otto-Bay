import { differenceInMinutes } from 'date-fns'
import { timeLabel } from '../lib/time.ts'
import { dueTime } from './queue.ts'
import type { Task } from './types.ts'

/** Card warning thresholds in minutes (plan section 2). Tweak here after the pitch. */
export const URGENCY_SETTINGS = {
  yellowWithinMins: 60,
  orangeWithinMins: 30,
}

export type UrgencyColour = 'white' | 'yellow' | 'orange' | 'red'

/** Card colour and clock text. Time never changes the queue order; it only warms the card up. */
export function urgency(task: Task, now: Date): { colour: UrgencyColour; label: string } {
  const due = dueTime(task)
  if (due === null) return { colour: 'white', label: `waiting ${differenceInMinutes(now, new Date(task.createdAt))} min` }

  const mins = differenceInMinutes(new Date(due), now)
  const colour: UrgencyColour =
    mins < 0 ? 'red' : mins <= URGENCY_SETTINGS.orangeWithinMins ? 'orange' : mins <= URGENCY_SETTINGS.yellowWithinMins ? 'yellow' : 'white'
  return { colour, label: timeLabel(new Date(due), now) }
}
