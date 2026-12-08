import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus, Trash2 } from 'lucide-react'
import { useId, useMemo, type Ref } from 'react'
import type { Section } from '../domain/types.ts'
import { FENCE, MAX_BAYS, MAX_BAY_NAME, MAX_ROWS, removeBay, removeSection, setBayName, setSection, type YardLayout } from '../domain/yards.ts'
import { moveSection, putBackBays, removedBays, setFace, stepSection, type Direction } from '../domain/yardEdit.ts'
import { BTN } from './TaskCard.tsx'

/** What a control may do to the draft. `guard` asks for the refusal when a car would be left without its bay; `coalesce` folds typing into one undo step. */
export type Apply = (next: YardLayout, how?: { guard?: boolean; coalesce?: string }) => void

const SQUARE = 'grid min-h-11 min-w-11 place-items-center rounded-sm border border-line bg-surface font-semibold text-ink hover:border-ink disabled:border-dashed disabled:text-ink-muted disabled:opacity-60'
const HEAD = 'label'

interface StepperProps {
  label: string
  /** "row" and "rows", for the button names "Fewer rows" and "More rows". */
  noun: string
  value: number
  canLess: boolean
  canMore: boolean
  onStep: (delta: 1 | -1) => void
}

/** A number with minus and plus. The value is announced politely when it changes. */
function Stepper({ label, noun, value, canLess, canMore, onStep }: StepperProps) {
  return (
    <div role="group" aria-label={label} className="grid gap-1">
      <span className={HEAD} aria-hidden>
        {label}
      </span>
      <div className="grid grid-cols-[2.75rem_1fr_2.75rem] divide-x divide-line overflow-hidden rounded-sm border border-line bg-surface">
        <button type="button" aria-label={`Fewer ${noun}`} disabled={!canLess} onClick={() => onStep(-1)} className="grid min-h-11 place-items-center hover:bg-surface-alt disabled:opacity-40 focus-visible:-outline-offset-2">
          <Minus className="size-5" aria-hidden />
        </button>
        <output aria-live="polite" className="grid place-items-center font-display text-lg font-semibold">
          {value}
        </output>
        <button type="button" aria-label={`More ${noun}`} disabled={!canMore} onClick={() => onStep(1)} className="grid min-h-11 place-items-center hover:bg-surface-alt disabled:opacity-40 focus-visible:-outline-offset-2">
          <Plus className="size-5" aria-hidden />
        </button>
      </div>
    </div>
  )
}

const ARROWS: [Direction, typeof ArrowUp, string][] = [
  ['left', ArrowLeft, 'Move left one bay'],
  ['up', ArrowUp, 'Move up one bay'],
  ['down', ArrowDown, 'Move down one bay'],
  ['right', ArrowRight, 'Move right one bay'],
]

const NOSE = (
  <svg viewBox="0 0 32 24" className="h-6 w-8" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="2" width="8" height="20" rx="1.5" />
    <rect x="21" y="2" width="8" height="20" rx="1.5" />
  </svg>
)
const SIDE = (
  <svg viewBox="0 0 32 24" className="h-6 w-8" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="2" y="3" width="28" height="7" rx="1.5" />
    <rect x="2" y="14" width="28" height="7" rx="1.5" />
  </svg>
)

interface Props {
  section: Section
  draft: YardLayout
  apply: Apply
  /** The bay tapped on the map, shown with its own Remove bay button when it belongs to this section. */
  pickedBay: string | null
  nameRef: Ref<HTMLInputElement>
}

