import { ChevronDown, ChevronUp, Hand, Plus, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Navigate, useBlocker, useNavigate, useSearchParams } from 'react-router'
import BayMap from '../components/BayMap.tsx'
import Drawer from '../components/Drawer.tsx'
import SectionControls, { type Apply } from '../components/SectionControls.tsx'
import SectionOutlines from '../components/SectionOutlines.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { canEditYards } from '../domain/permissions.ts'
import { newSection, sectionSummary } from '../domain/yardEdit.ts'
import { layoutOf, layoutProblem, moveFirst, setSection, strandedCar, type YardLayout } from '../domain/yards.ts'
import { useApp, useMe } from '../state.tsx'

/** How many undo steps are kept. */
const UNDO_STEPS = 50
const SQUARE = 'grid min-h-11 min-w-11 place-items-center rounded-sm border border-line bg-surface hover:border-ink disabled:opacity-40'

/** A version 4 id from getRandomValues, which (unlike crypto.randomUUID) also works on a plain http test address. */
function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

interface Notice {
  text: string
  /** The car in the way, so the words can link to it on the map. */
  rego?: string
}

/**
 * The yard layout editor (Phase 25): a page of just editing, with no tabs (App hides the header on this address). The lot is drawn live
 * from the draft with the same drawing as the Map tab. Phone: a bottom sheet for the picked section; laptop: a panel on the right.
 * For the groomers, Tracy and RJ; sales are sent away. The rules are in src/domain/yards.ts and yardEdit.ts.
 */
export default function YardEditor() {
  const { state } = useApp()
  const me = useMe()
  const [params] = useSearchParams()
  if (!canEditYards(me)) return <Navigate to="/office" replace />
  const asked = params.get('yard')
  const yardId = state.yards.some((y) => y.id === asked) ? asked! : state.yards[0].id
  // A fresh draft for each yard.
  return <LayoutEditor key={yardId} yardId={yardId} />
}

