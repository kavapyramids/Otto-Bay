import { format } from 'date-fns'
import { Flag } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import HoursChart from '../components/charts/HoursChart.tsx'
import LinesChart from '../components/charts/LinesChart.tsx'
import Ring from '../components/charts/Ring.tsx'
import StackedColumns from '../components/charts/StackedColumns.tsx'
import Tile, { Arrow } from '../components/charts/Tile.tsx'
import { PANEL_SERIES_COLOUR, SERIES_COLOUR } from '../components/charts/chartKit.ts'
import PageHead from '../components/PageHead.tsx'
import PhotoThumbs from '../components/PhotoThumbs.tsx'
import { RegoPlate } from '../components/TaskCard.tsx'
import { addDays } from '../domain/calendar.ts'
import { DEPARTMENT_NAME, departmentTable, type DepartmentCount } from '../domain/departments.ts'
import { can } from '../domain/permissions.ts'
import { beforeWords, buildReport, handedOverWords, hourWords, RANGE_LABELS, reportPeople, type PersonRow, type Report, type ReportRange } from '../domain/reports.ts'
import type { Priority, Task } from '../domain/types.ts'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { inYard } from '../lib/time.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useApp, useMe } from '../state.tsx'

/** The range each person last picked, per device: one localStorage entry, a map of person to range (like Fold). */
const RANGE_KEY = 'gb-report-range'
const RANGES = Object.keys(RANGE_LABELS) as ReportRange[]
const DEFAULT_RANGE: ReportRange = 'last7'

function savedRange(person: string): ReportRange {
  try {
    const saved = (JSON.parse(localStorage.getItem(RANGE_KEY) ?? '{}') as Record<string, unknown>)[person]
    return RANGES.includes(saved as ReportRange) ? (saved as ReportRange) : DEFAULT_RANGE
  } catch {
    return DEFAULT_RANGE
  }
}

function saveRange(person: string, range: ReportRange): void {
  try {
    const all = JSON.parse(localStorage.getItem(RANGE_KEY) ?? '{}') as Record<string, unknown>
    localStorage.setItem(RANGE_KEY, JSON.stringify({ ...(all && typeof all === 'object' ? all : {}), [person]: range }))
  } catch {
    // Private browsing or a full disk: the switch still works, it just forgets next time.
  }
}

const CARD = 'min-w-0 rounded-lg border border-line bg-surface p-4'
const minWords = (min: number | null) => (min === null ? 'None yet' : `${min} min`)

/** Tracy and RJ's reports (rebuilt in Phase 32): how the day, week or month is going for the groomers and mechanics. All the maths is in src/domain/reports.ts. */
export default function Reports() {
  const { state, now } = useApp()
  const me = useMe()
  const phone = useMedia('(max-width: 639px)')
  const [range, setRange] = useState<ReportRange>(() => savedRange(me?.id ?? ''))
  const [pick, setPick] = useState('')
  if (!can(me, 'viewReports')) return <Navigate to="/office" replace />

  const groomers = reportPeople(state.staff)
  // Someone who has since been hidden falls back to everyone.
  const groomerId = groomers.some((s) => s.id === pick) ? pick : null
  const r = buildReport(state.tasks, state.staff, range, now, groomerId, me, state.handovers)
  const unit = range === 'today' ? 'Hour' : 'Day'

  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <PageHead
        quiet
        title="Reports"
        note={
          <>
            {r.period}
            <span className="max-sm:hidden">, up to {r.upTo}.</span>
          </>
        }
      >
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5 sm:w-auto">
          <div role="group" aria-label="Date range" className="inline-flex gap-0.5 rounded-md border border-line bg-surface p-[3px]">
            {RANGES.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === range}
                onClick={() => {
                  setRange(key)
                  saveRange(me?.id ?? '', key)
                }}
                className={`rounded-sm px-3.5 py-1.5 font-display text-sm font-semibold max-sm:px-3 ${key === range ? 'bg-brand text-on-brand' : 'text-ink-muted hover:text-ink'}`}
              >
                {RANGE_LABELS[key]}
              </button>
            ))}
          </div>
          <select aria-label="Person" value={groomerId ?? ''} onChange={(e) => setPick(e.target.value)} className="text-sm">
            <option value="">Everyone</option>
            {groomers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </PageHead>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_288px]">
        <Headline r={r} range={range} phone={phone} unit={unit} />
        <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-1">
          <Tile label="Average wait" value={minWords(r.avgWaitMin)} change={r.avgWaitMin === null ? null : r.waitChange} />
          <Tile label="Average job" value={minWords(r.avgJobMin)} change={r.avgJobMin === null ? null : r.jobChange} />
          <OnTime r={r} phone={phone} />
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="howlong-h" className={CARD}>
          <h2 id="howlong-h" className="font-display text-lg font-semibold">
            How long a groom takes
          </h2>
          <p className="mt-1 mb-3 text-[13px] text-ink-muted">Average minutes each {unit.toLowerCase()}. Job is Start to Finish, wait is asking to Start.</p>
          <LinesChart buckets={r.buckets} phone={phone} unit={unit} />
        </section>
        <section aria-labelledby="when-h" className={CARD}>
          <h2 id="when-h" className="font-display text-lg font-semibold">
            When work happens
          </h2>
          <p className="mt-1 mb-3 text-[13px] text-ink-muted">
            Jobs started and finished in each hour. {r.busiestStartHour === null ? 'None yet.' : `Busiest start: ${hourWords(r.busiestStartHour)}.`}
          </p>
          <HoursChart hours={r.hours} phone={phone} />
        </section>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <PeopleTable rows={r.people} />
        <Problems r={r} range={range} />
      </div>
      <DepartmentJobs />
    </div>
  )
}

