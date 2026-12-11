import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import CarIcon from '../components/CarIcon.tsx'
import PageHead from '../components/PageHead.tsx'
import { StatusTag } from '../components/CarStatus.tsx'
import { PLATE } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { segment } from '../components/buttons.ts'
import { carGroups, shownStatus, type CarSort } from '../domain/cars.ts'
import { carPlace } from '../lib/slots.ts'
import type { Car } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** By status or By location, per person per device, like a fold's open or closed. */
const SORT_KEY = 'gb-map-sort'

function readSort(person: string | undefined): CarSort {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SORT_KEY) ?? '{}')
    return saved && typeof saved === 'object' && (saved as Record<string, unknown>)[person ?? ''] === 'location' ? 'location' : 'status'
  } catch {
    return 'status'
  }
}

function saveSort(person: string | undefined, sort: CarSort): void {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(SORT_KEY) ?? '{}')
    localStorage.setItem(SORT_KEY, JSON.stringify({ ...(saved && typeof saved === 'object' ? saved : {}), [person ?? '']: sort }))
  } catch {
    // Private browsing or a full disk: the switch still works, it just forgets next time.
  }
}

/** The Map tab: the yard maps and every car (under the map on a phone, beside it on a computer), by status or by location. Every rego link in the app opens here (`/yards?car=GBA101`). */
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

/** A labelled card of car rows ("Ready, 3 cars"). */
function CarList({ id, title, cars, status }: { id: string; title: string; cars: Car[]; status?: boolean }) {
  return (
    <section aria-labelledby={id} className="space-y-2">
      <h2 id={id} className="label">
        {title}, {cars.length} {cars.length === 1 ? 'car' : 'cars'}
      </h2>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {cars.map((c) => (
          <CarRow key={c.rego} car={c} status={status} />
        ))}
      </ul>
    </section>
  )
}

/** The one place the car lists live: every car once, by status (Ready first) or by location (each yard, then Not in a yard). */
function CarLists() {
  const { state, me } = useApp()
  const [sort, setSort] = useState<CarSort>(() => readSort(me?.id))
  const choose = (next: CarSort) => {
    setSort(next)
    saveSort(me?.id, next)
  }
  const groups = carGroups(state.cars, state.tasks, state.yards, sort)
  return (
    <div className="space-y-4">
      <div role="group" aria-label="Sort the cars" className="grid grid-cols-2 overflow-hidden rounded-sm border border-line">
        {(['status', 'location'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={sort === s} onClick={() => choose(s)} className={`${segment(sort === s)} px-3 text-sm`}>
            {s === 'status' ? 'By status' : 'By location'}
          </button>
        ))}
      </div>
      {groups.length === 0 && <p className="text-sm text-ink-muted">No cars yet.</p>}
      {/* By location, each row shows its status; by status, the section already says it. */}
      {groups.map((g) => (
        <CarList key={g.id} id={`cars-${g.id}`} title={g.title} cars={g.cars} status={sort === 'location'} />
      ))}
    </div>
  )
}
