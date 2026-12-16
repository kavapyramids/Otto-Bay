import { Car as CarIcon, ChevronDown, MapPin, Search, X } from 'lucide-react'
import { useId, useState } from 'react'
import { Link } from 'react-router'
import { CarPlate } from '../components/CarPlate.tsx'
import { StatusMark, StatusTag } from '../components/CarStatus.tsx'
import PageHead from '../components/PageHead.tsx'
import YardMap from '../components/YardMap.tsx'
import { segment } from '../components/buttons.ts'
import { STATUS_LABEL, shownStatus, yardGlance, type ShownStatus } from '../domain/cars.ts'
import { isSearching, locationPanels, searchMatches, type Panel } from '../domain/mapPanels.ts'
import { findCars } from '../lib/search.ts'
import { useMedia } from '../lib/useMedia.ts'
import type { Car } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** Matches listed under the search box; the panels below show all of them. */
const PICK_LIMIT = 5
const n = (count: number) => `${count} ${count === 1 ? 'car' : 'cars'}`

/**
 * The Map tab (Phase 37): yard tabs and the map, Yard at a glance beside it (on a laptop), a search under the map, and one panel
 * per yard, then Not in a yard, across the bottom. A status picked in the key shows only those cars in the panels and fades the
 * others on the map; the search filters the panels as you type and rings its matches on the map. Every rego link in the app
 * opens here (`/yards?car=GBA101`).
 */
export default function Yards() {
  const { state } = useApp()
  const [only, setOnly] = useState<ShownStatus | null>(null)
  const [query, setQuery] = useState('')
  const matches = searchMatches(state.cars, query)
  const marked = new Set(matches.map((c) => c.rego))
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHead quiet title="Map" />
      <YardMap only={only} marked={marked}>
        <Glance only={only} onOnly={setOnly} />
        <SearchBox query={query} onQuery={setQuery} found={matches.length > 0} />
        <Panels only={only} query={query} found={matches.length > 0} />
      </YardMap>
    </div>
  )
}

/** One car line: plate, status icon (named by the status word), make and model, and its bay last. It opens the car on the map. */
function CarLine({ car, onOpen }: { car: Car; onOpen?: () => void }) {
  const { state } = useApp()
  return (
    <li>
      <Link
        to={`/yards?${new URLSearchParams(car.yardId ? { yard: car.yardId, car: car.rego } : { car: car.rego })}`}
        replace
        preventScrollReset
        onClick={onOpen}
        className="grid min-h-11 grid-cols-[7.5rem_auto_minmax(0,1fr)_auto] items-center justify-items-start gap-3 px-3 py-2 hover:bg-surface-alt"
      >
        <CarPlate car={car} />
        <StatusMark status={shownStatus(car, state.tasks)} />
        <span className="min-w-0 break-words">
          {car.make}
          {!car.yardId && car.awayNote && <span className="block text-sm text-ink-muted">Away: {car.awayNote}</span>}
        </span>
        <span className="font-mono text-sm font-semibold">{car.slot ?? 'None'}</span>
      </Link>
    </li>
  )
}

/**
 * "Yard at a glance" on a laptop: a bar per yard, then the key. The key is the status buttons with their counts (all the cars on the
 * board, whatever is picked) and All cars; on a phone it is the strip under the map (All cars first), on an iPad a wrapped row.
 */
