import { Trash2 } from 'lucide-react'
import { useEffect, useId, useRef, type Ref } from 'react'
import type { Section } from '../domain/types.ts'
import { MAX_BAY_NAME, removeBay, removeSection, setBayName, setSection, type YardLayout } from '../domain/yards.ts'
import { putBackBays, removedBays, setFace, sizeWords } from '../domain/yardEdit.ts'
import { BTN, BTN_DANGER, segment } from './buttons.ts'

/** What a control may do to the draft. `guard` asks for the refusal when a car would be left without its bay; `coalesce` folds typing into one undo step. */
export type Apply = (next: YardLayout, how?: { guard?: boolean; coalesce?: string }) => void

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
  const nameId = useId()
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
          <button type="button" className={BTN_DANGER} onClick={() => apply(removeBay(draft, bay), { guard: true })}>
            Remove bay
          </button>
        </div>
      )}
      <div className="grid gap-1">
        <label className="grid gap-1">
          <span className={HEAD}>Name</span>
          <input ref={nameRef} value={s.name} maxLength={40} aria-describedby={nameId} onChange={(e) => put({ ...s, name: e.target.value }, { coalesce: `name:${s.id}` })} />
        </label>
        <p id={nameId} className="text-sm text-ink-muted">
          Shown on the map and in the bay list.
        </p>
      </div>
      <div className="grid gap-1">
        <label className="grid gap-1">
          <span className={HEAD}>Section letter</span>
          {/* A new letter renames every bay, so one with a car in it is refused at once; the letter is selected on focus so it can be typed over. */}
          <input
            value={s.prefix}
            maxLength={1}
            aria-describedby={codeId}
            className="w-22 font-mono uppercase"
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => put({ ...s, prefix: e.target.value.toUpperCase() }, { coalesce: `letter:${s.id}`, guard: true })}
          />
        </label>
        <p id={codeId} className="text-sm text-ink-muted">
          Starts every bay code here, like M1-3. Changing it renames the bays.
        </p>
      </div>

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
              className={`${segment(on, true)} flex items-center justify-center gap-2 px-2`}
            >
              {icon}
              {text}
            </button>
          ))}
        </div>
        <p className="text-sm text-ink-muted">Which way cars sit in the bays on the map.</p>
      </div>

      <div className="grid gap-1">
        <span className={HEAD}>Size</span>
        <p className="font-semibold">{sizeWords(s)}</p>
        <p className="text-sm text-ink-muted">
          Drag the handles on the map to change it.
          <span className="pointer-fine:hidden"> On a phone, hold your finger on the section first.</span>
          <span className="hidden pointer-fine:inline"> With the section picked, the arrow keys move it and Shift with an arrow changes its size.</span>
        </p>
      </div>

      {removed > 0 && (
        <div>
          <button type="button" className={BTN} onClick={() => apply(putBackBays(draft, s.id))}>
            Put back removed bays
          </button>
        </div>
      )}

      {/* Last, so it is never hit on the way to something else. Undo brings the section back, so it does not ask first. */}
      <button type="button" className={`${BTN_DANGER} flex w-full items-center justify-center gap-2`} onClick={() => apply(removeSection(draft, s.id), { guard: true })}>
        <Trash2 className="size-5" aria-hidden />
        Remove section
      </button>
    </div>
  )
}
