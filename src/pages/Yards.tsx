import { CircleCheck } from 'lucide-react'
import CarIcon from '../components/CarIcon.tsx'
import PageHead from '../components/PageHead.tsx'
import { RegoPlate } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { readyCars } from '../domain/cars.ts'
import { carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'

/** The Map tab: the yard maps and the Ready cars. Every rego link in the app opens here (`/yards?car=GBA101`). */
export default function Yards() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHead title="Map" note="Where every car is parked, and which are ready." />
      <YardMap />
      <ReadyCars />
    </div>
  )
}

/** The cars the groomers have cleaned and that are ready to show or hand over. Each rego opens it on the map. */
function ReadyCars() {
  const { state } = useApp()
  const ready = readyCars(state.cars, state.tasks, state.yards)
  return (
    <section aria-labelledby="ready-heading" className="space-y-3">
      <h2 id="ready-heading" className="flex items-center gap-2 font-display text-xl font-semibold">
        <CircleCheck className="size-5 text-free" aria-hidden />
        Ready cars ({ready.length})
      </h2>
      {ready.length ? (
        <ul className="grid gap-2 sm:grid-cols-2">
          {ready.map((c) => (
            <li key={c.rego} className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2">
              <RegoPlate rego={c.rego} />
              <span className="inline-flex items-center gap-1.5 text-sm">
                <CarIcon car={c} size={20} decorative />
                {c.colour} {c.make}
              </span>
              <span className="text-sm text-ink-muted">{carPlace(c, state.yards, state.slots)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No cars ready yet.</p>
      )}
    </section>
  )
}