/** The inverted panel: jobs finished, the change in words, the groomers with their totals, and the stacked columns. */
function Headline({ r, range, phone, unit }: { r: Report; range: ReportRange; phone: boolean; unit: string }) {
  return (
    <section aria-labelledby="jobs-h" className="grid min-w-0 items-end gap-4 rounded-lg bg-panel-inverse p-[18px] text-panel-inverse-ink sm:grid-cols-[186px_minmax(0,1fr)] sm:px-[22px] sm:pt-[22px] sm:pb-3.5">
      <div className="flex flex-col gap-1.5 self-stretch">
        <h2 id="jobs-h" className="font-display text-[15px] font-semibold text-panel-inverse-muted">
          Jobs finished
        </h2>
        <p className="font-display text-[60px] leading-[0.95] font-bold tracking-tight sm:text-[72px]">{r.jobsDone}</p>
        <p className="flex gap-1.5 text-[13px] leading-[1.35] text-panel-inverse-muted">
          <Arrow dir={r.jobsChange.dir} />
          {r.jobsChange.words}
        </p>
        <ul aria-label="Jobs finished by person" className="mt-auto flex flex-wrap gap-x-3.5 gap-y-1.5 pt-1 text-sm sm:flex-col sm:pt-0 sm:pb-[30px]">
          {r.series.map((s) => (
            <li key={s.id} className="flex items-center gap-2">
              <i className="size-3 rounded-[3px]" style={{ background: PANEL_SERIES_COLOUR[s.slot] }} />
              {s.name} {s.total}
            </li>
          ))}
        </ul>
      </div>
      <div className="min-w-0">
        <StackedColumns buckets={r.buckets} series={r.series} phone={phone} unit={unit} label={`Jobs finished each ${unit.toLowerCase()}${range === 'today' ? ' today' : ''}, by person`} />
      </div>
    </section>
  )
}

function OnTime({ r, phone }: { r: Report; phone: boolean }) {
  const before = `${beforeWords(r)}: ${r.prevOnTimeShare === null ? 'none' : `${r.prevOnTimeShare}%`}`
  return (
    <section aria-label="On time" className="col-span-2 flex min-w-0 items-center gap-3 rounded-[10px] border border-line bg-surface p-2.5 sm:px-3.5 sm:py-3 lg:col-span-1">
      <Ring percent={r.onTimeShare} size={phone ? 70 : 78} sub="on time" />
      <div className="flex flex-col gap-0.5">
        <h2 className="font-display text-[15px] font-semibold">On time</h2>
        <p className="text-xs leading-[1.35] text-ink-muted sm:text-[12.5px]">
          {r.onTimeOf ? `${r.onTime} of ${r.onTimeOf} jobs with a Done by time.` : 'No jobs with a Done by time yet.'} {before}
        </p>
      </div>
    </section>
  )
}

