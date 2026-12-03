import { useState } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router'
import PageHead from '../components/PageHead.tsx'
import BayMap from '../components/BayMap.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { canEditYards } from '../domain/permissions.ts'
import type { Facing, Section } from '../domain/types.ts'
import { FENCE, MAX_BAYS, MAX_ROWS, addBay, layoutOf, layoutProblem, moveFirst, removeBay, removeSection, setSection, strandedCar, type YardLayout } from '../domain/yards.ts'
import { useApp, useMe } from '../state.tsx'

const FACING_LABELS: Record<Facing, string> = { gate: 'To the gate', left: 'Left (side-on)', right: 'Right (side-on)' }
/** Letters offered for a new section; L is left out because it means the fence (one line of L-1, L-2 bays). */
const NEW_LETTERS = 'ABCDEFGHIJKMNOPQRSTUVWXYZ'

/** The yard layout editor (Phase 6), for the groomers, Tracy and RJ (Phase 12). Desktop-first; the rules are in src/domain/yards.ts. */
export default function YardEditor() {
  const { state } = useApp()
  const me = useMe()
  const [params, setParams] = useSearchParams()
  if (!canEditYards(me)) return <Navigate to="/office" replace />
  const asked = params.get('yard')
  const yardId = state.yards.some((y) => y.id === asked) ? asked! : state.yards[0].id

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHead title="Yard layouts" note="Change where the bays are. Saving updates the map for everyone.">
        <Link to={`/yards?yard=${encodeURIComponent(yardId)}`} className={`${BTN} inline-flex min-h-11 items-center`}>
          Back to the map
        </Link>
      </PageHead>
      <div role="group" aria-label="Pick a yard" className="flex gap-1 border-b border-line">
        {state.yards.map((y) => (
          <button
            key={y.id}
            type="button"
            aria-pressed={y.id === yardId}
            onClick={() => setParams({ yard: y.id }, { replace: true })}
            className={`-mb-px min-h-11 border-b-2 px-3 py-2 font-semibold ${y.id === yardId ? 'border-brand text-ink' : 'border-transparent text-ink-muted hover:text-ink'}`}
          >
            {y.name}
          </button>
        ))}
      </div>
      {/* A fresh draft for each yard. */}
      <LayoutForm key={yardId} yardId={yardId} />
    </div>
  )
}

function LayoutForm({ yardId }: { yardId: string }) {
  const { state, act, busy } = useApp()
  const me = useMe()
  // ponytail: the draft is taken once; a save from another device while editing is overwritten by this one.
  const [draft, setDraft] = useState<YardLayout>(() => layoutOf(state, yardId))
  const [picked, setPicked] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const saved = layoutOf(state, yardId)
  const problem = layoutProblem(draft, state.cars)
  const changed = JSON.stringify(draft) !== JSON.stringify(saved)

  const change = (next: YardLayout) => {
    setDraft(next)
    setNotice(null)
  }
  // Removing a bay or a section with a car in it is refused straight away, not left for Save.
  const remove = (next: YardLayout) => {
    const car = strandedCar(next, state.cars)
    if (car) setNotice(moveFirst(car))
    else change(next)
  }

  function addSection() {
    const used = new Set(draft.sections.map((s) => s.prefix))
    const prefix = [...NEW_LETTERS].find((p) => !used.has(p)) ?? 'A'
    const bottom = Math.max(0, ...draft.slots.map((s) => s.y + 44))
    const section: Section = { id: crypto.randomUUID(), yardId, name: 'New section', prefix, rows: 1, bays: 4, facing: 'gate', x: 14, y: bottom + 40 }
    change(setSection(draft, section))
  }

  async function save() {
    if (await act((store) => store.saveYardLayout(me.id, draft))) setNotice('Saved. The map is updated for everyone.')
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-8 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
      <div className="space-y-4">
        <label className="grid gap-1">
          <span className="label">Yard name</span>
          <input value={draft.name} maxLength={30} onChange={(e) => change({ ...draft, name: e.target.value })} />
        </label>

        {draft.sections.map((s) => (
          <SectionFields
            key={s.id}
            section={s}
            onChange={(next) => change(setSection(draft, next))}
            onAddBay={() => change(addBay(draft, s.id))}
            onRemove={() => remove(removeSection(draft, s.id))}
          />
        ))}
        <button type="button" className={BTN} onClick={addSection}>
          Add a section
        </button>

        <div className="space-y-2 border-t border-line pt-4">
          {problem && (
            <p role="alert" className="font-semibold text-alert">
              {problem}
            </p>
          )}
          <p role="status" className="font-semibold">
            {notice}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} disabled={busy || !changed || problem !== null} onClick={() => void save()}>
              {busy ? 'Saving…' : 'Save layout'}
            </button>
            <button type="button" className={BTN} disabled={!changed} onClick={() => change(saved)}>
              Undo changes
            </button>
          </div>
        </div>
      </div>

      <section aria-labelledby="preview-heading" className="space-y-3">
        <h2 id="preview-heading" className="font-display text-xl font-semibold">
          Preview: {draft.name || 'this yard'} ({draft.slots.length} bays)
        </h2>
        {draft.slots.length ? (
          <BayMap
            slots={draft.slots}
            sections={draft.sections}
            cars={state.cars}
            tasks={state.tasks}
            label={`Preview of ${draft.name}`}
            picked={picked}
            onPick={(slot) => setPicked(slot.code)}
          />
        ) : (
          <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays yet. Add a section.</p>
        )}
        {picked && draft.slots.some((s) => s.code === picked) ? (
          <p className="flex flex-wrap items-center gap-3">
            <span>
              Bay <span className="font-mono font-semibold">{picked}</span>
            </span>
            <button type="button" className={BTN} onClick={() => remove(removeBay(draft, picked))}>
              Remove this bay
            </button>
          </p>
        ) : (
          <p className="text-sm text-ink-muted">Tap a bay in the preview to remove it.</p>
        )}
      </section>
    </div>
  )
}

