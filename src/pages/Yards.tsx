import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router'
import CarIcon from '../components/CarIcon.tsx'
import PageHead from '../components/PageHead.tsx'
import { StatusTag } from '../components/CarStatus.tsx'
import { PLATE } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { readyCars, shownStatus } from '../domain/cars.ts'
import { carPlace } from '../lib/slots.ts'
import type { Car } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** The Map tab: the yard maps and the Ready cars (under the map on a phone, beside it on a computer), then cars not in a yard. Every rego link in the app opens here (`/yards?car=GBA101`). */
export default function Yards() {
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHead title="Map" note="Where every car is parked, and which are ready." />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <YardMap />
        <CarLists />
      </div>
    </div>
  )
}

/** One car row that opens the car on the map: plate, where it is, its colour and make, and (`status`) its status. */
function CarRow({ car, status }: { car: Car; status?: boolean }) {
  const { state } = useApp()
  return (
    <li>
      <Link
        to={`/yards?${new URLSearchParams(car.yardId ? { yard: car.yardId, car: car.rego } : { car: car.rego })}`}
        replace
        preventScrollReset
        className="flex min-h-[52px] items-center gap-3 px-3 py-2 hover:bg-surface-alt"
      >
        {/* The plate drawn plainly: the whole row is already the link. */}
        <span className={PLATE}>{car.rego}</span>
        <span className="grid min-w-0 flex-1">
          <span className="truncate font-semibold">{carPlace(car, state.yards, state.slots)}</span>
          <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
            <CarIcon car={car} size={20} decorative />
            {car.colour} {car.make}
          </span>
          {status && <StatusTag status={shownStatus(car, state.tasks)} />}
        </span>
        <ChevronRight className="size-5 shrink-0 text-ink-muted" aria-hidden />
      </Link>
    </li>
  )
}

/** A labelled card of car rows ("Ready, 3 cars"); `empty` is the line shown when there are none. */
function CarList({ id, title, cars, empty, status }: { id: string; title: string; cars: Car[]; empty?: string; status?: boolean }) {
  if (!cars.length && !empty) return null
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="label">
        {title}, {cars.length} {cars.length === 1 ? 'car' : 'cars'}
      </h2>
      {cars.length ? (
        <ul className="divide-y divide-line rounded-md border border-line bg-surface">
          {cars.map((c) => (
            <CarRow key={c.rego} car={c} status={status} />
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">{empty}</p>
      )}
    </section>
  )
}

/** The one place the car lists live: Ready cars in a yard, then cars not in a yard (each car once). */
function CarLists() {
  const { state } = useApp()
  const parked = readyCars(state.cars, state.tasks, state.yards).filter((c) => c.yardId)
  const unparked = state.cars.filter((c) => c.yardId === null)
  return (
    <div className="space-y-6">
      <CarList id="ready-heading" title="Ready" cars={parked} empty="No cars ready yet." />
      {/* Ready rows are all Ready; a car not in a yard could be anything, so its status shows. */}
      <CarList id="unparked-heading" title="Not in a yard" cars={unparked} status />
    </div>
  )
}