function PeopleTable({ rows }: { rows: PersonRow[] }) {
  const most = Math.max(1, ...rows.map((g) => g.jobsDone))
  const th = 'px-2 py-2.5 text-left font-semibold whitespace-nowrap max-sm:px-1.5 max-sm:whitespace-normal'
  const td = 'border-t border-line px-2 py-2.5 whitespace-nowrap tabular-nums max-sm:px-1.5'
  return (
    <section aria-labelledby="people-h" className={CARD}>
      <h2 id="people-h" className="font-display text-lg font-semibold">
        By person
      </h2>
      <table className="mt-2.5 w-full border-collapse text-sm">
        <thead className="text-[12.5px] text-ink-muted max-sm:text-xs">
          <tr>
            <th scope="col" className={th}>
              Person
            </th>
            <th scope="col" className={th}>
              Jobs finished
            </th>
            <th scope="col" className={th}>
              Average job
            </th>
            <th scope="col" className={`${th} max-sm:hidden`}>
              Average wait
            </th>
            <th scope="col" className={th}>
              On time
            </th>
            <th scope="col" className={`${th} max-sm:hidden`}>
              Flagged
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.id}>
              <th scope="row" className={`${td} text-left font-display text-[15px] font-semibold`}>
                <i className="mr-2 inline-block size-[11px] rounded-[3px] align-[-1px]" style={{ background: SERIES_COLOUR[g.slot] }} />
                {g.name}
                {g.role && <span className="block text-xs font-normal text-ink-muted sm:ml-5">{g.role === 'mechanic' ? 'Mechanic' : 'Groomer'}</span>}
                <span className="block text-xs font-normal whitespace-normal text-ink-muted sm:ml-5">{handedOverWords(g)}</span>
              </th>
              <td className={td}>
                <span className="mr-2.5 inline-block h-2 w-[84px] overflow-hidden rounded-sm bg-surface-alt align-middle max-sm:mr-1.5 max-sm:w-11" aria-hidden>
                  <i className="block h-full rounded-sm" style={{ width: `${(g.jobsDone / most) * 100}%`, background: SERIES_COLOUR[g.slot] }} />
                </span>
                <b>{g.jobsDone}</b>
              </td>
              <td className={td}>{minWords(g.avgJobMin)}</td>
              <td className={`${td} max-sm:hidden`}>{minWords(g.avgWaitMin)}</td>
              <td className={td}>{g.onTimeOf ? `${Math.round((g.onTime / g.onTimeOf) * 100)}%` : 'None'}</td>
              <td className={`${td} max-sm:hidden`}>{g.flagged}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

const PRIORITIES: [Priority, string][] = [
  ['high', 'High'],
  ['medium', 'Medium'],
  ['low', 'Low'],
]
const PRIORITY_FILL: Record<Priority, string> = { high: 'bg-priority-high', medium: 'bg-priority-medium', low: 'bg-priority-low' }

/** When a flagged job finished: the time today, the day this week, the date in 30 days. */
function flagWhen(t: Task, range: ReportRange): string {
  return format(new Date(t.finishedAt!), range === 'today' ? 'h:mm aaa' : range === 'last7' ? 'EEE' : 'EEE d MMM', inYard)
}

function Problems({ r, range }: { r: Report; range: ReportRange }) {
  const total = r.jobsDone
  const parts = PRIORITIES.filter(([p]) => r.priority[p] > 0)
  return (
    <section aria-labelledby="problems-h" className={CARD}>
      <h2 id="problems-h" className="font-display text-lg font-semibold">
        Priority and problems
      </h2>
      {total > 0 ? (
        <>
          <div role="img" aria-label={`Jobs by priority: ${parts.map(([p, name]) => `${name} ${r.priority[p]}`).join(', ')}`} className="mt-3 flex h-7 gap-0.5 overflow-hidden rounded-sm">
            {parts.map(([p]) => (
              <span key={p} className={`flex min-w-6 items-center justify-center text-[13px] font-semibold text-ink ${PRIORITY_FILL[p]}`} style={{ flex: r.priority[p] }}>
                {r.priority[p]}
              </span>
            ))}
          </div>
          <ul className="mt-2.5 flex flex-wrap gap-x-3.5 gap-y-1.5 text-[13px]">
            {PRIORITIES.map(([p, name]) => (
              <li key={p} className="inline-flex items-center gap-1.5">
                <i className={`size-3 rounded-[3px] border border-ink/20 ${PRIORITY_FILL[p]}`} />
                {name}, {Math.round((r.priority[p] / total) * 100)}%
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="mt-3 text-sm text-ink-muted">No jobs finished yet.</p>
      )}
      <div className="mt-4 mb-1.5 flex gap-7">
        <p className="flex flex-col">
          <b className="font-display text-[30px] leading-[1.1] font-bold">{r.late}</b>
          <span className="text-[13px] text-ink-muted">finished late</span>
        </p>
        <p className="flex flex-col">
          <b className="flex items-center gap-1.5 font-display text-[30px] leading-[1.1] font-bold">
            <Flag aria-hidden className="size-5 text-alert" />
            {r.flagged}
          </b>
          <span className="text-[13px] text-ink-muted">flagged</span>
        </p>
      </div>
      {r.flags.length ? (
        <ul aria-label="Flagged jobs">
          {r.flags.map((t) => (
            <li key={t.id} className="border-t border-line py-2 text-sm">
              <div className="flex items-center gap-2.5">
                {t.rego ? <RegoPlate rego={t.rego} /> : <span className="font-semibold">{t.type}</span>}
                <span className="min-w-0 flex-1">{t.finishNote ?? 'Flagged'}</span>
                <span className="text-[13px] whitespace-nowrap text-ink-muted">{flagWhen(t, range)}</span>
              </div>
              <PhotoThumbs task={t} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No problems flagged.</p>
      )}
    </section>
  )
}

/**
 * Jobs between departments (Phase 36): for the days picked, how many jobs each sending department sent to each receiving one
 * (cancelled ones left out). Read from the store's departmentReport; its refusals are shown as it words them. A job still in the
 * Any groomer list has no receiving department yet.
 */
function DepartmentJobs() {
  const { store, now } = useApp()
  const me = useMe()
  const [from, setFrom] = useState(() => addDays(yardDate(now), -6))
  const [to, setTo] = useState(() => yardDate(now))
  const [counts, setCounts] = useState<DepartmentCount[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  useEffect(() => {
    if (!from || !to) return
    let current = true
    store
      .departmentReport(me.id, from, to)
      .then((c) => current && (setCounts(c), setProblem(null)))
      .catch((e: unknown) => current && (setCounts(null), setProblem(e instanceof Error ? e.message : 'Something went wrong. Try again.')))
    return () => {
      current = false
    }
  }, [store, me.id, from, to])
  const table = counts ? departmentTable(counts) : null
  const th = 'px-2 py-2.5 text-left font-semibold max-sm:px-1.5'
  const td = 'border-t border-line px-2 py-2.5 tabular-nums max-sm:px-1.5'
  const name = (t: keyof typeof DEPARTMENT_NAME | null, receiving = false) => (t ? DEPARTMENT_NAME[t] : receiving ? 'Any groomer' : 'No department')
  return (
    <section aria-labelledby="departments-h" className={CARD}>
      <h2 id="departments-h" className="font-display text-lg font-semibold">
        Jobs between departments
      </h2>
      <p className="mt-1 mb-3 text-[13px] text-ink-muted">Jobs sent on these days, by the department that sent them and the department that did or took them.</p>
      <div className="mb-3 flex flex-wrap gap-3">
        <label className="grid gap-1">
          <span className="label">From</span>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="grid gap-1">
          <span className="label">To</span>
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
      {table && !table.rows.length && <p className="text-sm text-ink-muted">No jobs were sent on these days.</p>}
      {table && table.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <caption className="sr-only">Jobs by sending department (rows) and receiving department (columns)</caption>
            <thead className="text-[12.5px] text-ink-muted">
              <tr>
                <th scope="col" className={th}>
                  Sent by
                </th>
                {table.columns.map((c) => (
                  <th key={c ?? 'none'} scope="col" className={th}>
                    {name(c, true)}
                  </th>
                ))}
                <th scope="col" className={th}>
                  All
                </th>
              </tr>
            </thead>
            <tbody>
              {table.rows.map((r) => (
                <tr key={r.sender ?? 'none'}>
                  <th scope="row" className={`${td} text-left font-semibold`}>
                    {name(r.sender)}
                  </th>
                  {r.cells.map((n, i) => (
                    <td key={i} className={td}>
                      {n}
                    </td>
                  ))}
                  <td className={`${td} font-semibold`}>{r.total}</td>
                </tr>
              ))}
              <tr>
                <th scope="row" className={`${td} text-left font-semibold`}>
                  All
                </th>
                {table.columnTotals.map((n, i) => (
                  <td key={i} className={`${td} font-semibold`}>
                    {n}
                  </td>
                ))}
                <td className={`${td} font-semibold`}>{table.total}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
