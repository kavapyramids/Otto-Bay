import { dayLine, type DayCounts } from '../lib/dayLine.ts'
import { SQUARE } from './TodayStrip.tsx'

/** A square per job: solid done, hatched on the go, outlined waiting (the same marks as Today so far on the office page). */
export default function YourDay(counts: DayCounts) {
  const squares = [
    ...Array.from({ length: counts.done }, () => 'done' as const),
    ...Array.from({ length: counts.onTheGo }, () => 'on_the_go' as const),
    ...Array.from({ length: counts.waiting }, () => 'waiting' as const),
  ]
  return (
    <div className="grid gap-2">
      {squares.length > 0 && (
        <span aria-hidden className="flex flex-wrap gap-1">
          {squares.map((s, i) => (
            <span key={i} className={`size-[22px] rounded-sm ${SQUARE[s]}`} />
          ))}
        </span>
      )}
      <p className="text-sm">{dayLine(counts)}</p>
    </div>
  )
}