function Glance({ only, onOnly }: { only: ShownStatus | null; onOnly: (s: ShownStatus | null) => void }) {
  const { state, me } = useApp()
  const wide = useMedia('(min-width: 640px)')
  const mouse = useMedia('(pointer: fine)')
  const g = yardGlance(state.cars, state.tasks, state.yards, state.slots)
  const all = (
    <button key="all" type="button" aria-pressed={only === null} aria-label={`All cars, ${n(state.cars.length)}`} onClick={() => onOnly(null)} className={keyButton(only === null)}>
      <span className="inline-flex items-center gap-1.5 text-sm font-semibold">
        <CarIcon className="size-4 shrink-0" aria-hidden />
        All cars
      </span>
      <span className="font-semibold tabular-nums">{state.cars.length}</span>
    </button>
  )
  const keys = g.statuses.map((s) => (
    <button key={s.status} type="button" aria-pressed={only === s.status} aria-label={`${STATUS_LABEL[s.status]}, ${n(s.count)}`} onClick={() => onOnly(only === s.status ? null : s.status)} className={keyButton(only === s.status)}>
      <StatusTag status={s.status} />
      <span className="font-semibold tabular-nums">{s.count}</span>
    </button>
  ))
  return (
    <section aria-labelledby="glance-heading" className="min-w-0 space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:rounded-md lg:border lg:border-line lg:bg-surface lg:p-4">
      <h2 id="glance-heading" className="font-display text-lg font-bold max-lg:hidden">
        Yard at a glance
      </h2>
      {g.yards.length > 0 && (
        <ul className="space-y-3 max-lg:hidden">
          {g.yards.map((y) => (
            <li key={y.id} className="space-y-1.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="font-semibold">{y.name}</span>
                <span className="text-ink-muted">{y.total === 0 ? 'No bays yet' : `${y.total - y.used} free of ${y.total}`}</span>
              </p>
              <span aria-hidden className="block h-2.5 overflow-hidden rounded-[2px] border border-line bg-surface-alt">
                <span className="block h-full bg-ink" style={{ width: `${y.total ? (100 * y.used) / y.total : 0}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
      {/* All cars is first only on a phone, where it is the way back from the strip's far end. */}
      <div role="group" aria-label="Show cars by status" className="flex gap-2 overflow-x-auto sm:flex-wrap sm:overflow-visible lg:flex-col lg:gap-1.5">
        {wide ? [...keys, all] : [all, ...keys]}
      </div>
      <p className="text-sm text-ink-muted">{mouse ? 'Click' : 'Tap'} a status to show those cars.</p>
      {me && (
        <p className="flex items-center gap-1.5 text-sm text-ink-muted">
          <MapPin className="size-4 shrink-0 text-brand-text" aria-hidden />
          Pin on a car: your job
        </p>
      )}
    </section>
  )
}

/** A status button: a boxed chip on a phone, a full-width row on a laptop; the picked one has the teal line. */
const keyButton = (picked: boolean) => `${segment(picked, true)} flex shrink-0 items-center gap-2 px-3 lg:w-full lg:justify-between`

/** The search box under the map. Matches are listed under it (a pick opens that car, in its yard); the panels filter as you type. */
function SearchBox({ query, onQuery, found }: { query: string; onQuery: (q: string) => void; found: boolean }) {
  const { state } = useApp()
  const id = useId()
  const picks = findCars(state.cars, query, PICK_LIMIT)
  return (
    <div className="space-y-2 lg:col-start-1 lg:row-start-2">
      <div className="relative">
        <label htmlFor={id} className="sr-only">
          Find a car by rego or stock number
        </label>
        <Search className="pointer-events-none absolute top-3 left-3 size-5 text-ink-muted" aria-hidden />
        <input id={id} type="search" value={query} autoComplete="off" placeholder="Rego or stock number" onChange={(e) => onQuery(e.target.value)} className="min-h-11 w-full pr-11 pl-10 [&::-webkit-search-cancel-button]:hidden" />
        {query && (
          <button type="button" aria-label="Clear the search" onClick={() => onQuery('')} className="absolute top-0 right-0 grid size-11 place-items-center text-ink-muted hover:text-ink">
            <X className="size-5" aria-hidden />
          </button>
        )}
      </div>
      {isSearching(query) && found && (
        <ul aria-label="Matching cars" className="divide-y divide-line rounded-md border border-line bg-surface">
          {picks.map((c) => (
            <CarLine key={c.rego} car={c} onOpen={() => onQuery('')} />
          ))}
        </ul>
      )}
    </div>
  )
}

/** One location panel per yard, then Not in a yard: three across on a laptop, two on an iPad (Not in a yard full width), stacked and folded on a phone. */
function Panels({ only, query, found }: { only: ShownStatus | null; query: string; found: boolean }) {
  const { state } = useApp()
  const laptop = useMedia('(min-width: 1024px)')
  const wide = useMedia('(min-width: 640px)')
  // Each panel's choice, kept as the ones that differ from how a panel starts: open on iPad and laptop, shut on a phone (open while a status or search is on, so its result shows).
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set())
  const startsOpen = wide || only !== null || isSearching(query)
  const flip = (id: string) => setFlipped((f) => new Set(f.has(id) ? [...f].filter((x) => x !== id) : [...f, id]))
  if (isSearching(query) && !found) {
    return (
      <p role="status" className="rounded-md border border-line bg-surface p-4 lg:col-span-2 lg:row-start-3">
        No car matches <b>{query.trim()}</b>.
      </p>
    )
  }
  return (
    <div className="grid items-start gap-3 sm:grid-cols-2 lg:col-span-2 lg:row-start-3 lg:grid-cols-3">
      {locationPanels(state.cars, state.tasks, state.yards, state.slots, only, query).map((p) => (
        <PanelBox key={p.id} p={p} laptop={laptop} open={laptop || startsOpen !== flipped.has(p.id)} onToggle={() => flip(p.id)} filtered={only !== null || isSearching(query)} />
      ))}
    </div>
  )
}

function PanelBox({ p, laptop, open, onToggle, filtered }: { p: Panel; laptop: boolean; open: boolean; onToggle: () => void; filtered: boolean }) {
  const id = useId()
  const away = p.id === 'none'
  const empty = !p.hasBays ? 'No bays yet. Add bays in Edit layout.' : filtered ? 'None.' : away ? 'No cars outside a yard.' : 'No cars.'
  return (
    <section aria-labelledby={`${id}-h`} className={`min-w-0 rounded-md border border-line bg-surface ${away ? 'sm:col-span-2 lg:col-span-1' : ''}`}>
      <h2 id={`${id}-h`} className="font-display text-base font-bold">
        {laptop ? (
          <span className="block px-3 py-3">
            {p.title}, {n(p.cars.length)}
          </span>
        ) : (
          <button type="button" aria-expanded={open} aria-controls={`${id}-rows`} onClick={onToggle} className="flex min-h-11 w-full items-center gap-2 px-3 py-2 text-left">
            <span className="min-w-0 flex-1">{p.free === null ? p.title : `${p.title}, ${p.free} free`}</span>{' '}
            <span className="text-sm font-normal text-ink-muted">{n(p.cars.length)}</span>
            <ChevronDown className={`size-5 shrink-0 text-ink-muted ${open ? 'rotate-180' : ''}`} aria-hidden />
          </button>
        )}
      </h2>
      {open && (
        <div id={`${id}-rows`} className="border-t border-line">
          {p.cars.length === 0 ? (
            <p className="px-3 py-3 text-sm text-ink-muted">{empty}</p>
          ) : (
            <ul className="divide-y divide-line">
              {p.cars.map((c) => (
                <CarLine key={c.rego} car={c} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}
