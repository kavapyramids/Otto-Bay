import { shownStatus } from '../domain/cars.ts'
import type { Car, Section, Slot, Task } from '../domain/types.ts'
import { slotLabel } from '../lib/slots.ts'
import { StatusTag } from './CarStatus.tsx'
import CarIcon from './CarIcon.tsx'
import { PLATE } from './TaskCard.tsx'

interface BayListProps {
  /** One yard's bays and sections (the sections give the headings and their order). */
  slots: Slot[]
  sections: Section[]
  cars: Car[]
  tasks: Task[]
  label: string
  picked: string | null
  onPick: (slot: Slot, car: Car | undefined) => void
}

/**
 * One yard as a list for phones: a heading per section, then its bays as full-width rows. Same picks and same
 * information as the drawn map (BayMap), without the sideways swipe. Bays with no section come last.
 */
export default function BayList({ slots, sections, cars, tasks, label, picked, onPick }: BayListProps) {
  const groups = [
    ...sections.map((s) => ({ key: s.id, name: s.name, bays: slots.filter((b) => b.sectionId === s.id) })),
    { key: 'other', name: 'Other bays', bays: slots.filter((b) => !sections.some((s) => s.id === b.sectionId)) },
  ].filter((g) => g.bays.length > 0)

  return (
    <div role="group" aria-label={label} className="space-y-4">
      {groups.map((g) => (
        <div key={g.key} className="space-y-1.5">
          <h3 className="font-display text-lg font-semibold">{g.name}</h3>
          <ul className="space-y-1.5">
            {g.bays.map((s, i) => {
              const car = cars.find((c) => c.yardId === s.yardId && c.slot === s.code)
              const isPicked = s.code === picked
              return (
                // Position too: a layout can repeat a code until it is fixed, as in the drawn map.
                <li key={`${s.code}:${i}`}>
                  <button
                    type="button"
                    data-bay
                    aria-pressed={isPicked}
                    onClick={() => onPick(s, car)}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-md border px-3 py-2 text-left ${isPicked ? 'border-brand bg-surface-alt ring-2 ring-brand' : 'border-line bg-surface hover:bg-surface-alt'}`}
                  >
                    <span className="min-w-0 space-y-1">
                      <span className="block font-semibold">{slotLabel(s.code)}</span>
                      {car && (
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <span className={PLATE}>{car.rego}</span>
                          <span className="inline-flex items-center gap-1.5 text-sm text-ink-muted">
                            <CarIcon car={car} size={20} decorative />
                            {car.colour} {car.make}
                          </span>
                        </span>
                      )}
                    </span>
                    {car ? <StatusTag status={shownStatus(car, tasks)} /> : <span className="text-sm text-ink-muted">Empty</span>}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      ))}
    </div>
  )
}