function LayoutEditor({ yardId }: { yardId: string }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  const navigate = useNavigate()
  // ponytail: the draft is taken once; a save from another device while editing is overwritten by this one.
  const [draft, setDraft] = useState<YardLayout>(() => layoutOf(state, yardId))
  const [past, setPast] = useState<YardLayout[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [pickedBay, setPickedBay] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState(false)
  const lastKey = useRef<string | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  const [focusName, setFocusName] = useState(false)

  const saved = layoutOf(state, yardId)
  const problem = layoutProblem(draft, state.cars)
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)
  const section = draft.sections.find((s) => s.id === selected) ?? null

  // Leaving with unsaved changes asks first: Close, a yard switch and the back button (the router), a closed tab (the browser).
  const blocker = useBlocker(() => changed)
  useEffect(() => {
    if (!changed) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])
  useEffect(() => {
    if (focusName && open) {
      nameInput.current?.focus()
      setFocusName(false)
    }
  }, [focusName, open])

  const keepPicks = (next: YardLayout) => {
    if (selected && !next.sections.some((s) => s.id === selected)) {
      setSelected(null)
      setOpen(false)
      addButton.current?.focus()
    }
    if (pickedBay && !next.slots.some((b) => b.code === pickedBay)) setPickedBay(null)
  }
  const apply: Apply = (next, how = {}) => {
    // A bay or section with a car in it is refused straight away, not left for Save.
    const car = how.guard ? strandedCar(next, state.cars) : undefined
    if (car) return setNotice({ text: moveFirst(car), rego: car.rego })
    if (!(how.coalesce && how.coalesce === lastKey.current)) setPast((p) => [...p.slice(-(UNDO_STEPS - 1)), draft])
    lastKey.current = how.coalesce ?? null
    setDraft(next)
    setNotice(null)
    keepPicks(next)
  }
  const undo = () => {
    const back = past.at(-1)
    if (!back) return
    setPast(past.slice(0, -1))
    lastKey.current = null
    setDraft(back)
    setNotice(null)
    keepPicks(back)
  }
  function addSection() {
    const s = newSection(draft, newId())
    apply(setSection(draft, s))
    setSelected(s.id)
    setPickedBay(null)
    setOpen(true)
    setFocusName(true)
  }
  const pick = (id: string | null, bay: string | null = null) => {
    setSelected(id)
    setPickedBay(bay)
    setNotice(null)
  }
  async function save() {
    if (await act((store) => store.saveYardLayout(me.id, draft))) setNotice({ text: 'Saved. The map is updated for everyone.' })
  }
  const outlines = useMemo(
    () =>
      // eslint-disable-next-line react/display-name
      (drawn: Parameters<typeof SectionOutlines>[0]['drawn'], fit: Parameters<typeof SectionOutlines>[0]['fit']) => <SectionOutlines drawn={drawn} fit={fit} selected={selected} onSelect={(id) => pick(id)} />,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected],
  )

  return (
    <div className="flex h-dvh flex-col bg-surface">
      <header className="relative z-20 flex min-h-14 items-center gap-2 border-b border-line bg-surface px-3 pt-[env(safe-area-inset-top)]">
        <Link to={`/yards?yard=${encodeURIComponent(yardId)}`} className="flex min-h-11 items-center gap-1.5 rounded-sm pr-2 font-semibold">
          <X className="size-5" aria-hidden />
          Close
        </Link>
        <h1 className="sr-only">Edit layout</h1>
        <div className="relative min-w-0 flex-1">
          <button
            type="button"
            aria-expanded={menu}
            aria-controls="yard-menu"
            aria-label={`${draft.name || 'This yard'}, change yard`}
            onClick={() => setMenu(!menu)}
            className="flex min-h-11 max-w-full items-center gap-2 rounded-sm text-left lg:flex-row lg:items-baseline"
          >
            <span className="grid min-w-0 lg:flex lg:items-baseline lg:gap-3" aria-hidden>
              <span className="font-display text-base leading-5 font-semibold lg:text-lg">Edit layout</span>
              <span className="truncate text-sm leading-4 text-ink-muted lg:text-base">{draft.name || 'Unnamed yard'}</span>
            </span>
            <ChevronDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
          </button>
          {menu && (
            <div
              id="yard-menu"
              onKeyDown={(e) => e.key === 'Escape' && setMenu(false)}
              className="absolute top-full left-0 z-30 grid w-[min(20rem,calc(100vw-1.5rem))] gap-3 rounded-md border border-line bg-surface p-3 shadow-lg"
            >
              <div role="group" aria-label="Yards" className="grid gap-1">
                {state.yards.map((y) => (
                  <button
                    key={y.id}
                    type="button"
                    aria-pressed={y.id === yardId}
                    onClick={() => {
                      setMenu(false)
                      if (y.id !== yardId) void navigate(`/yards/edit?yard=${encodeURIComponent(y.id)}`, { replace: true })
                    }}
                    className={`min-h-11 rounded-sm border px-3 text-left font-semibold ${y.id === yardId ? 'border-brand-text bg-surface-alt' : 'border-line hover:border-ink'}`}
                  >
                    {y.id === yardId ? draft.name || 'Unnamed yard' : y.name}
                  </button>
                ))}
              </div>
              <label className="grid gap-1">
                <span className="label">Yard name</span>
                <input value={draft.name} maxLength={30} onChange={(e) => apply({ ...draft, name: e.target.value }, { coalesce: 'yard-name' })} />
              </label>
            </div>
          )}
        </div>
        <button type="button" aria-label="Undo" disabled={past.length === 0} onClick={undo} className={SQUARE}>
          <Undo2 className="size-5" aria-hidden />
        </button>
        <button type="button" className={`${BTN_MAIN} min-h-11`} disabled={busy || !changed || problem !== null} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1">
          {draft.slots.length ? (
            <BayMap fill slots={draft.slots} sections={draft.sections} cars={state.cars} tasks={state.tasks} label={`Preview of ${draft.name}`} picked={pickedBay} onPick={(slot) => pick(slot.sectionId ?? null, slot.code)} underlay={outlines} />
          ) : (
            <p className="m-4 rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays yet. Add a section.</p>
          )}
          {(problem || notice) && (
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
              <p
                role={problem ? 'alert' : 'status'}
                className={`pointer-events-auto max-w-lg rounded-md border bg-surface px-3 py-2 font-semibold shadow-md ${problem && !notice ? 'border-alert text-alert' : 'border-line'}`}
              >
                {notice?.text ?? problem}
                {notice?.rego && (
                  <>
                    {' '}
                    <Link to={`/yards?yard=${encodeURIComponent(yardId)}&car=${encodeURIComponent(notice.rego)}`} className="underline">
                      Open {notice.rego}
                    </Link>
                  </>
                )}
              </p>
            </div>
          )}
          <button
            ref={addButton}
            type="button"
            onClick={addSection}
            className="absolute right-3 bottom-3 flex min-h-11 items-center gap-2 rounded-full border border-line bg-surface px-4 font-semibold text-ink shadow-md hover:border-ink lg:right-auto lg:bottom-4 lg:left-4"
          >
            <Plus className="size-5" aria-hidden />
            Add section
          </button>
        </div>

        <section
          aria-label="Section controls"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              setOpen(false)
              toggle.current?.focus()
            }
          }}
          className="max-h-[60dvh] shrink-0 overflow-y-auto rounded-t-2xl border-t border-line bg-surface px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgb(0_0_0/0.12)] lg:max-h-none lg:w-90 lg:rounded-none lg:border-t-0 lg:border-l lg:pt-4 lg:shadow-none"
        >
          <div aria-hidden className="mx-auto mb-2 h-1 w-10 rounded-full bg-line lg:hidden" />
          {section ? (
            <div className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="label hidden lg:block">Selected section</p>
                  <h2 className="truncate font-display text-xl font-semibold">{section.name || 'Unnamed section'}</h2>
                  <p className="text-ink-muted">{sectionSummary(section)}</p>
                </div>
                <button
                  ref={toggle}
                  type="button"
                  aria-expanded={open}
                  aria-controls="section-controls"
                  aria-label={open ? 'Hide section controls' : 'Show section controls'}
                  onClick={() => setOpen(!open)}
                  className={`${SQUARE} lg:hidden`}
                >
                  {open ? <ChevronDown className="size-5" aria-hidden /> : <ChevronUp className="size-5" aria-hidden />}
                </button>
              </div>
              <div id="section-controls" className={open ? '' : 'max-lg:hidden'}>
                <SectionControls section={section} draft={draft} apply={apply} pickedBay={pickedBay} nameRef={nameInput} />
              </div>
            </div>
          ) : (
            <p className="flex min-h-11 items-center gap-3 text-ink-muted">
              <Hand className="size-6 shrink-0" aria-hidden />
              Tap a section on the map to edit it.
            </p>
          )}
        </section>
      </div>

      {blocker.state === 'blocked' && (
        <Drawer look="popup" labelledBy="leave-heading" onClose={() => blocker.reset()}>
          <h2 id="leave-heading" className="font-display text-xl font-semibold">
            Leave without saving?
          </h2>
          <p className="mt-2 text-ink-muted">Your changes to this layout are not saved yet.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" data-autofocus className={`${BTN_MAIN} min-h-11`} onClick={() => blocker.reset()}>
              Keep editing
            </button>
            <button type="button" className={`${BTN} min-h-11`} onClick={() => blocker.proceed()}>
              Leave
            </button>
          </div>
        </Drawer>
      )}
    </div>
  )
}
