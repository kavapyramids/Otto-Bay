import { tableStatus } from '../domain/carsTable.ts'
import type { CarColumn } from '../domain/carsTable.ts'
import { BODY_TYPE_LABEL } from '../domain/bodyType.ts'
import { changedText, notesParts, whereText } from '../domain/carsPage.ts'
import type { Car, Slot, Task, Yard } from '../domain/types.ts'
import { CarPlate, ColourName, FlagTag } from './CarPlate.tsx'
import { StatusTag } from './CarStatus.tsx'

/** What every cell needs besides the car: the jobs (Being groomed), the yards and bays (Where) and the car's newest note. */
export interface CellData {
  tasks: Task[]
  yards: Yard[]
  slots: Slot[]
  note: string | undefined
}

const BLANK = (
  <>
    <span aria-hidden className="text-ink-muted">
      -
    </span>
    <span className="sr-only">None</span>
  </>
)

/** The Notes column: the Sold or Unavailable tags, the sold line and the newest note, each on one line. `wrap` lets the lines run on (phone cards). */
function NotesCell({ car, note, wrap }: { car: Car; note: string | undefined; wrap: boolean }) {
  const p = notesParts(car, note)
  if (!p.tags.length && !p.soldLine && !p.note) return BLANK
  const line = `text-[13px] text-ink-muted ${wrap ? '' : 'max-w-[170px] truncate'}`
  return (
    <span className="grid min-w-0 gap-[3px]">
      {p.tags.length > 0 && (
        <span className="flex flex-wrap items-center gap-2">
          {p.tags.map((t) => (
            <FlagTag key={t} flag={t} />
          ))}
        </span>
      )}
      {p.soldLine && <span className={line}>{p.soldLine}</span>}
      {p.note && (
        <span className={line} title={p.note}>
          {p.note}
        </span>
      )}
    </span>
  )
}

/** One car's value for one column. Used by the table (laptop) and the cards (phone), so they never disagree. */
export function CarCell({ car, column, data, wrap = false }: { car: Car; column: CarColumn; data: CellData; wrap?: boolean }) {
  switch (column) {
    case 'rego':
      return <CarPlate car={car} />
    case 'stock': {
      const stock = car.registered === false ? car.rego : car.stockNo
      return stock ? <span className="font-mono">{stock}</span> : BLANK
    }
    case 'colour':
      return <ColourName colour={car.colour} />
    case 'model':
      return <>{car.make}</>
    case 'body':
      return car.bodyType ? <>{BODY_TYPE_LABEL[car.bodyType]}</> : BLANK
    case 'status':
      return <StatusTag status={tableStatus(car, data.tasks)} />
    case 'notes':
      return <NotesCell car={car} note={data.note} wrap={wrap} />
    case 'photo':
      // The preview comes with the Cars page screens (Phase 38, slice 2b).
      return BLANK
    case 'where':
      return <>{whereText(car, data.yards, data.slots)}</>
    case 'changed':
      return car.changedAt ? <span className="text-[13px] text-ink-muted">{changedText(car.changedAt)}</span> : BLANK
  }
}
