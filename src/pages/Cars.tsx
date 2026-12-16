import { Columns3, Plus, Search } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { AlreadyGroomedDialog } from '../components/AlreadyGroomed.tsx'
import { CarPhotosViewer } from '../components/CarPhotos.tsx'
import { CarsCards, CarsTable } from '../components/CarsList.tsx'
import CarForm from '../components/CarForm.tsx'
import ColumnChooser from '../components/ColumnChooser.tsx'
import { useOpenCar, usePanelClosings } from '../components/carPanelContext.ts'
import Drawer from '../components/Drawer.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, BTN_MAIN } from '../components/buttons.ts'
import type { CarLatest } from '../domain/carNotes.ts'
import { carLink, countLine, defaultOrder, groomedOffered, matchesSearch } from '../domain/carsPage.ts'
import { columnsProblem, nextSort, shownColumns, sortCars, toggleColumn, type CarColumn, type CarSort, type SortContext } from '../domain/carsTable.ts'
import type { Car } from '../domain/types.ts'
import type { CellData } from '../components/CarsCells.tsx'
import { useMedia } from '../lib/useMedia.ts'
import { words } from '../lib/words.ts'
import { useApp, useMe } from '../state.tsx'

/**
 * The Cars page (Phase 35): every car on a yard or not in one, and the cars picked up in the last 30 days (greyed), in one
 * list with a search box. Headings sort it; each person picks their columns, kept on their account. A row opens the car on
 * the Map, or in History once it has been picked up.
 */
