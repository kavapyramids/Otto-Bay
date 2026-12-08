import { Search } from 'lucide-react'
import { useEffect, useRef, useState, type FocusEvent } from 'react'
import { Link } from 'react-router'
import { shownStatus } from '../domain/cars.ts'
import { can } from '../domain/permissions.ts'
import type { Staff } from '../domain/types.ts'
import { carPlace } from '../lib/slots.ts'
import { findCars, openJob, tidyRego } from '../lib/search.ts'
import { useApp } from '../state.tsx'
import CarIcon from './CarIcon.tsx'
import { StatusTag } from './CarStatus.tsx'

const MAX_REGO = 8
const JOB_STATE = { queued: 'queued', in_progress: 'in progress' } as const

/**
 * The header's "Find a rego" box, for everyone. Searches the cars already loaded, so it works offline.
 * A result opens that yard's map with the car picked (the same ?yard=&car= links the task cards use).
 */
export default function RegoSearch({ me }: { me: Staff }) {
  const { state, now } = useApp()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const q = tidyRego(query)
  const results = findCars(state.cars, query)
  const done = () => {
    setQuery('')
    setOpen(false)
  }
  const box = useRef<HTMLDivElement>(null)
  // Tabbing away closes it. A blur with no related target is iOS Safari not focusing a tapped link, so the pointer rule below handles that one.
  const leave = (e: FocusEvent<HTMLDivElement>) => {
    if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false)
  }
  // A tap or click outside closes it.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [open])

  return (
    // The header sizes it: a full-width row on a phone, a fixed-width box on a laptop.
    <div ref={box} role="search" className="relative w-full" onBlur={leave}>
      <label htmlFor="rego-search" className="sr-only">
        Search the yards
      </label>
      <Search className="pointer-events-none absolute top-2.5 left-2 size-4 text-ink-muted" aria-hidden />
      <input
        id="rego-search"
        type="search"
        value={query}
        autoComplete="off"
        placeholder="Find a rego"
        onChange={(e) => {
          setQuery(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(e) => e.key === 'Escape' && done()}
        className="w-full pl-8 font-mono uppercase placeholder:font-sans placeholder:normal-case"
      />
      {open && q && (
        <div className="absolute inset-x-0 z-40 mt-1 max-h-[70vh] overflow-y-auto rounded-md border border-line bg-surface p-1 shadow-lg">
          {results.length ? (
            <ul aria-label="Matching cars">
              {results.map((car) => {
                const job = openJob(state.tasks, car.rego, now)
                const search = car.yardId ? `?yard=${car.yardId}&car=${car.rego}` : `?car=${car.rego}`
                return (
                  <li key={car.rego} className="flex items-start gap-1">
                    <Link to={`/yards${search}`} onClick={done} className="block flex-1 rounded-sm p-2 hover:bg-surface-alt focus-visible:bg-surface-alt">
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="rounded-sm border border-ink px-1.5 font-mono font-semibold">{car.rego}</span>
                        <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
                          <CarIcon car={car} size={20} decorative />
                          {car.colour} {car.make}
                        </span>
                      </span>
                      <span className="mt-1 block text-sm">{carPlace(car, state.yards, state.slots)}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-3">
                        <StatusTag status={shownStatus(car, state.tasks)} />
                        {job && (
                          <span className="text-sm text-ink-muted">
                            {job.type}, {JOB_STATE[job.status as keyof typeof JOB_STATE]}
                          </span>
                        )}
                      </span>
                    </Link>
                    <Link to={`/history?rego=${car.rego}`} onClick={done} className="shrink-0 rounded-sm p-2 text-sm font-semibold underline hover:bg-surface-alt">
                      History
                    </Link>
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="space-y-2 p-2 text-sm">
              <p>No car with that rego in the yards.</p>
              {can(me, 'createTask') && q.length <= MAX_REGO && (
                <Link to={`/office?rego=${q}`} onClick={done} className="font-semibold underline hover:text-brand-text">
                  Send a job for {q} anyway
                </Link>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
