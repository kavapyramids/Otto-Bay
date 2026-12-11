import type { Bucket, Series } from '../../domain/reports.ts'
import { f1, FONT, PANEL_SERIES_COLOUR, showLabel, topRound } from './chartKit.ts'

interface Props {
  buckets: Bucket[]
  series: Series[]
  phone: boolean
  /** The chart's accessible name, e.g. "Jobs finished per day, by groomer". */
  label: string
  /** What a column is, for the table: "Day" or "Hour". */
  unit: string
}

/** Gap between stacked segments, in the panel's colour (the dataviz 2px spacer). */
const GAP = 2
/** Below this many px per column the totals above the columns are left to the hover titles and the table. */
const TOTALS_FROM = 20

/**
 * The headline chart on the inverted panel: jobs finished per column (day or hour), one stacked segment per groomer,
 * the first series at the bottom. The total sits above each column; a hidden table gives every number to a screen reader.
 */
export default function StackedColumns({ buckets, series, phone, label, unit }: Props) {
  const W = phone ? 318 : 560
  const H = phone ? 190 : 220
  const top = 24
  const bottom = 30
  const base = H - bottom
  const max = Math.max(1, ...buckets.map((b) => b.total))
  const k = (base - top) / (max * 1.15)
  const slot = W / Math.max(1, buckets.length)
  const bw = f1(Math.min(24, slot * 0.6))
  const useShort = phone && buckets.length <= 7
  const name = (i: number) => series[i]?.name ?? ''

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="block h-auto w-full overflow-visible">
        <line x1="0" x2={W} y1={base + 0.5} y2={base + 0.5} stroke="var(--color-panel-inverse-line)" />
        {buckets.map((b, i) => {
          const x = f1(i * slot + (slot - bw) / 2)
          const title = `${b.label}: ${b.counts.map((c, s) => `${name(s)} ${c}`).join(', ')}`
          const drawn = b.counts.map((c, s) => ({ c, s })).filter(({ c }) => c > 0)
          let y = base
          const text = useShort ? b.short : b.label
          return (
            <g key={i}>
              {drawn.map(({ c, s }, j) => {
                const yBase = j === 0 ? y : y - GAP
                const yTop = f1(yBase - c * k)
                y = yTop
                const last = j === drawn.length - 1
                return (
                  <path key={s} d={last ? topRound(x, yTop, bw, yBase) : `M${x},${yBase}V${yTop}H${f1(x + bw)}V${yBase}Z`} fill={PANEL_SERIES_COLOUR[series[s].slot]}>
                    <title>{title}</title>
                  </path>
                )
              })}
              {b.total > 0 && slot >= TOTALS_FROM && (
                <text x={f1(x + bw / 2)} y={f1(y - 8)} textAnchor="middle" fontSize={FONT} fontWeight="600" fill="var(--color-panel-inverse-ink)">
                  {b.total}
                </text>
              )}
              {showLabel(i, buckets.length, slot, useShort ? 14 : 46) && (
                <text
                  x={f1(x + bw / 2)}
                  y={H - 9}
                  textAnchor="middle"
                  fontSize={FONT}
                  fontWeight={b.now ? 600 : 400}
                  fill={b.now ? 'var(--color-panel-inverse-ink)' : 'var(--color-panel-inverse-muted)'}
                >
                  {text}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <table className="sr-only">
        <caption>{label}</caption>
        <thead>
          <tr>
            <th scope="col">{unit}</th>
            {series.map((s) => (
              <th key={s.id} scope="col">
                {s.name}
              </th>
            ))}
            <th scope="col">Total</th>
          </tr>
        </thead>
        <tbody>
          {buckets.map((b, i) => (
            <tr key={i}>
              <th scope="row">{b.label}</th>
              {b.counts.map((c, s) => (
                <td key={s}>{c}</td>
              ))}
              <td>{b.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
