import { ChevronDown } from 'lucide-react'
import type { MouseEvent } from 'react'
import { COLUMN_LABEL, canSortBy, tableStatus, type CarColumn, type CarSort } from '../domain/carsTable.ts'
import type { Car } from '../domain/types.ts'
import { AlreadyGroomedButton } from './AlreadyGroomed.tsx'
import { CarCell, type CellData } from './CarsCells.tsx'
import { CarPlate } from './CarPlate.tsx'
import { StatusTag } from './CarStatus.tsx'

interface ListProps {
  cars: Car[]
  columns: CarColumn[]
  /** Everything a cell needs for one car (the jobs, the yards and bays, and that car's newest note). */
  dataFor: (car: Car) => CellData
  onOpen: (car: Car, from?: HTMLElement | null) => void
}

const gone = (car: Car) => !!car.pickedUpAt

interface TableProps extends ListProps {
  sort: CarSort | null
  onSort: (column: CarColumn) => void
  /** A right-click on a heading: open the column chooser from there. */
  onHeadingMenu: (from: HTMLElement) => void
}

/**
 * The laptop's Cars table: a real table, headings that are buttons (click to sort, again to reverse; arrow down is A to Z),
 * and rows that open the car on Enter or a click. Cars picked up are greyed.
 */
export function CarsTable({ cars, columns, dataFor, onOpen, sort, onSort, onHeadingMenu }: TableProps) {
  const menu = (e: MouseEvent<HTMLElement>) => {
    e.preventDefault()
    onHeadingMenu((e.target as HTMLElement).closest<HTMLElement>('button') ?? e.currentTarget)
  }
  return (
    <div className="overflow-x-auto rounded-md border border-line bg-surface">
      <table className="w-full border-collapse text-sm">
        <caption className="sr-only">Cars</caption>
        <thead>
          <tr onContextMenu={menu}>
            {columns.map((c) => {
              const on = sort?.column === c
              return (
                <th key={c} scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className="border-b border-line px-2 py-2 text-left whitespace-nowrap">
                  {canSortBy(c) ? (
                    <button
                      type="button"
                      onClick={() => onSort(c)}
                      className={`inline-flex min-h-7 items-center gap-1 text-[13px] font-semibold hover:text-ink ${on ? 'text-ink' : 'text-ink-muted'}`}
                    >
                      {COLUMN_LABEL[c]}
                      {on && <ChevronDown className={`size-3.5 ${sort.dir === 'desc' ? 'rotate-180' : ''}`} aria-hidden />}
                    </button>
                  ) : (
                    <span className="text-[13px] font-semibold text-ink-muted">{COLUMN_LABEL[c]}</span>
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {cars.map((car) => {
            const data = dataFor(car)
            return (
              <tr
                key={car.rego}
                tabIndex={0}
                onClick={(e) => onOpen(car, e.currentTarget)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(car, e.currentTarget)
                }}
                className={`cursor-pointer border-b border-line last:border-b-0 hover:bg-surface-alt focus-visible:-outline-offset-2 ${gone(car) ? 'text-ink-muted' : ''}`}
              >
                {columns.map((c) => (
                  <td key={c} className={`px-2 py-2.5 align-middle ${c === 'where' ? 'min-w-[110px]' : c === 'changed' ? '' : 'whitespace-nowrap'}`}>
                    <CarCell car={car} column={c} data={data} />
                  </td>
                ))}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}

/**
 * The phone's Cars list: one card per car. The plate and status sit on the top line of the button that opens the car; the other chosen columns
 * follow as "Label: value". The photo and Already groomed are beside it, not inside it, so no button holds another.
 */
export function CarsCards({ cars, columns, dataFor, onOpen }: ListProps) {
  const hasPlate = columns.includes('rego') || columns.includes('stock')
  const hasStatus = columns.includes('status')
  const lines = columns.filter((c) => c !== 'rego' && c !== 'status' && c !== 'stock' && c !== 'photo')
  return (
    <ul className="grid gap-2">
      {cars.map((car) => {
        const data = dataFor(car)
        const stock = columns.includes('stock') && car.registered !== false && car.stockNo
        const extras = (columns.includes('photo') && data.latest?.photoCount) || data.offerGroomed
        return (
          <li key={car.rego} className={`rounded-md border border-line ${gone(car) ? 'bg-surface-alt text-ink-muted' : 'bg-surface text-ink'}`}>
            <button type="button" onClick={(e) => onOpen(car, e.currentTarget)} className="grid w-full gap-1.5 rounded-md p-3 text-left">
              {(hasPlate || hasStatus) && (
                <span className="flex flex-wrap items-center justify-between gap-2">
                  {hasPlate ? <CarPlate car={car} /> : <span />}
                  {hasStatus && <StatusTag status={tableStatus(car, data.tasks)} />}
                </span>
              )}
              {lines.map((c) => (
                <span key={c} className="flex flex-wrap items-baseline gap-1.5 text-sm">
                  <span className="text-ink-muted">{COLUMN_LABEL[c]}:</span>
                  <CarCell car={car} column={c} data={data} wrap />
                </span>
              ))}
              {stock && (
                <span className="flex flex-wrap items-baseline gap-1.5 text-sm">
                  <span className="text-ink-muted">{COLUMN_LABEL.stock}:</span>
                  <span className="font-mono">{stock}</span>
                </span>
              )}
            </button>
            {extras && (
              <div className="flex flex-wrap items-center gap-2 px-3 pb-3">
                {columns.includes('photo') && <CarCell car={car} column="photo" data={data} wrap />}
                {data.offerGroomed && <AlreadyGroomedButton car={car} onAsk={data.onGroomed} />}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}
