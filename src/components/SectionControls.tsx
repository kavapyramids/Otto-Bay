import { Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, type Ref } from 'react'
import type { Section } from '../domain/types.ts'
import { MAX_BAY_NAME, removeBay, removeSection, setBayName, setSection, type YardLayout } from '../domain/yards.ts'
import { putBackBays, removedBays, setFace, sizeWords } from '../domain/yardEdit.ts'
import { BTN } from './TaskCard.tsx'

/** What a control may do to the draft. `guard` asks for the refusal when a car would be left without its bay; `coalesce` folds typing into one undo step. */
export type Apply = (next: YardLayout, how?: { guard?: boolean; coalesce?: string }) => void

const SQUARE = 'grid min-h-11 min-w-11 place-items-center rounded-sm border border-line bg-surface font-semibold text-ink hover:border-ink disabled:border-dashed disabled:text-ink-muted disabled:opacity-60'
const HEAD = 'label'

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
  const put = (next: Section, how?: { coalesce: string; guard?: boolean }) => apply(setSection(draft, next), how)
  const codeId = useId()
  const bay = pickedBay && draft.slots.some((b) => b.code === pickedBay && b.sectionId === s.id) ? pickedBay : null
  const bayName = draft.slots.find((b) => b.code === bay)?.name ?? ''
  const removed = removedBays(draft, s.id)
  const nose = s.facing === 'gate'
  // A picked bay's row comes first in the panel (first in the DOM, so Tab and screen readers reach it first) and is scrolled into view,
  // so on a phone it is never below the fold of the sheet.
  const bayRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (bay) bayRow.current?.scrollIntoView?.({ block: 'nearest' })
  }, [bay])

  return (
    <div className="grid gap-4">
      {bay && (
        <div ref={bayRow} className="grid grid-cols-[auto_1fr_auto] items-end gap-2">
          <span className="flex min-h-11 items-center gap-1 whitespace-nowrap">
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

      <div className="grid gap-1">
        <span className={HEAD}>Size</span>
        <p className="font-semibold">{sizeWords(s)}</p>
        <p className="text-sm text-ink-muted">
          Drag the section on the map to move it, and the handles on its end and bottom to change its size. On a phone, hold your finger on it first.
          <span className="hidden pointer-fine:inline"> With the section picked, the arrow keys move it and Shift with an arrow changes its size.</span> Big
          empty gaps between sections close up when you save.
        </p>
      </div>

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