interface SectionFieldsProps {
  section: Section
  onChange: (section: Section) => void
  onAddBay: () => void
  onRemove: () => void
}

/** One section's settings. Number fields that are cleared count as 0, which the rules then explain. */
function SectionFields({ section: s, onChange, onAddBay, onRemove }: SectionFieldsProps) {
  const num = (field: 'rows' | 'bays' | 'x' | 'y') => (e: { target: { value: string } }) => onChange({ ...s, [field]: Math.trunc(Number(e.target.value)) || 0 })
  const isFence = s.prefix === FENCE
  return (
    <fieldset className="space-y-3 rounded-md border border-line bg-surface p-4">
      <legend className="px-1 font-display text-lg font-semibold">{s.name || 'Unnamed section'}</legend>
      <div className="grid grid-cols-2 gap-3">
        <label className="col-span-2 grid gap-1">
          <span className="label">Name</span>
          <input value={s.name} maxLength={40} onChange={(e) => onChange({ ...s, name: e.target.value })} />
        </label>
        <label className="grid gap-1">
          <span className="label">Letter</span>
          <input value={s.prefix} maxLength={1} className="font-mono uppercase" onChange={(e) => onChange({ ...s, prefix: e.target.value.toUpperCase() })} />
        </label>
        <label className="grid gap-1">
          <span className="label">Cars face</span>
          <select value={s.facing} onChange={(e) => onChange({ ...s, facing: e.target.value as Facing })}>
            {(Object.keys(FACING_LABELS) as Facing[]).map((f) => (
              <option key={f} value={f}>
                {FACING_LABELS[f]}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Rows</span>
          <input type="number" min={1} max={isFence ? 1 : MAX_ROWS} value={s.rows} onChange={num('rows')} />
        </label>
        <label className="grid gap-1">
          <span className="label">Bays a row</span>
          <input type="number" min={1} max={MAX_BAYS} value={s.bays} onChange={num('bays')} />
        </label>
        <label className="grid gap-1">
          <span className="label">From the left</span>
          <input type="number" step={10} value={s.x} onChange={num('x')} />
        </label>
        <label className="grid gap-1">
          <span className="label">From the top</span>
          <input type="number" step={10} value={s.y} onChange={num('y')} />
        </label>
      </div>
      <p className="text-sm text-ink-muted">Changing the size or place redraws this section's bays.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} onClick={onAddBay} aria-label={`Add a bay to ${s.name || 'this section'}`}>
          Add a bay
        </button>
        <button type="button" className={BTN} onClick={onRemove} aria-label={`Remove section ${s.name || ''}`.trim()}>
          Remove section
        </button>
      </div>
    </fieldset>
  )
}
