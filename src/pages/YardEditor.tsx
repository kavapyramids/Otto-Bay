import { ChevronDown, ChevronUp, Plus, Undo2, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useMedia } from '../lib/useMedia.ts'
import { Link, Navigate, useBlocker, useNavigate, useSearchParams } from 'react-router'
import BayMap from '../components/BayMap.tsx'
import Drawer from '../components/Drawer.tsx'
import SectionControls, { type Apply } from '../components/SectionControls.tsx'
import SectionOutlines, { SizeHandles, type ArrowKey } from '../components/SectionOutlines.tsx'
import { BTN, BTN_ICON, BTN_MAIN } from '../components/buttons.ts'
import YardMenu from '../components/YardMenu.tsx'
import { useSectionDrag, type Drag } from '../components/useSectionDrag.ts'
import { canEditYards } from '../domain/permissions.ts'
import { MOVE_STEP, moveSection, newSection, resizeField, resizeSection, sectionSummary, settle, sizeWords, type Edit } from '../domain/yardEdit.ts'
import type { Section } from '../domain/types.ts'
import { layoutOf, layoutProblem, moveFirst, sameLayout, setSection, strandedCar, type YardLayout } from '../domain/yards.ts'
import type { Drawn } from '../lib/mapDraw.ts'
import type { Fit, View } from '../lib/mapZoom.ts'
import { useApp, useMe } from '../state.tsx'

/** How many undo steps are kept. */
const UNDO_STEPS = 50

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
 * For every staff role, sales too (Phase 28). The rules are in src/domain/yards.ts and yardEdit.ts.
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

/** The words over the map while a section is held: why a drop is refused, the new size, or (before it has moved) what to do. */
function readoutFor(drag: Drag | null, section: Section | undefined): string | null {
  if (!drag || !section) return null
  if (drag.edit?.problem) return drag.edit.problem
  if (drag.grab.kind === 'resize') return sizeWords(section)
  return drag.edit ? null : `Drag ${section.name} to move it.`
}

