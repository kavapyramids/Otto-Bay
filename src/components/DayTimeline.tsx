import { format } from 'date-fns'
import { useEffect, useRef, type ReactNode } from 'react'
import { dayTimeline, type TimedJob } from '../domain/dayTimeline.ts'
import { clockWords, DAY_FIRST_HOUR, DAY_LAST_HOUR } from '../lib/time.ts'
import type { Task } from '../domain/types.ts'

const hourWords = (hour: number) => format(new Date(2000, 0, 1, hour), 'h aaa')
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
 * One booked day: "Any time" first, then "By the hour", a box with a row for each hour, 8 am to 5 pm (on a laptop it is the only thing on the day panel that scrolls).
 * On a laptop the box fills the height left beside the month and the rows stretch evenly. Read in order it is a list
 * of lists (Any time, then each hour), so a screen reader hears the jobs in time order. The hours are drawn on an empty day too.
 */
export default function DayTimeline({ jobs, day, nowMinute, renderJob, label }: Props) {
  const { anyTime, hours, now } = dayTimeline(jobs, day, nowMinute)
  const box = useRef<HTMLDivElement>(null)
  const first = hours.find((h) => h.jobs.length > 0)?.hour ?? now?.hour
  // On a phone the box scrolls only when a job or Now is outside 8 am to 5 pm; on a laptop it also scrolls when a busy hour outgrows it. Either way it opens at the first job (or Now).
  const stretched = hours.length > DAY_LAST_HOUR - DAY_FIRST_HOUR + 1
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>(`[data-hour="${first}"]`)
    if (box.current && row) box.current.scrollTop = Math.max(0, row.offsetTop - 8)
  }, [day, first])

  return (
    <ul aria-label={label} className="space-y-3 lg:flex lg:min-h-0 lg:flex-1 lg:flex-col">
      {anyTime.length > 0 && (
        <li className="lg:flex lg:max-h-[40%] lg:min-h-0 lg:flex-col">
          <h3 id="any-time" className="mb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">
            Any time
          </h3>
          {/* On a laptop a long list scrolls here (the hours box keeps the rest), so no job is cut off; a tab stop gets the keyboard in. */}
          <ul aria-labelledby="any-time" tabIndex={0} className="space-y-2 lg:min-h-0 lg:overflow-y-auto">
            {anyTime.map((t) => (
              <li key={t.id}>{renderJob(t, null)}</li>
            ))}
          </ul>
        </li>
      )}
      {/* Always drawn, even on an empty day: the hours (and the Now line today) are the timeline, not just a home for jobs. */}
      <li className="lg:flex lg:min-h-40 lg:flex-1 lg:flex-col">
        <h3 id="by-the-hour" className="mb-1 text-xs font-semibold tracking-wide text-ink-muted uppercase">
          By the hour
        </h3>
        {/* A scroll box needs a way in for the keyboard when nothing in it can be focused. */}
        <div ref={box} role="region" aria-labelledby="by-the-hour" tabIndex={0} className={`relative rounded-md border border-line bg-surface lg:flex lg:min-h-0 lg:flex-1 lg:flex-col lg:overflow-y-auto ${stretched ? 'max-h-85 overflow-y-auto lg:max-h-none' : ''}`}>
          {hours.map(({ hour, jobs: here }) => (
            // On a laptop the rows share the box's height evenly (each at least its own height), so 8 am to 6 pm fills it.
            <div key={hour} data-hour={hour} className="relative flex min-h-12 gap-2 border-t border-line px-2 first:border-t-0 lg:flex-[1_0_auto]">
              <span className="w-12 shrink-0 pt-1 font-mono text-xs text-ink-muted">{hourWords(hour)}</span>
              <ul className="min-w-0 flex-1 space-y-2 py-1">
                {here.map((j) => (
                  <li key={j.task.id}>{renderJob(j.task, j)}</li>
                ))}
              </ul>
              {now?.hour === hour && (
                <div aria-hidden className="pointer-events-none absolute right-0 left-16 border-t-2 border-ink" style={{ top: `${now.fraction * 100}%` }}>
                  <span className="absolute top-0.5 right-1 rounded-sm bg-ink px-1 font-mono text-xs text-surface">Now {clockWords(`${hour}:${(nowMinute ?? 0) % 60}`)}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </li>
    </ul>
  )
}