/** One section's controls: the same on the phone's bottom sheet and the laptop's side panel. */
export default function SectionControls({ section: s, draft, apply, pickedBay, nameRef }: Props) {
  const fence = s.prefix === FENCE
  const maxRows = fence ? 1 : MAX_ROWS
  const moves = useMemo(() => ARROWS.map(([dir]) => moveSection(draft, s.id, dir)), [draft, s.id])
  const put = (next: Section, how?: { coalesce: string; guard?: boolean }) => apply(setSection(draft, next), how)
  const codeId = useId()
  const step = (field: 'rows' | 'bays') => (delta: 1 | -1) => {
    const next = stepSection(draft, s.id, field, delta)
    if (next) apply(next, { guard: delta < 0 })
  }
  const bay = pickedBay && draft.slots.some((b) => b.code === pickedBay && b.sectionId === s.id) ? pickedBay : null
  const bayName = draft.slots.find((b) => b.code === bay)?.name ?? ''
  const removed = removedBays(draft, s.id)
  const nose = s.facing === 'gate'

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-[1fr_auto_auto] items-end gap-2">
        <label className="grid gap-1">
          <span className={HEAD}>Name</span>
          <input ref={nameRef} value={s.name} maxLength={40} onChange={(e) => put({ ...s, name: e.target.value }, { coalesce: `name:${s.id}` })} />
        </label>
        <label className="grid gap-1">
          <span className={HEAD}>Section letter</span>
          {/* A new letter renames every bay, so one with a car in it is refused at once; the letter is selected on focus so it can be typed over. */}
          <input
            value={s.prefix}
            maxLength={1}
            aria-describedby={codeId}
            className="w-20 font-mono uppercase"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => put({ ...s, prefix: e.target.value.toUpperCase() }, { coalesce: `letter:${s.id}`, guard: true })}
          />
        </label>
        <button type="button" aria-label="Remove section" className={`${SQUARE} text-alert`} onClick={() => apply(removeSection(draft, s.id), { guard: true })}>
          <Trash2 className="size-5" aria-hidden />
        </button>
      </div>
      <p id={codeId} className="-mt-2 text-sm text-ink-muted">
        The letter starts every bay code here (M1-3). Changing it renames the bays. L is the fence, a single row.
      </p>

      <div role="group" aria-label="Bays face" className="grid gap-1">
        <span className={HEAD} aria-hidden>
          Bays face
        </span>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['nose', 'Nose in', NOSE, nose],
              ['side', 'Side on', SIDE, !nose],
            ] as const
          ).map(([face, text, icon, on]) => (
            <button
              key={face}
              type="button"
              aria-pressed={on}
              onClick={() => put(setFace(s, face))}
              className={`flex min-h-11 items-center justify-center gap-2 rounded-sm border-2 px-2 font-semibold ${on ? 'border-brand-text bg-surface-alt text-brand-text' : 'border-line bg-surface text-ink hover:border-ink'}`}
            >
              {icon}
              {text}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Stepper label="Rows" noun="rows" value={s.rows} canLess={s.rows > 1} canMore={s.rows < maxRows} onStep={step('rows')} />
        <Stepper label="Bays in each row" noun="bays in each row" value={s.bays} canLess={s.bays > 1} canMore={s.bays < MAX_BAYS} onStep={step('bays')} />
      </div>

      <div role="group" aria-label="Move the section" className="flex items-center justify-between gap-2">
        <span className="label" aria-hidden>
          Move one bay
        </span>
        <div className="flex gap-2">
          {ARROWS.map(([dir, Icon, name], i) => (
            <button key={dir} type="button" aria-label={name} disabled={!moves[i]} className={SQUARE} onClick={() => moves[i] && apply(moves[i])}>
              <Icon className="size-5" aria-hidden />
            </button>
          ))}
        </div>
      </div>

      {bay && (
        <div className="grid grid-cols-[auto_1fr_auto] items-end gap-2">
          <span className="grid min-h-11 items-center">
            Bay <span className="font-mono font-semibold">{bay}</span>
          </span>
          <label className="grid gap-1">
            <span className={HEAD}>Bay name</span>
            <input
              value={bayName}
              maxLength={MAX_BAY_NAME}
              placeholder="Optional"
              autoComplete="off"
              onChange={(e) => apply(setBayName(draft, bay, e.target.value), { coalesce: `bay-name:${bay}` })}
            />
          </label>
          <button type="button" className={`${BTN} min-h-11`} onClick={() => apply(removeBay(draft, bay), { guard: true })}>
            Remove bay
          </button>
        </div>
      )}
      {removed > 0 && (
        <div>
          <button type="button" className={`${BTN} min-h-11`} onClick={() => apply(putBackBays(draft, s.id))}>
            Put back removed bays
          </button>
        </div>
      )}
    </div>
  )
}
