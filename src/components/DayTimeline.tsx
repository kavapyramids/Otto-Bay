import { format } from 'date-fns'
import { useEffect, useRef, type ReactNode } from 'react'
import { dayTimeline, type TimedJob } from '../domain/dayTimeline.ts'
import type { Task } from '../domain/types.ts'

const hourWords = (hour: number) => format(new Date(2000, 0, 1, hour), 'h aaa')
/** 'HH:MM' as "10:40 am". */
export const clockWords = (clock: string) => {
  const [h, m] = clock.split(':').map(Number)
  return format(new Date(2000, 0, 1, h, m), 'h:mm aaa')
}

interface Props {
  jobs: readonly Task[]
  day: string
  /** Minutes since yard midnight, only when `day` is today: draws the Now line. */
  nowMinute?: number
  /** `when` is null for a job in Any time. */
  renderJob: (task: Task, when: TimedJob | null) => ReactNode
  label: string
}

/**
 * One booked day: "Any time" first, then "By the hour", a box that scrolls with a row for each hour. Read in order it is a list
 * of lists (Any time, then each hour that has jobs), so a screen reader hears the jobs in time order.
 */
export default function DayTimeline({ jobs, day, nowMinute, renderJob, label }: Props) {
  const { anyTime, hours, now } = dayTimeline(jobs, day, nowMinute)
  const box = useRef<HTMLDivElement>(null)
  const first = hours.find((h) => h.jobs.length > 0)?.hour ?? now?.hour
  // Open scrolled to the first job (or the Now line) rather than at 9 am with nothing in view.
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(`[data-hour="${first}"]`)
    if (box.current && row) box.current.scrollTop = Math.max(0, row.offsetTop - box.current.offsetTop - 8)
  }, [day, first])

  return (
    <ul aria-label={label} className="space-y-3">
      {anyTime.length > 0 && (
        <li>
          <h3 className="mb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">Any time</h3>
          <ul className="space-y-2">
            {anyTime.map((t) => (
              <li key={t.id}>{renderJob(t, null)}</li>
            ))}
          </ul>
        </li>
      )}
      {hours.some((h) => h.jobs.length > 0) && (
        <li>
          <h3 id="by-the-hour" className="mb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">
            By the hour
          </h3>
          {/* A scroll box needs a way in for the keyboard when nothing in it can be focused. */}
          <div ref={box} role="region" aria-labelledby="by-the-hour" tabIndex={0} className="relative max-h-85 overflow-y-auto rounded-md border border-line bg-surface">
            {hours.map(({ hour, jobs: here }) => (
              <div key={hour} data-hour={hour} className="relative flex min-h-12 gap-2 border-t border-line px-2 first:border-t-0">
                <span className="w-12 shrink-0 pt-1 font-mono text-xs text-ink-muted">{hourWords(hour)}</span>
                <ul className="min-w-0 flex-1 space-y-2 py-1">
                  {here.map((j) => (
                    <li key={j.task.id}>{renderJob(j.task, j)}</li>
                  ))}
                </ul>
                {now?.hour === hour && (
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 border-t-2 border-ink" style={{ top: `${now.fraction * 100}%` }}>
                    <span className="absolute top-0.5 right-1 rounded-sm bg-ink px-1 font-mono text-xs text-surface">Now {clockWords(`${hour}:${(nowMinute ?? 0) % 60}`)}</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        </li>
      )}
    </ul>
  )
}
