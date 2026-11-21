import { TZDate } from '@date-fns/tz'
import { ChevronDown } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'
import type { JobRow, TodaySummary } from '../domain/reports.ts'
import { YARD_TZ, yardMidnight } from '../lib/time.ts'
import { useMedia } from '../lib/useMedia.ts'

/** The "Today so far" strip on the office page. Squares are told apart by fill, not colour: solid done, hatched on the go, outlined waiting. */
export const SQUARE: Record<JobRow['status'], string> = {
  done: 'bg-ink',
  on_the_go: 'border-2 border-ink [background:repeating-linear-gradient(135deg,var(--color-ink)_0_2px,transparent_2px_6px)]',
  waiting: 'border-2 border-ink-muted bg-surface',
}
const ORDER: JobRow['status'][] = ['done', 'on_the_go', 'waiting']
export const STATUS_WORD: Record<JobRow['status'], string> = { done: 'Done', on_the_go: 'On the go', waiting: 'Waiting' }

const min = (m: number | null) => (m === null ? 'none yet' : `${m} min`)

export default function TodayStrip({ summary, jobs, now }: { summary: TodaySummary; jobs: JobRow[]; now: Date }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const stats = useId()
  const line = `${summary.done} done, ${summary.onTheGo} on the go, ${summary.waiting} waiting`
  const sorted = ORDER.flatMap((s) => jobs.filter((j) => j.status === s))

  return (
    <section aria-label="Today so far" className="rounded-md border border-line bg-surface">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        // The name is the heading and the count line; the three figures are the description.
        aria-label={jobs.length === 0 ? 'Today so far: no jobs yet today' : `Today so far: ${line}`}
        aria-describedby={stats}
        onClick={() => setOpen(!open)}
        className="grid min-h-11 w-full grid-cols-3 gap-x-3 gap-y-4 p-4 text-left sm:grid-cols-[minmax(0,1.7fr)_repeat(3,minmax(0,1fr))] sm:gap-4"
      >
        <span className="col-span-3 grid min-w-0 gap-2 sm:col-span-1">
          <span className="label flex items-center gap-2">
            Today so far
            <ChevronDown aria-hidden className={`size-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
          </span>
          {jobs.length === 0 ? (
            <span className="font-semibold">No jobs yet today.</span>
          ) : (
            <>
              <span aria-hidden className="flex flex-wrap gap-1">
                {sorted.map((j) => (
                  <span key={j.id} className={`size-[22px] rounded-sm ${SQUARE[j.status]}`} />
                ))}
              </span>
              <span className="font-semibold">{line}</span>
            </>
          )}
          <Key />
        </span>
        <span id={stats} className="contents">
        <Stat label="Average wait" value={min(summary.avgWaitMin)} note="From asking to Start" />
        <Stat label="Average job" value={min(summary.avgJobMin)} note="From Start to Finish" />
        <Stat label="On time" value={summary.onTimeOf ? `${summary.onTime} of ${summary.onTimeOf}` : 'none yet'} note="Finished by Done by">
          {summary.onTimeOf > 0 && (
            <span aria-hidden className="relative mt-1.5 block h-2 rounded-sm bg-line">
              <span className="absolute inset-y-0 left-0 rounded-sm bg-ink" style={{ width: `${(summary.onTime / summary.onTimeOf) * 100}%` }} />
            </span>
          )}
        </Stat>
        </span>
      </button>
      {open && (
        <div id={panel} className="border-t border-line p-4">
          <JobChart jobs={jobs} now={now} />
        </div>
      )}
    </section>
  )
}

function Key() {
  return (
    <span className="flex flex-wrap gap-x-3.5 gap-y-1 text-[13px] text-ink-muted">
      {ORDER.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`size-3 rounded-[3px] ${SQUARE[s]}`} />
          {STATUS_WORD[s]}
        </span>
      ))}
    </span>
  )
}

function Stat({ label, value, note, children }: { label: string; value: string; note: string; children?: ReactNode }) {
  return (
    <span className="block sm:border-l sm:border-line sm:pl-5">
      <span className="block text-[13px] text-ink-muted">{label}</span>
      <span className="block font-display text-2xl leading-none sm:text-3xl font-bold tabular-nums">{value}</span>
      {children}
      <span className="block text-[13px] text-ink-muted">{note}</span>
    </span>
  )
}

/**
 * The chart's drawing size. A laptop draws it 480 wide (scrolling sideways in its box if the box is narrower). A phone
 * draws it at about the box's own width, so text stays near its real size and Now is always on screen. RIGHT leaves
 * room for the "Now" label, which is centred on the Now line.
 */
const LAPTOP = { W: 480, LEFT: 76, RIGHT: 450, FONT: 11 }
const PHONE = { W: 320, LEFT: 66, RIGHT: 300, FONT: 12 }
const ROW = 18
const HOUR_MS = 3_600_000

const hourLabel = (ms: number) => {
  const h = new TZDate(ms, YARD_TZ).getHours()
  return `${h % 12 || 12}${h < 12 ? 'am' : 'pm'}`
}

const clock = (iso: string) => new TZDate(iso, YARD_TZ).toLocaleTimeString('en-NZ', { hour: 'numeric', minute: '2-digit', hour12: true })

/** One line per job: pale from asked to started (the wait), dark from started to finished (the job), dashed line for Now. */
function JobChart({ jobs, now }: { jobs: JobRow[]; now: Date }) {
  const hatch = `hatch${useId().replace(/:/g, '')}`
  const wide = useMedia('(min-width: 640px)')
  const { W, LEFT, RIGHT, FONT } = wide ? LAPTOP : PHONE
  if (jobs.length === 0) return <p className="text-ink-muted">No jobs to chart yet. They appear here as they are sent.</p>

  // Whole NZ hours are whole UTC hours, so flooring the timestamp lands on an hour at the yard.
  const first = Math.min(...jobs.map((j) => Date.parse(j.askedAt)))
  const start = Math.max(yardMidnight(now).getTime(), Math.floor(first / HOUR_MS) * HOUR_MS)
  const end = Math.max(now.getTime(), start + 30 * 60_000)
  const x = (ms: number) => LEFT + (Math.min(Math.max(ms, start), end) - start) / (end - start) * (RIGHT - LEFT)
  const width = (a: number, b: number) => Math.max(2, x(b) - x(a))
  const hours: number[] = []
  for (let t = Math.ceil(start / HOUR_MS) * HOUR_MS; t <= end; t += HOUR_MS) hours.push(t)
  // A phone has room for about four hour labels; past that, every second hour.
  const shownHours = wide || hours.length <= 4 ? hours : hours.filter((t) => new TZDate(t, YARD_TZ).getHours() % 2 === 0)
  const bottom = jobs.length * ROW + 6
  const nowMs = now.getTime()

  const describe = (j: JobRow) => {
    const asked = `asked ${clock(j.askedAt)}`
    if (j.status === 'done') return `${j.label}, for ${j.who}: ${asked}, started ${clock(j.startedAt!)}, finished ${clock(j.finishedAt!)}${j.lateMin ? `, ${j.lateMin} min late` : ''}`
    if (j.status === 'on_the_go') return `${j.label}, ${j.who} is on it: ${asked}, started ${clock(j.startedAt!)}`
    return `${j.label}, for ${j.who}: ${asked}, waiting`
  }

  return (
    <div className="space-y-2">
      {/* A laptop keeps 480px so labels stay full size; if its box is narrower it scrolls sideways inside, never the page. A phone fits the chart to its width. */}
      <div {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': 'Job chart, scrolls sideways' } : {})} className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${bottom + 20}`} role="img" aria-label={`Each job today as a line from when it was asked to when it finished. The pale part is the wait, the dark part is the job. ${jobs.length} jobs, listed below.`} className={`w-full ${wide ? 'min-w-[480px]' : ''}`}>
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--color-surface)" />
            <rect width="2.5" height="6" fill="var(--color-ink)" />
          </pattern>
        </defs>
        {shownHours.map((t) => (
          <g key={t}>
            <path d={`M${x(t)} 2V${bottom}`} stroke="var(--color-line)" />
            <text x={x(t)} y={bottom + 14} textAnchor="middle" fontSize={FONT} fontFamily="IBM Plex Mono, monospace" fill="var(--color-ink-muted)">
              {hourLabel(t)}
            </text>
          </g>
        ))}
        {jobs.map((j, i) => {
          const y = 6 + i * ROW
          const asked = Date.parse(j.askedAt)
          const started = j.startedAt ? Date.parse(j.startedAt) : null
          const waitEnd = started ?? nowMs
          const jobEnd = j.finishedAt ? Date.parse(j.finishedAt) : nowMs
          return (
            <g key={j.id}>
              <title>{describe(j)}</title>
              <text x="0" y={y + 9} fontSize={FONT} fontWeight="600" fontFamily="IBM Plex Mono, monospace" fill="var(--color-ink)">
                {j.label.length > 8 ? `${j.label.slice(0, 7)}…` : j.label}
              </text>
              <rect x={x(asked)} y={y} width={width(asked, waitEnd)} height="9" rx="2" fill="var(--color-ink-muted)" opacity="0.35" stroke="var(--color-ink-muted)" />
              {started !== null && (
                <rect
                  x={x(started)}
                  y={y}
                  width={width(started, jobEnd)}
                  height="9"
                  rx="2"
                  fill={j.status === 'done' ? 'var(--color-ink)' : `url(#${hatch})`}
                  stroke={j.status === 'done' ? undefined : 'var(--color-ink)'}
                  strokeWidth={j.status === 'done' ? undefined : 1.5}
                />
              )}
            </g>
          )
        })}
        <path d={`M${x(nowMs)} 2V${bottom + 2}`} stroke="var(--color-ink)" strokeWidth="1.5" strokeDasharray="3 3" />
        <text x={x(nowMs)} y={bottom + 14} textAnchor="middle" fontSize={FONT + 1} fontWeight="700" fill="var(--color-ink)">
          Now
        </text>
      </svg>
      </div>
      <ul className="sr-only">
        {jobs.map((j) => (
          <li key={j.id}>{describe(j)}</li>
        ))}
      </ul>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-4 rounded-sm bg-ink-muted opacity-35" />
          Wait
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-2 w-4 rounded-sm bg-ink" />
          Job
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className={`h-2 w-4 rounded-sm ${SQUARE.on_the_go}`} />
          On the go
        </span>
      </p>
    </div>
  )
}