export default function Cars() {
  const { state, store, clearError } = useApp()
  const me = useMe()
  const navigate = useNavigate()
  const openCar = useOpenCar()
  const wide = useMedia('(min-width: 640px)')
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<CarSort | null>(null)
  // undefined: not loaded yet. null: no saved choice, so every column.
  const [saved, setSaved] = useState<string[] | null | undefined>(undefined)
  const [latest, setLatest] = useState<ReadonlyMap<string, CarLatest>>(new Map())
  // The car whose photos are open, or whose Already groomed is being asked about, and what to give focus back to.
  const [viewing, setViewing] = useState<{ rego: string } | null>(null)
  const [asking, setAsking] = useState<{ rego: string } | null>(null)
  const backTo = useRef<HTMLElement | null>(null)
  const [loadProblem, setLoadProblem] = useState<string | null>(null)
  const [chooserOpen, setChooserOpen] = useState(false)
  const [adding, setAdding] = useState(false)
  const addButton = useRef<HTMLButtonElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const opener = useRef<HTMLElement | null>(null)
  const saving = useRef(false)

  useEffect(() => {
    let live = true
    store.carColumns(me.id).then(
      (cols) => live && setSaved(cols),
      (e: unknown) => {
        if (!live) return
        setSaved(null)
        setLoadProblem(`Your saved columns didn't load, so every column is showing. ${words(e)}`)
      },
    )
    return () => {
      live = false
    }
  }, [store, me.id])

  // The newest note and photo for each car; fetched again when the cars change and when a car's panel has been closed (a note or photo added or deleted in it).
  const closings = usePanelClosings()
  useEffect(() => {
    let live = true
    store.carPanelLatest(me.id).then(
      (rows) => live && setLatest(new Map(rows.map((n) => [n.rego, n]))),
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [store, me.id, state.cars, state.goneCars, closings])

  const shown: CarColumn[] = shownColumns(saved)
  // A sort on a column that has been hidden goes away with it.
  const activeSort = sort && shown.includes(sort.column) ? sort : null
  const notes = new Map([...latest].flatMap(([rego, l]) => (l.body ? [[rego, l.body] as const] : [])))
  const ctx: SortContext = { yards: state.yards, tasks: state.tasks, notes }
  const board = state.cars.filter((c) => matchesSearch(c, query))
  const picked = state.goneCars.filter((c) => matchesSearch(c, query))
  const rows = activeSort ? sortCars([...board, ...picked], activeSort, ctx) : defaultOrder(board, picked, ctx)
  const dataFor = (car: Car): CellData => ({
    tasks: state.tasks,
    yards: state.yards,
    slots: state.slots,
    latest: latest.get(car.rego),
    offerGroomed: groomedOffered(car, state.tasks, me),
    onPhotos: (from) => ((backTo.current = from), setViewing({ rego: car.rego })),
    onGroomed: (from) => ((backTo.current = from), setAsking({ rego: car.rego })),
  })
  // The panel is gone before focus goes back to what was tapped; if that has gone too (a car that was groomed loses its button), to the search box.
  const back = () => {
    const from = backTo.current
    backTo.current = null
    ;(from?.isConnected ? from : document.getElementById('cars-search'))?.focus()
  }
  const viewed = viewing && [...state.cars, ...state.goneCars].find((c) => c.rego === viewing.rego)
  const asked = asking && state.cars.find((c) => c.rego === asking.rego)
  // A car on the yard opens its panel over this page; one picked up opens its History.
  const open = (car: Car, from?: HTMLElement | null) => (car.pickedUpAt || !openCar ? void navigate(carLink(car)) : openCar(car.rego, from))

  const openChooser = (from: HTMLElement | null) => {
    opener.current = from
    setChooserOpen(true)
  }
  const closeChooser = useCallback(() => {
    setChooserOpen(false)
    setProblem(null)
    opener.current?.focus()
  }, [])

  const toggle = async (column: CarColumn) => {
    if (saving.current) return
    const next = toggleColumn(shown, column)
    if (next.length === shown.length && next.every((c, i) => c === shown[i])) {
      setProblem(columnsProblem([]))
      return
    }
    saving.current = true
    setProblem(null)
    try {
      await store.setCarColumns(me.id, next)
      setSaved(next)
    } catch (e) {
      // The choice stays as it was.
      setProblem(words(e))
    } finally {
      saving.current = false
    }
  }

  const search = (
    <div className="relative min-w-[200px] max-w-[420px] flex-1">
      <label htmlFor="cars-search" className="sr-only">
        Search cars
      </label>
      <Search className="pointer-events-none absolute top-3 left-3 size-4 text-ink-muted" aria-hidden />
      <input id="cars-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Rego or stock number" autoComplete="off" className="w-full pl-10" />
    </div>
  )
  const columnsButton = (
    <div className="relative">
      <button
        type="button"
        data-columns-button
        aria-haspopup="dialog"
        aria-expanded={chooserOpen}
        className={`${BTN} flex items-center gap-2`}
        onClick={(e) => (chooserOpen ? closeChooser() : openChooser(e.currentTarget))}
      >
        <Columns3 className="size-4" aria-hidden />
        Columns
      </button>
      {chooserOpen && wide && <ColumnChooser shown={shown} onToggle={(c) => void toggle(c)} problem={problem} sheet={false} onClose={closeChooser} />}
    </div>
  )
  const addCar = (
    <button ref={addButton} type="button" className={`${BTN_MAIN} flex items-center gap-2`} onClick={() => setAdding(true)}>
      <Plus className="size-4" aria-hidden />
      Add a car
    </button>
  )
  // The panel is gone before focus goes back to the button that opened it.
  const closeAdd = () => {
    clearError()
    setAdding(false)
    addButton.current?.focus()
  }

  return (
    <div className="mx-auto max-w-6xl space-y-3">
      <PageHead title="Cars" quiet />
      {wide ? (
        <div className="flex flex-wrap items-center gap-2">
          {search}
          {columnsButton}
          <span className="flex-1" />
          {addCar}
        </div>
      ) : (
        <>
          <div className="flex gap-2">
            {search}
            {columnsButton}
          </div>
          <div className="flex items-center justify-between gap-2">{addCar}</div>
        </>
      )}
      {loadProblem && (
        <p role="alert" className="text-sm font-semibold text-alert">
          {loadProblem}
        </p>
      )}
      {saved === undefined ? (
        <p role="status" className="text-ink-muted">
          Loading the cars.
        </p>
      ) : (
        <>
          <p aria-live="polite" className="font-semibold">
            {countLine(rows.length, rows.filter((c) => c.pickedUpAt).length)}
          </p>
          {rows.length === 0 ? (
            <p className="text-ink-muted">{query.trim() ? `No car matches "${query.trim()}".` : 'No cars yet.'}</p>
          ) : wide ? (
            <CarsTable cars={rows} columns={shown} dataFor={dataFor} onOpen={open} sort={activeSort} onSort={(c) => setSort(nextSort(activeSort, c))} onHeadingMenu={openChooser} />
          ) : (
            <CarsCards cars={rows} columns={shown} dataFor={dataFor} onOpen={open} />
          )}
        </>
      )}
      {viewed && <CarPhotosViewer car={viewed} latest={latest.get(viewed.rego)} onClose={() => (setViewing(null), back())} />}
      {asked && <AlreadyGroomedDialog car={asked} onClose={() => (setAsking(null), back())} />}
      {adding && (
        <Drawer labelledBy="add-car-title" look="car" onClose={closeAdd}>
          <h3 id="add-car-title" className="mb-3 font-display text-lg font-semibold">
            Add a car
          </h3>
          <CarForm mode="add" onDone={closeAdd} onCancel={closeAdd} />
        </Drawer>
      )}
      {chooserOpen && !wide && <ColumnChooser shown={shown} onToggle={(c) => void toggle(c)} problem={problem} sheet onClose={closeChooser} />}
    </div>
  )
}
