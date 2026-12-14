import type { Bucket } from '../../domain/reports.ts'
import { f1, FONT, INK, LINE, MUTED, niceTop, showLabel, SURFACE } from './chartKit.ts'

interface Props {
  buckets: Bucket[]
  phone: boolean
  /** What a column is, for the table: "Day" or "Hour". */
  unit: string
}

/** Two lines closer than this (px) at their ends get their names pushed apart. */
const LABEL_GAP = 15

/** The points of one line, split where a column has no jobs, so a quiet day is a gap and never a zero. */
function runs(values: (number | null)[]): number[][] {
  const out: number[][] = []
  let run: number[] = []
  values.forEach((v, i) => {
    if (v === null) {
      if (run.length) out.push(run)
      run = []
    } else run.push(i)
  })
  if (run.length) out.push(run)
  return out
}

/**
 * "How long a groom takes": the average job (Start to Finish) and the average wait (asking to Start) per column, in
 * minutes, with each line named at its end. Job is ink, wait is ink-muted, as the Office job chart.
 */
export default function LinesChart({ buckets, phone, unit }: Props) {
  const W = phone ? 318 : 520
  const H = 230
  const L = 34
  const R = phone ? 84 : 96
  const T = 12
  const B = 28
  const pw = W - L - R
  const ph = H - T - B
  const n = buckets.length
  const values = buckets.flatMap((b) => [b.avgJobMin ?? 0, b.avgWaitMin ?? 0])
  const yMax = niceTop(Math.max(...values), 10)
  const x = (i: number) => f1(L + (n > 1 ? (pw * i) / (n - 1) : pw / 2))
  const y = (v: number) => f1(T + ph - (v / yMax) * ph)
  const ticks = Array.from({ length: Math.floor(yMax / 10) + 1 }, (_, i) => i * 10).filter((v) => yMax <= 60 || v % 20 === 0)
  const lines = [
    { name: 'Job', values: buckets.map((b) => b.avgJobMin), colour: INK },
    { name: 'Wait', values: buckets.map((b) => b.avgWaitMin), colour: MUTED },
  ]
  // End labels sit at each line's last point; pull them apart if they would overlap.
  const ends = lines.map((l) => {
    const i = l.values.findLastIndex((v) => v !== null)
    return i < 0 ? null : { i, v: l.values[i]!, y: y(l.values[i]!) + 4 }
  })
  if (ends[0] && ends[1] && Math.abs(ends[0].y - ends[1].y) < LABEL_GAP) {
    const mid = (ends[0].y + ends[1].y) / 2
    const jobAbove = ends[0].y <= ends[1].y
    ends[0].y = f1(mid + (jobAbove ? -LABEL_GAP / 2 : LABEL_GAP / 2))
    ends[1].y = f1(mid + (jobAbove ? LABEL_GAP / 2 : -LABEL_GAP / 2))
  }
  const room = n > 1 ? pw / (n - 1) : pw
  const useShort = phone && n <= 7

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Average job and average wait each ${unit.toLowerCase()}, in minutes`} className="block h-auto w-full overflow-visible">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={L + pw} y1={y(v) + 0.5} y2={y(v) + 0.5} stroke={LINE} />
            <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={FONT} fill={MUTED}>
              {v}
            </text>
          </g>
        ))}
        {lines.map((l, li) => (
          <g key={l.name}>
            {runs(l.values).map((run) => (
              <polyline key={run[0]} points={run.map((i) => `${x(i)},${y(l.values[i]!)}`).join(' ')} fill="none" stroke={l.colour} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            ))}
            {l.values.map((v, i) =>
              v === null ? null : (
                <circle key={i} cx={x(i)} cy={y(v)} r="4" fill={l.colour} stroke={SURFACE} strokeWidth="2">
                  <title>{`${buckets[i].label}: ${l.name.toLowerCase()} ${v} min`}</title>
                </circle>
              ),
            )}
            {ends[li] && (
              <text x={x(ends[li].i) + 12} y={ends[li].y} fontSize={13} fontWeight="600" fill={l.colour}>
                {`${l.name} ${ends[li].v} min`}
              </text>
            )}
          </g>
        ))}
        {buckets.map((b, i) =>
          showLabel(i, n, room, useShort ? 14 : 46) ? (
            <text key={i} x={x(i)} y={H - 8} textAnchor="middle" fontSize={FONT} fontWeight={b.now ? 600 : 400} fill={b.now ? INK : MUTED}>
              {useShort ? b.short : b.label}
            </text>
          ) : null,
        )}
      </svg>
      <table className="sr-only">
        <caption>Average job and average wait, in minutes</caption>
        <thead>
          <tr>
            <th scope="col">{unit}</th>
            <th scope="col">Average job</th>
            <th scope="col">Average wait</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((b, i) => (
            <tr key={i}>
              <th scope="row">{b.label}</th>
              <td>{b.avgJobMin === null ? 'No jobs' : `${b.avgJobMin} min`}</td>
              <td>{b.avgWaitMin === null ? 'No jobs' : `${b.avgWaitMin} min`}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
