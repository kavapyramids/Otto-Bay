import { format } from 'date-fns'
import { Flag } from 'lucide-react'
import { useState } from 'react'
import { Link, Navigate } from 'react-router'
import PhotoThumbs from '../components/PhotoThumbs.tsx'
import { can } from '../domain/permissions.ts'
import { buildReport, RANGE_LABELS, type Bar, type GroomerStat, type ReportRange } from '../domain/reports.ts'
import { useApp, useMe } from '../state.tsx'

const minLabel = (min: number | null) => (min === null ? 'No jobs yet' : `${min} min`)
/** Up to this many columns, every hour gets a label; beyond it, every third hour. */
const LABEL_EVERY_HOUR_UP_TO = 9
const hourLabel = (hour: number) => format(new Date(2026, 0, 1, hour), 'haaa')

/** Tracy and RJ's reports: how the groomer's day and week are going. All the maths is in src/domain/reports.ts. */
export default function Reports() {
  const { state, now } = useApp()
  const me = useMe()
  const [range, setRange] = useState<ReportRange>('today')
  if (!can(me, 'viewReports')) return <Navigate to="/office" replace />

  const r = buildReport(state.tasks, state.log, state.staff, range, now)
  const groomer = state.staff.find((s) => s.role === 'groomer')?.name ?? 'The groomer'
  const stats = [
    { label: 'Jobs done', value: String(r.jobsDone) },
    { label: 'Average wait', value: minLabel(r.avgWaitMin), note: 'From asking to Start' },
    { label: 'Average job', value: minLabel(r.avgJobMin), note: 'From Start to Finish' },
    { label: 'Finished late', value: String(r.late), note: 'After the Done by time', alert: r.late > 0 },
    { label: 'Flagged', value: String(r.flagged), alert: r.flagged > 0 },
    { label: 'Sorted it myself', value: String(r.sortedMyself), note: `When ${groomer} was busy` },
  ]

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="font-display text-[28px] leading-8 font-bold">Reports</h1>
        <div role="group" aria-label="Date range" className="flex gap-1 border-b border-line">
          {(Object.keys(RANGE_LABELS) as ReportRange[]).map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={key === range}
              onClick={() => setRange(key)}
              className={`-mb-px border-b-2 px-3 py-2 font-semibold ${key === range ? 'border-red text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
            >
              {RANGE_LABELS[key]}
            </button>
          ))}
        </div>
      </div>

      <section aria-label="Headline numbers">
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">
          {stats.map((s) => (
            <div key={s.label} className="rounded-md border border-line bg-surface p-4">
              <dt className="label">{s.label}</dt>
              <dd className={`mt-1 font-display text-[28px] leading-8 font-bold ${s.alert ? 'text-red-text' : ''}`}>{s.value}</dd>
              {s.note && <dd className="mt-1 text-sm text-ink-muted">{s.note}</dd>}
            </div>
          ))}
        </dl>
      </section>

      {r.jobsDone === 0 ? (
        <p className="rounded-md border border-line bg-surface p-4 text-ink-muted">No jobs finished {range === 'today' ? 'yet today' : 'in this range'}.</p>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <BarList title="Jobs by type" bars={r.byType} />
          <BarList title="Jobs by who asked" bars={r.byAsker} />
          <HourChart hours={r.byHour} />
          <GroomerTable rows={r.byGroomer} />
        </div>
      )}

      <section aria-labelledby="flags-heading" className="space-y-3">
        <h2 id="flags-heading" className="label">
          Flags ({r.flags.length})
        </h2>
        {r.flags.length ? (
          <ul className="space-y-3">
            {r.flags.map((t) => (
              <li key={t.id} className="rounded-md border border-line bg-surface p-3">
                <p className="flex flex-wrap items-center gap-2">
                  <Flag className="size-4 text-red-text" aria-hidden />
                  <span className="font-display text-lg font-bold">{t.type}</span>
                  {t.rego && (
                    <Link
                      to={`/office?car=${encodeURIComponent(t.rego)}`}
                      className="rounded-sm border border-ink px-1.5 font-mono font-semibold uppercase hover:bg-ink hover:text-surface"
                      title="Show on the yard map"
                    >
                      {t.rego}
                    </Link>
                  )}
                  <span className="text-sm text-ink-muted">{format(new Date(t.finishedAt!), 'EEE d MMM, h:mm aaa')}</span>
                </p>
                {t.finishNote && <p className="mt-2 border-l-2 border-line pl-2 text-sm">“{t.finishNote}”</p>}
                <PhotoThumbs task={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-ink-muted">No problems flagged.</p>
        )}
      </section>
    </div>
  )
}

/** Horizontal bars, longest first. The count is always written next to the bar. */
function BarList({ title, bars }: { title: string; bars: Bar[] }) {
  const max = Math.max(...bars.map((b) => b.count))
  return (
    <section aria-label={title} className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 className="label">{title}</h2>
      <ul className="space-y-2">
        {bars.map((b) => (
          <li key={b.label} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_2rem] items-center gap-2 text-sm">
            <span className="truncate" title={b.label}>
              {b.label}
            </span>
            <span className="h-3 rounded-sm bg-surface-alt">
              <span className="block h-full rounded-sm bg-red" style={{ width: `${(b.count / max) * 100}%` }} />
            </span>
            <span className="text-right font-mono">{b.count}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Phase 8: jobs done and average job time for each groomer (Any groomer for jobs nobody was named on). */
function GroomerTable({ rows }: { rows: GroomerStat[] }) {
  return (
    <section aria-label="By groomer" className="space-y-3 rounded-md border border-line bg-surface p-4 lg:col-span-3">
      <h2 className="label">By groomer</h2>
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-ink-muted">
            <th scope="col" className="py-1 font-semibold">
              Groomer
            </th>
            <th scope="col" className="py-1 text-right font-semibold">
              Jobs done
            </th>
            <th scope="col" className="py-1 text-right font-semibold">
              Average job
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((g) => (
            <tr key={g.label} className="border-t border-line">
              <th scope="row" className="py-1 font-normal">
                {g.label}
              </th>
              <td className="py-1 text-right font-mono">{g.jobsDone}</td>
              <td className="py-1 text-right font-mono">{minLabel(g.avgJobMin)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}

/** Columns per hour the jobs were asked for, so the rush shows up. */
function HourChart({ hours }: { hours: { hour: number; count: number }[] }) {
  const max = Math.max(...hours.map((h) => h.count))
  return (
    <section aria-label="Jobs by hour of the day" className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 className="label">Jobs by hour asked</h2>
      <ol className="flex h-40 items-end gap-1">
        {hours.map((h) => (
          <li key={h.hour} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-1" aria-label={`${hourLabel(h.hour)}: ${h.count}`}>
            <span className="font-mono text-xs">{h.count || ''}</span>
            <span className="w-full rounded-sm bg-red" style={{ height: `${(h.count / max) * 75}%` }} />
            {/* Crowded charts label every third hour; every column still has its hour in its accessible name. */}
            <span className="text-xs text-ink-muted" aria-hidden>
              {hours.length <= LABEL_EVERY_HOUR_UP_TO || h.hour % 3 === 0 ? hourLabel(h.hour) : ' '}
            </span>
          </li>
        ))}
      </ol>
    </section>
  )
}
