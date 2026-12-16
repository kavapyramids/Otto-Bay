import { tableStatus } from '../domain/carsTable.ts'
import type { CarColumn } from '../domain/carsTable.ts'
import { BODY_TYPE_LABEL } from '../domain/bodyType.ts'
import { latestWords, type CarLatest } from '../domain/carNotes.ts'
import { changedText, notesParts, whereText } from '../domain/carsPage.ts'
import type { Car, Slot, Task, Yard } from '../domain/types.ts'
import { AlreadyGroomedButton } from './AlreadyGroomed.tsx'
import { PhotoCell } from './CarPhotos.tsx'
import { CarPlate, ColourName, FlagTag } from './CarPlate.tsx'
import { StatusTag } from './CarStatus.tsx'

/** What every cell needs besides the car: the jobs (Being groomed), the yards and bays (Where), the car's newest note and photo, and what a tap on its photo or Already groomed does. */
export interface CellData {
  tasks: Task[]
  yards: Yard[]
  slots: Slot[]
  latest: CarLatest | undefined
  /** Already groomed is offered on this car (managers, a car that still needs its groom). */
  offerGroomed: boolean
  onPhotos: (from: HTMLElement) => void
  onGroomed: (from: HTMLElement) => void
}

const BLANK = (
  <>
    <span aria-hidden className="text-ink-muted">
      -
    </span>
    <span className="sr-only">None</span>
  </>
)

/** The Notes column: the Sold or Unavailable tags, the sold line and the newest note of any kind with where it came from, each on one line. `wrap` lets the lines run on (phone cards). */
function NotesCell({ car, latest, wrap }: { car: Car; latest: CarLatest | undefined; wrap: boolean }) {
  const p = notesParts(car, latest?.body ?? undefined)
  const from = p.note && latest ? latestWords(latest) : null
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
      {from && <span className={line}>{from}</span>}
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
      return (
        <span className="grid justify-items-start gap-1">
          <StatusTag status={tableStatus(car, data.tasks)} />
          {data.offerGroomed && <AlreadyGroomedButton car={car} onAsk={data.onGroomed} />}
        </span>
      )
    case 'notes':
      return <NotesCell car={car} latest={data.latest} wrap={wrap} />
    case 'photo':
      return <PhotoCell car={car} latest={data.latest} onOpen={data.onPhotos} />
    case 'where':
      return <>{whereText(car, data.yards, data.slots)}</>
    case 'changed':
      return car.changedAt ? <span className="text-[13px] text-ink-muted">{changedText(car.changedAt)}</span> : BLANK
  }
}