function LayoutEditor({ yardId }: { yardId: string }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  const navigate = useNavigate()
  // ponytail: the draft is taken once; a save from another device while editing is overwritten by this one.
  // Settled (Phase 28): stored exactly where the map draws it, so the editor can draw it as stored and a drop stays where it lands.
  const [draft, setDraft] = useState<YardLayout>(() => settle(layoutOf(state, yardId)))
  const [past, setPast] = useState<YardLayout[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [pickedBay, setPickedBay] = useState<string | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [open, setOpen] = useState(false)
  // After a drop the view keeps fitting the layout from before the drag, so the map does not jump under the finger. Any other change,
  // Undo, Save and "Whole yard" fit the layout as it is.
  const [fitTo, setFitTo] = useState<YardLayout | null>(null)
  const pan = useRef<((dfx: number, dfy: number) => void) | null>(null)
  const lastKey = useRef<string | null>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
  const toggle = useRef<HTMLButtonElement>(null)
  // Add section puts focus in the new section's Name box once its controls are on screen.
  const focusName = useRef(false)
  // A removed section hands focus to Add section once it is on screen (on a phone it comes back with the empty sheet).
  const focusAdd = useRef(false)
  // What the arrow keys and drops did, for screen readers (polite).
  const [said, setSaid] = useState('')
  const keysHintId = useId()

  // Compared settled too, so opening the editor on a yard with wide gaps is not an unsaved change.
  const saved = useMemo(() => settle(layoutOf({ yards: state.yards, sections: state.sections, slots: state.slots }, yardId)), [state.yards, state.sections, state.slots, yardId])
  const problem = layoutProblem(draft, state.cars)
  const changed = !sameLayout(draft, saved)
  const section = draft.sections.find((s) => s.id === selected) ?? null
  // A computer keeps Add section over the map; a phone shows it in the empty sheet, so it never sits on the lot.
  const wide = useMedia('(min-width: 1024px)')

  // Leaving with unsaved changes asks first: Close, a yard switch and the back button (the router), a closed tab (the browser).
  const blocker = useBlocker(() => changed)
  useEffect(() => {
    if (!changed) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])
  useEffect(() => {
    if (!focusName.current || !open) return
    nameInput.current?.focus()
    focusName.current = false
  })
  useEffect(() => {
    if (!focusAdd.current) return
    addButton.current?.focus()
    focusAdd.current = false
  })

  const keepPicks = (next: YardLayout) => {
    if (selected && !next.sections.some((s) => s.id === selected)) {
      setSelected(null)
      setOpen(false)
      focusAdd.current = true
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
    setFitTo(null)
    setNotice(null)
    keepPicks(next)
  }
  const undo = () => {
    const back = past.at(-1)
    if (!back) return
    setPast(past.slice(0, -1))
    lastKey.current = null
    setDraft(back)
    setFitTo(null)
    setNotice(null)
    keepPicks(back)
  }
  function addSection() {
    const s = newSection(draft, newId())
    apply(setSection(draft, s))
    setSelected(s.id)
    setPickedBay(null)
    setOpen(true)
    focusName.current = true
  }
  const pick = (id: string | null, bay: string | null = null) => {
    // On a phone the sheet opens by itself when a section is picked (it can still be folded away), and folds when nothing is.
    setOpen(id !== null)
    setSelected(id)
    setPickedBay(bay)
    setNotice(null)
  }
  async function save() {
    // Settled again, so the editor then shows what the map shows. Set first, so the saved layout never flashes up as a change.
    const before = draft
    const settled = settle(draft)
    setDraft(settled)
    setFitTo(null)
    if (await act((store) => store.saveYardLayout(me.id, settled))) setNotice({ text: 'Saved. The map is updated for everyone.' })
    else setDraft(before)
  }
  /** A move or a resize: kept (one undo step) and said, or refused in the notice with the section left where it was. */
  const keep = (edit: Edit | null, id: string) => {
    if (!edit) return
    if (edit.problem) return setNotice({ text: edit.problem, rego: edit.rego })
    apply(edit.layout)
    const s = edit.layout.sections.find((x) => x.id === id)!
    const was = draft.sections.find((x) => x.id === id)!
    setSaid(s.x !== was.x || s.y !== was.y ? `${s.name} moved.` : `${s.name} is now ${sizeWords(s)}.`)
  }
  // A drop picks the section (its controls show by themselves on a phone), then keeps or refuses the change.
  const { drag, wrap, handlers } = useSectionDrag(
    draft,
    state.cars,
    ({ grab, edit }: Drag) => {
      const hold = fitTo ?? draft
      pick(grab.id)
      keep(edit, grab.id)
      setFitTo(hold)
    },
    pan,
  )
  // A tap or click on the empty map (not a section, bay or handle) puts the selection down. A pan is not a tap: its click never gets here.
  const onMapClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target
    if (!(t instanceof Element) || !t.closest('[data-map]') || t.closest('[data-section], [data-bay], [data-handle]')) return
    if (selected || pickedBay) pick(null)
  }
  const onArrow = (id: string, key: ArrowKey, shift: boolean) => {
    const s = draft.sections.find((x) => x.id === id)
    if (!s) return
    const across = key === 'ArrowLeft' || key === 'ArrowRight'
    const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
    if (!shift) return keep(moveSection(draft, id, across ? sign * MOVE_STEP : 0, across ? 0 : sign * MOVE_STEP), id)
    const axis = across ? 'x' : 'y'
    keep(resizeSection(draft, id, axis, s[resizeField(s, axis)] + sign, state.cars), id)
  }
  // While a drag is live the map shows where the section would land; the view keeps fitting the draft, so nothing rescales underfoot.
  const shown = drag?.edit?.layout ?? draft
  const held = drag ? { id: drag.grab.id, refused: Boolean(drag.edit?.problem) } : null
  const heldSection = drag ? shown.sections.find((x) => x.id === drag.grab.id) : undefined
  const readout = readoutFor(drag, heldSection)
  const outlines = (drawn: Drawn, fit: Fit) => (
    <SectionOutlines drawn={drawn} fit={fit} selected={selected} onSelect={(id) => pick(id)} held={held} onArrow={onArrow} keysHintId={keysHintId} />
  )
  // The handles of the selected section (or the one being resized); hidden while a whole section is dragged.
  const handles = (drawn: Drawn, view: View) =>
    drag?.grab.kind === 'move' ? null : <SizeHandles drawn={drawn} sectionId={drag?.grab.id ?? selected} view={view} />

  return (
    <div className="flex h-dvh flex-col bg-surface">
      <header className="relative z-20 flex min-h-16 items-center gap-2 border-b border-line bg-surface px-3 pt-[env(safe-area-inset-top)] lg:gap-3">
        <Link to={`/yards?yard=${encodeURIComponent(yardId)}`} className={`${BTN} flex items-center gap-1.5 max-lg:px-3`}>
          <X className="size-5" aria-hidden />
          <span className="max-lg:sr-only">Close</span>
        </Link>
        <h1 className="sr-only font-display text-xl leading-[26px] font-semibold whitespace-nowrap lg:not-sr-only">Edit layout</h1>
        <YardMenu
          yards={state.yards}
          yardId={yardId}
          name={draft.name}
          onRename={(name) => apply({ ...draft, name }, { coalesce: 'yard-name' })}
          onSwitch={(id) => void navigate(`/yards/edit?yard=${encodeURIComponent(id)}`, { replace: true })}
        />
        <button type="button" aria-label="Undo" disabled={past.length === 0} onClick={undo} className={BTN_ICON}>
          <Undo2 className="size-5" aria-hidden />
        </button>
        <button type="button" className={BTN_MAIN} disabled={busy || !changed || problem !== null} onClick={() => void save()}>
          {busy ? 'Saving…' : 'Save'}
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div
          ref={wrap}
          {...handlers}
          onClick={onMapClick}
          // Escape on the map puts the selection down too (Escape in the open phone sheet folds it, as before).
          onKeyDown={(e) => {
            if (e.key === 'Escape' && (selected || pickedBay)) pick(null)
          }}
          className="relative min-h-0 flex-1 [-webkit-touch-callout:none]"
        >
          <p id={keysHintId} className="sr-only">
            Arrow keys move the section one bay. Shift and an arrow key changes its size.
          </p>
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
          {draft.slots.length ? (
            <BayMap
              fill
              exact
              slots={shown.slots}
              sections={shown.sections}
              frame={fitTo ?? (drag ? draft : undefined)}
              roam
              panRef={pan}
              onWholeYard={() => setFitTo(null)}
              cars={state.cars}
              tasks={state.tasks}
              label={`Preview of ${draft.name}`}
              picked={pickedBay}
              onPick={(slot) => pick(slot.sectionId ?? null, slot.code)}
              underlay={outlines}
              overlay={handles}
            />
          ) : (
            <p className="m-4 rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays yet. Add a section.</p>
          )}
          {readout && (
            <div aria-hidden className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
              <p data-readout className={`max-w-lg rounded-md border bg-surface px-3 py-2 font-semibold ${drag?.edit?.problem ? 'border-alert text-alert' : 'border-line'}`}>
                {readout}
              </p>
            </div>
          )}
          {!readout && (problem || notice) && (
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex justify-center">
              <p
                role={problem ? 'alert' : 'status'}
                className={`pointer-events-auto max-w-lg rounded-md border bg-surface px-3 py-2 font-semibold ${problem && !notice ? 'border-alert text-alert' : 'border-line'}`}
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
          {wide && (
            <button ref={addButton} type="button" onClick={addSection} className={`${BTN} absolute bottom-4 left-4 flex items-center gap-2`}>
              <Plus className="size-5" aria-hidden />
              Add section
            </button>
          )}
        </div>

        <section
          aria-label="Section controls"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              setOpen(false)
              toggle.current?.focus()
            }
          }}
          className="max-h-[60dvh] shrink-0 overflow-y-auto rounded-t-lg border-t border-line bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] lg:max-h-none lg:w-95 lg:rounded-none lg:border-t-0 lg:border-l lg:pt-4"
        >
          {section ? (
            <div className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="label">Section</p>
                  <h2 className="truncate font-display text-xl leading-[26px] font-semibold lg:text-[28px] lg:leading-8">{section.name || 'Unnamed section'}</h2>
                  <p className="text-ink-muted">{sectionSummary(section)}</p>
                </div>
                <button
                  ref={toggle}
                  type="button"
                  aria-expanded={open}
                  aria-controls="section-controls"
                  aria-label={open ? 'Hide section controls' : 'Show section controls'}
                  onClick={() => setOpen(!open)}
                  className={`${BTN_ICON} lg:hidden`}
                >
                  {open ? <ChevronDown className="size-5" aria-hidden /> : <ChevronUp className="size-5" aria-hidden />}
                </button>
              </div>
              <div id="section-controls" className={open ? '' : 'max-lg:hidden'}>
                <SectionControls section={section} draft={draft} apply={apply} pickedBay={pickedBay} nameRef={nameInput} />
              </div>
            </div>
          ) : (
            <div className="grid gap-3">
              <p className="flex min-h-11 items-center text-ink-muted">Tap a section on the map to edit it.</p>
              {!wide && (
                <button ref={addButton} type="button" onClick={addSection} className={`${BTN_MAIN} flex w-full items-center justify-center gap-2`}>
                  <Plus className="size-5" aria-hidden />
                  Add section
                </button>
              )}
            </div>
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
            <button type="button" data-autofocus className={BTN_MAIN} onClick={() => blocker.reset()}>
              Keep editing
            </button>
            <button type="button" className={BTN} onClick={() => blocker.proceed()}>
              Leave
            </button>
          </div>
        </Drawer>
      )}
    </div>
  )
}
