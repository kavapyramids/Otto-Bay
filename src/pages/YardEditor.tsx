import { ChevronDown, ChevronUp, Undo2, X } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useMedia } from '../lib/useMedia.ts'
import { Link, Navigate, useBlocker, useNavigate, useSearchParams } from 'react-router'
import BayMap from '../components/BayMap.tsx'
import BlockControls, { AddPalette } from '../components/BlockControls.tsx'
import Drawer from '../components/Drawer.tsx'
import SectionControls, { type Apply } from '../components/SectionControls.tsx'
import SectionOutlines, { BlockOutlines, SizeHandles, type ArrowKey } from '../components/SectionOutlines.tsx'
import { BTN, BTN_ICON, BTN_MAIN } from '../components/buttons.ts'
import YardMenu from '../components/YardMenu.tsx'
import { useSectionDrag, type Drag } from '../components/useSectionDrag.ts'
import { canEditYards } from '../domain/permissions.ts'
import { BLOCK_STEP, MOVE_STEP, moveBlock, moveSection, newBlock, newSection, resizeBlock, resizeField, resizeSection, sectionSummary, setBlock, settle, sizeWords, type Edit } from '../domain/yardEdit.ts'
import { blockSize, blockTitle, KIND_WORDS, MAX_BLOCKS, TOO_MANY_BLOCKS } from '../domain/blocks.ts'
import type { BlockKind } from '../domain/types.ts'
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

/** The section or block with this id: what to call it, where it is and its size in words. */
function thingIn(layout: YardLayout, id: string): { title: string; size: string; at: string } | null {
  const s = layout.sections.find((x) => x.id === id)
  if (s) return { title: s.name, size: sizeWords(s), at: `${s.x},${s.y}` }
  const b = layout.blocks.find((x) => x.id === id)
  return b ? { title: blockTitle(b), size: blockSize(b), at: `${b.x},${b.y}` } : null
}

/** The words over the map while a section or block is held: why a drop is refused, the new size, or (before it has moved) what to do. */
function readoutFor(drag: Drag | null, shown: YardLayout): string | null {
  const thing = drag && thingIn(shown, drag.grab.id)
  if (!thing) return null
  if (drag.edit?.problem) return drag.edit.problem
  if (drag.grab.kind === 'resize') return thing.size
  return drag.edit ? null : `Drag ${thing.title} to move it.`
}

