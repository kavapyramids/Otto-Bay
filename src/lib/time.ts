import { differenceInMinutes } from 'date-fns'

/** Countdown text for a task card: "due in 25 min" or "8 min overdue" (plan section 2). */
export function timeLabel(due: Date, now: Date): string {
  const mins = differenceInMinutes(due, now)
  return mins >= 0 ? `due in ${mins} min` : `${-mins} min overdue`
}
