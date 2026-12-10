import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import CarIcon from '../components/CarIcon.tsx'
import PageHead from '../components/PageHead.tsx'
import { PLATE } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { readyCars } from '../domain/cars.ts'
import { carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'

/** The Map tab: the yard maps and the Ready cars (under the map on a phone, beside it on a computer). Every rego link in the app opens here (`/yards?car=GBA101`). */
export default function Yards() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHead title="Map" note="Where every car is parked, and which are ready." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <YardMap />
        <ReadyCars />
      </div>
    </div>
  )
}

/** The cars the groomers have cleaned and that are ready to show or hand over. Each row opens the car on the map. */
function ReadyCars() {
  const { state } = useApp()
  const ready = readyCars(state.cars, state.tasks, state.yards)
  return (
    <section aria-labelledby="ready-heading" className="space-y-2">
      <h2 id="ready-heading" className="label">
        Ready, {ready.length} {ready.length === 1 ? 'car' : 'cars'}
      </h2>
      {ready.length ? (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {ready.map((c) => (
            <li key={c.rego}>
              <Link
                to={`/yards?${new URLSearchParams(c.yardId ? { yard: c.yardId, car: c.rego } : { car: c.rego })}`}
                replace
                preventScrollReset
                className="flex min-h-[52px] items-center gap-3 px-3 py-2 hover:bg-surface-alt"
              >
                {/* The plate drawn plainly: the whole row is already the link. */}
                <span className={PLATE}>{c.rego}</span>
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-semibold">{carPlace(c, state.yards, state.slots)}</span>
                  <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
                    <CarIcon car={c} size={20} decorative />
                    {c.colour} {c.make}
                  </span>
                </span>
                <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No cars ready yet.</p>
      )}
    </section>
  )
}
