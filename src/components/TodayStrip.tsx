import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { todayRing, type JobRow, type Report, type TodaySummary } from '../domain/reports.ts'
import { SQUARE } from '../lib/status.ts'
import { chartRange, clip } from '../lib/chartRange.ts'
import { YARD_TZ } from '../lib/time.ts'
import { useMedia } from '../lib/useMedia.ts'
import Ring from './charts/Ring.tsx'
import Tile from './charts/Tile.tsx'

const mins = (m: number | null) => (m === null ? null : `${m} min`)
const onTime = (n: number, of: number) => (of ? `${n} of ${of}` : null)
/** The tile's comparison line (yesterday up to this time of day), in words only: no arrow or colour has to say whether it is better. */
const before = (value: string | null) => ({ words: value === null ? 'Yesterday: none' : `Yesterday ${value}`, dir: null })

/** What the three tiles compare with: the same day so far, yesterday (from buildReport's Today range). */
export type Yesterday = Pick<Report, 'prevAvgWaitMin' | 'prevAvgJobMin' | 'prevOnTime' | 'prevOnTimeOf'>

/**
 * "Today so far" on the office page (Phase 32): one ring (jobs done of today's total, the same jobs as the cards), the
 * jobs on the go and waiting in words, three small tiles that compare with yesterday in words, and the day chart one tap away.
 */
