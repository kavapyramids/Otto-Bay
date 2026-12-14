import { ChevronRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import CarIcon from '../components/CarIcon.tsx'
import Drawer from '../components/Drawer.tsx'
import PageHead from '../components/PageHead.tsx'
import { StatusBar, StatusTag } from '../components/CarStatus.tsx'
import { PLATE } from '../components/TaskCard.tsx'
import YardMap from '../components/YardMap.tsx'
import { segment } from '../components/buttons.ts'
import { carGroups, shownStatus, STATUS_LABEL, yardGlance, type CarSort, type ShownStatus } from '../domain/cars.ts'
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
      <PageHead quiet title="Map" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <YardMap />
        <CarLists />
      </div>
    </div>
  )
}

/** One car row that opens the car on the map: plate, where it is, its colour and make, and (`status`) its status. */
function CarRow({ car, status, onOpen }: { car: Car; status?: boolean; onOpen?: () => void }) {
  const { state } = useApp()
  return (
    <li>
      <Link
        to={`/yards?${new URLSearchParams(car.yardId ? { yard: car.yardId, car: car.rego } : { car: car.rego })}`}
        replace
        preventScrollReset
        onClick={onOpen}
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

/**
 * "Yard at a glance" (Phase 32), at the top of the panel: a thin bar per yard of bays used out of all its bays, then
 * every car split by status in one bar, with a legend naming each status and its count, and the cars not in a yard.
 * Counted by yardGlance, with the same rules as the lists below and the line above the map. Every bar has its numbers
 * written beside it, so nothing is told by colour alone.
 */
function YardAtAGlance() {
  const { state } = useApp()
  // The status whose cars the pop-up lists (a tap on its legend entry or its part of the bar), or closed.
  const [open, setOpen] = useState<ShownStatus | null>(null)
  // The status the pop-up was closed from (not by opening a car): once it is closed, focus goes back to that legend entry.
  const closedFrom = useRef<ShownStatus | null>(null)
  useEffect(() => {
    if (open !== null || !closedFrom.current) return
    document.getElementById(`glance-${closedFrom.current}`)?.focus()
    closedFrom.current = null
  }, [open])
  const g = yardGlance(state.cars, state.tasks, state.yards, state.slots)
  if (g.yards.length === 0 && g.cars === 0) return null
  const cars = open ? (carGroups(state.cars, state.tasks, state.yards, 'status').find((x) => x.id === open)?.cars ?? []) : []
  // Its cars all went away while it was open: close it rather than show an empty list (set during render, like Calendar's vanished job).
  if (open && cars.length === 0) setOpen(null)
  const n = (count: number) => `${count} ${count === 1 ? 'car' : 'cars'}`
  return (
    <section aria-labelledby="glance-heading" className="space-y-3 rounded-md border border-line bg-surface p-4">
      <h2 id="glance-heading" className="font-display text-lg font-bold">
        Yard at a glance
      </h2>
      {g.yards.length > 0 && (
        <ul className="space-y-3">
          {g.yards.map((y) => (
            <li key={y.id} className="space-y-1.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold">{y.name}</span>
                <span className="text-ink-muted">{y.total === 0 ? 'No bays yet' : `${y.used} of ${y.total} bays used, ${y.total - y.used} free`}</span>
              </p>
              <span aria-hidden className="block h-2.5 overflow-hidden rounded-[2px] border border-line bg-surface-alt">
                <span className="block h-full bg-ink" style={{ width: `${y.total ? (100 * y.used) / y.total : 0}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {g.cars > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">
            {g.cars} {g.cars === 1 ? 'car' : 'cars'} by status
          </h3>
          <StatusBar parts={g.statuses} onPick={setOpen} />
          <ul aria-label="Cars by status" className="flex flex-wrap gap-x-1 gap-y-1">
            {g.statuses.map((s) => (
              <li key={s.status}>
                <button
                  type="button"
                  id={`glance-${s.status}`}
                  aria-label={`${STATUS_LABEL[s.status]}, ${n(s.count)}, show list`}
                  onClick={() => setOpen(s.status)}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-sm px-2 hover:bg-surface-alt"
                >
                  <StatusTag status={s.status} />
                  <span className="text-sm font-semibold tabular-nums">{s.count}</span>
                </button>
              </li>
            ))}
          </ul>
          {g.away > 0 && <p className="text-sm text-ink-muted">{g.away} not in a yard</p>}
        </div>
      )}
      {/* The cars with that status, the same rows (and order) as its list By status. A row opens the car on the map, so the pop-up
          steps aside; closing it any other way puts focus back on the status's legend entry. */}
      {open && (
        <Drawer
          look="popup"
          labelledBy="status-cars-title"
          onClose={() => {
            closedFrom.current = open
            setOpen(null)
          }}
        >
          <h2 id="status-cars-title" className="pr-12 font-display text-lg font-bold">
            {STATUS_LABEL[open]}, {n(cars.length)}
          </h2>
          <ul aria-label={`${STATUS_LABEL[open]} cars`} className="mt-3 divide-y divide-line rounded-md border border-line bg-surface">
            {cars.map((c) => (
              <CarRow key={c.rego} car={c} onOpen={() => setOpen(null)} />
            ))}
          </ul>
        </Drawer>
      )}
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
      <YardAtAGlance />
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