function LayoutEditor({ yardId }: { yardId: string }) {
  const { state, act, busy, clearError } = useApp()
  const me = useMe()
  const navigate = useNavigate()
  // A save from another device while editing is warned about (stale, below), not merged. Every save carries the version this screen
  // opened (Phase 38), so one it hasn't seen yet is refused, never written over; the reload then shows the same warning, with
  // Look again (take theirs) and Save mine anyway (replace theirs on purpose).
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
  // A new block takes focus on the map, so the arrow keys place it straight away (and no keyboard pops up on a phone).
  const focusBlock = useRef<string | null>(null)
  // A removed section or block hands focus to Add section.
  const focusAdd = useRef(false)
  // What the arrow keys and drops did, for screen readers (polite).
  const [said, setSaid] = useState('')
  const keysHintId = useId()

  // Compared settled too, so opening the editor on a yard with wide gaps is not an unsaved change.
  const saved = useMemo(() => settle(layoutOf({ yards: state.yards, sections: state.sections, slots: state.slots, blocks: state.blocks }, yardId)), [state.yards, state.sections, state.slots, state.blocks, yardId])
  // The saved layout this draft started from; null straight after our own save, which makes the one saved now the start.
  const [base, setBase] = useState<YardLayout | null>(saved)
  const problem = layoutProblem(draft, state.cars)
  const changed = !sameLayout(draft, saved)
  const section = draft.sections.find((s) => s.id === selected) ?? null
  const block = draft.blocks.find((b) => b.id === selected) ?? null
  // What can be added: a column left of the map on a computer, a row under it on a phone.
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
    if (selected && !thingIn(next, selected)) {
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
  function addBlock(kind: BlockKind) {
    if (draft.blocks.length >= MAX_BLOCKS) return setNotice({ text: TOO_MANY_BLOCKS })
    const b = newBlock(draft, kind, newId())
    apply(setBlock(draft, b))
    setSelected(b.id)
    setPickedBay(null)
    setOpen(true)
    setSaid(`${KIND_WORDS[kind]} added.`)
    focusBlock.current = b.id
  }
  const pick = (id: string | null, bay: string | null = null) => {
    // On a phone the sheet opens by itself when a section or block is picked (it can still be folded away), and folds when nothing is.
    setOpen(id !== null)
    setSelected(id)
    setPickedBay(bay)
    setNotice(null)
  }
  async function save(replaceTheirs = false) {
    // Settled again, so the editor then shows what the map shows. Set first, so the saved layout never flashes up as a change.
    const before = draft
    const settled = settle(draft)
    setDraft(settled)
    setFitTo(null)
    if (await act((store) => store.saveYardLayout(me.id, { ...settled, version: replaceTheirs ? saved.version : (base ?? saved).version }))) {
      setBase(null)
      setNotice({ text: 'Saved. The map is updated for everyone.' })
    } else setDraft(before)
  }
  /** Look again: drop my unsaved changes and take the layout someone else saved. */
  function lookAgain() {
    clearError()
    setBase(saved)
    setDraft(saved)
    setPast([])
    setFitTo(null)
    setNotice(null)
    if ((selected && !thingIn(saved, selected)) || (pickedBay && !saved.slots.some((b) => b.code === pickedBay))) pick(null)
  }
  /** A move or a resize: kept (one undo step) and said, or refused in the notice with the section or block left where it was. */
  const keep = (edit: Edit | null, id: string) => {
    if (!edit) return
    if (edit.problem) return setNotice({ text: edit.problem, rego: edit.rego })
    apply(edit.layout)
    const now = thingIn(edit.layout, id)!
    setSaid(now.at !== thingIn(draft, id)!.at ? `${now.title} moved.` : `${now.title} is now ${now.size}.`)
  }
  // A drop picks the section or block (its controls show by themselves on a phone), then keeps or refuses the change.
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
  // Someone else saved this yard while it was open here. An untouched draft takes theirs (never mid-drag: the drop is worked out from the
  // draft it began on); a changed one is kept, with a warning that Save would replace theirs.
  const moved = base !== null && !busy && !sameLayout(saved, base)
  const untouched = moved && (sameLayout(draft, base) || sameLayout(draft, saved))
  const stale = moved && !untouched
  if (base === null) setBase(saved)
  else if (untouched && !drag) {
    setBase(saved)
    setDraft(saved)
    setPast([])
    setFitTo(null)
    setNotice(null)
    if ((selected && !thingIn(saved, selected)) || (pickedBay && !saved.slots.some((b) => b.code === pickedBay))) pick(null)
  }
  useEffect(() => {
    if (!focusBlock.current) return
    wrap.current?.querySelector<SVGGElement>(`[data-block="${focusBlock.current}"]`)?.focus({ preventScroll: true })
    focusBlock.current = null
  })
  // A tap or click on the empty map (not a section, block, bay or handle) puts the selection down. A pan is not a tap: its click never gets here.
  const onMapClick = (e: MouseEvent<HTMLDivElement>) => {
    const t = e.target
    if (!(t instanceof Element) || !t.closest('[data-map]') || t.closest('[data-section], [data-block], [data-bay], [data-handle]')) return
    if (selected || pickedBay) pick(null)
  }
  const onArrow = (id: string, key: ArrowKey, shift: boolean) => {
    const across = key === 'ArrowLeft' || key === 'ArrowRight'
    const sign = key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 1
    const axis = across ? 'x' : 'y'
    const s = draft.sections.find((x) => x.id === id)
    if (!s) {
      const by = sign * BLOCK_STEP
      return keep(shift ? resizeBlock(draft, id, axis, by) : moveBlock(draft, id, across ? by : 0, across ? 0 : by), id)
    }
    if (!shift) return keep(moveSection(draft, id, across ? sign * MOVE_STEP : 0, across ? 0 : sign * MOVE_STEP), id)
    keep(resizeSection(draft, id, axis, s[resizeField(s, axis)] + sign, state.cars), id)
  }
  // While a drag is live the map shows where the section or block would land; the view keeps fitting the draft, so nothing rescales underfoot.
  const shown = drag?.edit?.layout ?? draft
  const held = drag ? { id: drag.grab.id, refused: Boolean(drag.edit?.problem) } : null
  const readout = readoutFor(drag, shown)
  const outline = { selected, onSelect: (id: string) => pick(id), held, onArrow }
  const outlines = (drawn: Drawn, fit: Fit, px: number) => (
    <>
      <SectionOutlines drawn={drawn} fit={fit} keysHintId={keysHintId} {...outline} />
      <BlockOutlines drawn={drawn} px={px} keysHintId={`${keysHintId}-block`} {...outline} />
    </>
  )
  const palette = <AddPalette wide={wide} onBlock={addBlock} onSection={addSection} sectionRef={addButton} />
  // The handles of the selected section or block (or the one being resized); hidden while a whole one is dragged.
  const handles = (drawn: Drawn, view: View) =>
    drag?.grab.kind === 'move' ? null : <SizeHandles drawn={drawn} pickedId={drag?.grab.id ?? selected} view={view} />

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
        {wide && palette}
        <div
          ref={wrap}
          {...handlers}
          onClick={onMapClick}
          // Escape on the map puts the selection down too (Escape in the open phone sheet folds it, as before).
          onKeyDown={(e) => {
            if (e.key === 'Escape' && (selected || pickedBay)) pick(null)
          }}
          className="relative min-h-0 min-w-0 flex-1 [-webkit-touch-callout:none]"
        >
          <p id={keysHintId} className="sr-only">
            Arrow keys move the section one bay. Shift and an arrow key changes its size.
          </p>
          <p id={`${keysHintId}-block`} className="sr-only">
            Arrow keys move the block. Shift and an arrow key stretches it.
          </p>
          <p aria-live="polite" className="sr-only">
            {said}
          </p>
          {draft.slots.length || draft.blocks.length ? (
            <BayMap
              fill
              exact
              slots={shown.slots}
              sections={shown.sections}
              blocks={shown.blocks}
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
          {!readout && (stale || problem || notice) && (
            <div className="pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-2">
              {stale && (
                <div role="alert" className="pointer-events-auto grid max-w-lg gap-2 rounded-md border border-alert bg-surface px-3 py-2">
                  <p className="font-semibold text-alert">Someone else saved this yard while you were editing. Your changes are not saved yet.</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={BTN} onClick={lookAgain} disabled={busy}>
                      Look again
                    </button>
                    <button type="button" className={BTN} onClick={() => void save(true)} disabled={busy || problem !== null}>
                      Save mine anyway
                    </button>
                  </div>
                  <p className="text-sm text-ink-muted">Look again drops your changes and shows theirs. Save mine anyway replaces theirs with yours.</p>
                </div>
              )}
              {(problem || notice) && (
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
              )}
            </div>
          )}
        </div>
        {!wide && palette}

        <section
          aria-label={block ? 'Block controls' : 'Section controls'}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && open) {
              setOpen(false)
              toggle.current?.focus()
            }
          }}
          className="max-h-[60dvh] shrink-0 overflow-y-auto rounded-t-lg border-t border-line bg-surface px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] lg:max-h-none lg:w-95 lg:rounded-none lg:border-t-0 lg:border-l lg:pt-4"
        >
          {section || block ? (
            <div className="grid gap-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="label">{block ? 'Selected block' : 'Section'}</p>
                  <h2 className="truncate font-display text-xl leading-[26px] font-semibold lg:text-[28px] lg:leading-8">{block ? KIND_WORDS[block.kind] : section?.name || 'Unnamed section'}</h2>
                  {section && <p className="text-ink-muted">{sectionSummary(section)}</p>}
                </div>
                <button
                  ref={toggle}
                  type="button"
                  aria-expanded={open}
                  aria-controls="section-controls"
                  aria-label={`${open ? 'Hide' : 'Show'} ${block ? 'block' : 'section'} controls`}
                  onClick={() => setOpen(!open)}
                  className={`${BTN_ICON} lg:hidden`}
                >
                  {open ? <ChevronDown className="size-5" aria-hidden /> : <ChevronUp className="size-5" aria-hidden />}
                </button>
              </div>
              <div id="section-controls" className={open ? '' : 'max-lg:hidden'}>
                {block && <BlockControls key={block.id} block={block} draft={draft} apply={apply} />}
                {section && <SectionControls section={section} draft={draft} apply={apply} pickedBay={pickedBay} nameRef={nameInput} />}
              </div>
            </div>
          ) : (
            <p className="flex min-h-11 items-center text-ink-muted">{wide ? 'Click' : 'Tap'} a block or a section to edit it.</p>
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