export default function TodayStrip({ summary, jobs, now, yesterday }: { summary: TodaySummary; jobs: JobRow[]; now: Date; yesterday: Yesterday }) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const ring = todayRing(summary)
  const line = ring.total ? `${summary.onTheGo} on the go, ${summary.paused ? `${summary.paused} paused, ` : ''}${summary.waiting} waiting` : 'No jobs yet today.'

  return (
    <section aria-labelledby={`${panel}-h`} className="grid gap-4 rounded-lg border border-line bg-surface p-4 sm:px-5 sm:py-[18px] md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-6">
      <div className="flex items-center gap-4">
        <div role="img" aria-label={`${ring.done} of ${ring.total} jobs done today`}>
          <Ring percent={ring.percent} size={96} label={String(ring.done)} sub={`of ${ring.total}`} big />
        </div>
        <div className="grid justify-items-start gap-1">
          <h2 id={`${panel}-h`} className="font-display text-xl font-bold">
            Today so far
          </h2>
          <p className="text-xs text-ink-muted">{format(new TZDate(now, YARD_TZ), 'EEEE d MMM, h:mm aaa')}</p>
          <p className="text-sm text-ink-muted">{line}</p>
          <button
            type="button"
            aria-expanded={open}
            aria-controls={open ? panel : undefined}
            onClick={() => setOpen(!open)}
            className="-mx-1 inline-flex min-h-11 items-center gap-1 px-1 text-sm font-semibold text-brand-text underline-offset-2 hover:underline"
          >
            {open ? 'Hide the day chart' : 'Show the day chart'}
            <ChevronDown aria-hidden className={`size-4 transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} />
          </button>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <Tile heading="h3" label="Average wait" value={mins(summary.avgWaitMin) ?? 'None yet'} change={before(mins(yesterday.prevAvgWaitMin))} />
        <Tile heading="h3" label="Average job" value={mins(summary.avgJobMin) ?? 'None yet'} change={before(mins(yesterday.prevAvgJobMin))} />
        <Tile heading="h3" label="On time" value={onTime(summary.onTime, summary.onTimeOf) ?? 'None'} change={before(onTime(yesterday.prevOnTime, yesterday.prevOnTimeOf))} />
      </div>
      {open && (
        <div id={panel} className="border-t border-line pt-4 md:col-span-2">
          <JobChart jobs={jobs} now={now} />
        </div>
      )}
    </section>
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

  const range = chartRange(now)
  const { start, end } = range
  const x = (ms: number) => LEFT + (ms - start) / (end - start) * (RIGHT - LEFT)
  // A bar is cut off at 8 am and 6 pm; one wholly outside is not drawn.
  const bar = (from: number, to: number) => {
    const part = clip(from, to, range)
    return part && { x: x(part[0]), width: Math.max(2, x(part[1]) - x(part[0])) }
  }
  const hours: number[] = []
  for (let t = Math.ceil(start / HOUR_MS) * HOUR_MS; t <= end; t += HOUR_MS) hours.push(t)
  // A phone has room for about four hour labels; past that, every second hour.
  const shownHours = wide || hours.length <= 4 ? hours : hours.filter((t) => new TZDate(t, YARD_TZ).getHours() % 2 === 0)
  const bottom = jobs.length * ROW + 6
  const nowMs = now.getTime()
  const showNow = nowMs >= start && nowMs <= end

  const describe = (j: JobRow) => {
    const asked = `asked ${clock(j.askedAt)}`
    if (j.status === 'done') return `${j.label}, for ${j.who}: ${asked}, started ${clock(j.startedAt!)}, finished ${clock(j.finishedAt!)}${j.lateMin ? `, ${j.lateMin} min late` : ''}`
    if (j.status === 'on_the_go') return `${j.label}, ${j.who} is on it: ${asked}, started ${clock(j.startedAt!)}`
    return `${j.label}, for ${j.who}: ${asked}, ${j.paused ? 'paused' : 'waiting'}`
  }

  return (
    <div className="space-y-2">
      {/* A laptop keeps 480px so labels stay full size; if its box is narrower it scrolls sideways inside, never the page. A phone fits the chart to its width. */}
      <div {...(wide ? { tabIndex: 0, role: 'region', 'aria-label': 'Job chart, scrolls sideways' } : {})} className="overflow-x-auto">
      <svg viewBox={`0 0 ${W} ${bottom + (showNow ? 36 : 20)}`} role="img" aria-label={`Each job today as a line from when it was asked to when it finished. The pale part is the wait, the dark part is the job. ${jobs.length} jobs, listed below.`} className={`w-full ${wide ? 'min-w-[480px]' : ''}`}>
        <defs>
          <pattern id={hatch} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="var(--color-surface)" />
            <rect width="2.5" height="6" fill="var(--color-ink)" />
          </pattern>
        </defs>
        {shownHours.map((t) => (
          <g key={t}>
            <path d={`M${x(t)} 2V${bottom}`} stroke="var(--color-line)" />
            <text x={x(t)} y={bottom + 14} textAnchor="middle" fontSize={FONT} fontFamily="JetBrains Mono, monospace" fill="var(--color-ink-muted)">
              {hourLabel(t)}
            </text>
          </g>
        ))}
        {jobs.map((j, i) => {
          const y = 6 + i * ROW
          const asked = Date.parse(j.askedAt)
          const started = j.startedAt ? Date.parse(j.startedAt) : null
          const wait = bar(asked, started ?? nowMs)
          const work = started === null ? null : bar(started, j.finishedAt ? Date.parse(j.finishedAt) : nowMs)
          return (
            <g key={j.id}>
              <title>{describe(j)}</title>
              <text x="0" y={y + 9} fontSize={FONT} fontWeight="600" fontFamily="JetBrains Mono, monospace" fill="var(--color-ink)">
                {j.label.length > 8 ? `${j.label.slice(0, 7)}…` : j.label}
              </text>
              {wait && <rect x={wait.x} y={y} width={wait.width} height="9" rx="2" fill="var(--color-ink-muted)" opacity="0.35" stroke="var(--color-ink-muted)" />}
              {work && (
                <rect
                  x={work.x}
                  y={y}
                  width={work.width}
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
        {showNow && (
          <>
            <path d={`M${x(nowMs)} 2V${bottom}`} stroke="var(--color-ink)" strokeWidth="1.5" strokeDasharray="3 3" />
            <text x={x(nowMs)} y={bottom + 32} textAnchor="middle" fontSize={FONT + 1} fontWeight="700" fill="var(--color-ink)">
              Now
            </text>
          </>
        )}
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
