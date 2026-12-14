import { hourWords, type Report } from '../../domain/reports.ts'
import { bottomRound, f1, FONT, hoursLayout, INK, MUTED, showLabel, topRound } from './chartKit.ts'

interface Props {
  hours: Report['hours']
  phone: boolean
}

/**
 * "When work happens": jobs started per hour above the line (ink), jobs finished below it (ink-muted), with the
 * busiest of each written on its column. Each half is named at its side, so the two never rest on colour alone.
 */
export default function HoursChart({ hours, phone }: Props) {
  const W = phone ? 318 : 500
  const { H, half, mid, startedCaptionY, finishedCaptionY, countAbove, countBelow, axisY } = hoursLayout()
  const L = 4
  const R = 4
  const slot = (W - L - R) / Math.max(1, hours.length)
  const bw = f1(Math.min(16, slot * 0.6))
  const max = Math.max(1, ...hours.map((h) => Math.max(h.started, h.finished)))
  const k = half / max
  const topStarted = Math.max(...hours.map((h) => h.started))
  const topFinished = Math.max(...hours.map((h) => h.finished))

  return (
    <>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Jobs started and finished in each hour of the day" className="block h-auto w-full overflow-visible">
        <text x={L} y={startedCaptionY} fontSize={13} fontWeight="600" fontFamily="Outfit, sans-serif" fill={INK}>
          Started
        </text>
        <text x={L} y={finishedCaptionY} fontSize={13} fontWeight="600" fontFamily="Outfit, sans-serif" fill={MUTED}>
          Finished
        </text>
        {hours.map((h, i) => {
          const x = f1(L + i * slot + (slot - bw) / 2)
          const cx = f1(x + bw / 2)
          return (
            <g key={h.hour}>
              {h.started > 0 && (
                <path d={topRound(x, f1(mid - 1 - h.started * k), bw, mid - 1)} fill={INK}>
                  <title>{`${hourWords(h.hour)}: ${h.started} started`}</title>
                </path>
              )}
              {h.finished > 0 && (
                <path d={bottomRound(x, mid + 1, bw, f1(mid + 1 + h.finished * k))} fill={MUTED}>
                  <title>{`${hourWords(h.hour)}: ${h.finished} finished`}</title>
                </path>
              )}
              {h.started > 0 && h.started === topStarted && hours.findIndex((o) => o.started === topStarted) === i && (
                <text x={cx} y={f1(mid - 1 - h.started * k - countAbove)} textAnchor="middle" fontSize={FONT} fontWeight="600" fill={INK}>
                  {h.started}
                </text>
              )}
              {h.finished > 0 && h.finished === topFinished && hours.findIndex((o) => o.finished === topFinished) === i && (
                <text x={cx} y={f1(mid + 1 + h.finished * k + countBelow)} textAnchor="middle" fontSize={FONT} fontWeight="600" fill={INK}>
                  {h.finished}
                </text>
              )}
              {showLabel(i, hours.length, slot, 40) && (
                <text x={cx} y={axisY} textAnchor="middle" fontSize={FONT} fill={MUTED}>
                  {hourWords(h.hour)}
                </text>
              )}
            </g>
          )
        })}
        <line x1="0" x2={W} y1={mid} y2={mid} stroke={MUTED} />
      </svg>
      <table className="sr-only">
        <caption>Jobs started and finished in each hour</caption>
        <thead>
          <tr>
            <th scope="col">Hour</th>
            <th scope="col">Started</th>
            <th scope="col">Finished</th>
          </tr>
        </thead>
        <tbody>
          {hours.map((h) => (
            <tr key={h.hour}>
              <th scope="row">{hourWords(h.hour)}</th>
              <td>{h.started}</td>
              <td>{h.finished}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}
