import type { KeyboardEvent } from 'react'
import { sectionSummary } from '../domain/yardEdit.ts'
import { BAY_PITCH, NAME_CHAR, type Drawn } from '../lib/mapDraw.ts'
import type { Fit, View } from '../lib/mapZoom.ts'

/**
 * The layout editor's drawing over the lot (Phase 25), under the bays: a faint dot grid at bay spacing and, round each section, a dashed
 * outline with a name chip. A section is a keyboard-reachable button. The picked one is a solid thick outline in teal on a halo with a
 * tinted fill: a different shape, so it never depends on colour alone. Taps on the bays themselves go to the bays (they are drawn later).
 * Phase 28: a section is also dragged (useSectionDrag finds it by `data-section`), drawn lifted, or dashed in the alert colour while a
 * drop would be refused; and the picked section's arrow keys move it one bay, with Shift change its size (`onArrow`). SizeHandles below.
 */
interface Props {
  drawn: Drawn
  fit: Fit
  selected: string | null
  onSelect: (sectionId: string) => void
  /** The section being dragged (Phase 28): drawn lifted, or dashed in the alert colour where it can't be dropped. */
  held?: { id: string; refused: boolean } | null
  /** An arrow key on the selected section: move it one bay, or with Shift change its size. */
  onArrow?: (sectionId: string, key: ArrowKey, shift: boolean) => void
  /** The id of the words that say what the arrow keys do, read on the selected section. */
  keysHintId?: string
}

export type ArrowKey = 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown'
const ARROW_KEYS: string[] = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']

/** Room round a block; a nose-in block has its row tags on the left, a side-on one has them above. */
const PAD = 5
const TAGS_PAD = 16

export default function SectionOutlines({ drawn, fit, selected, onSelect, held = null, onArrow, keysHintId }: Props) {
  const room = fit.room ?? 0
  const key = (id: string) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect(id)
    } else if (id === selected && onArrow && ARROW_KEYS.includes(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
      // Only on the section itself: a bay's own arrow keys (moving between bays) are on the bays, which this never wraps.
      e.preventDefault()
      onArrow(id, e.key as ArrowKey, e.shiftKey)
    }
  }
  return (
    <g>
      <pattern id="editGrid" width={BAY_PITCH} height={BAY_PITCH} patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="0.8" fill="var(--lot-line)" fillOpacity="0.5" />
      </pattern>
      {/* The grid covers the spare room round the yard too, so it reads as ground a section can be dragged onto. */}
      <rect x={fit.x - room * fit.w} y={fit.y - room * fit.h} width={fit.w * (1 + 2 * room)} height={fit.h * (1 + 2 * room)} fill="url(#editGrid)" pointerEvents="none" aria-hidden />
      {drawn.blocks.map((b) => {
        const s = b.section
        if (!s) return null
        const on = s.id === selected || s.id === held?.id
        const refused = s.id === held?.id && held.refused
        const lifted = s.id === held?.id
        const across = s.facing === 'gate'
        const left = across ? TAGS_PAD : PAD
        const top = across ? PAD : TAGS_PAD
        const outline = { x: b.x - left, y: b.y - top, width: b.w + left + PAD, height: b.h + top + PAD, rx: 7 }
        const chip = { x: b.nameX - 5, y: b.nameY - 11.5, width: b.label.length * NAME_CHAR + 10, height: 16, rx: 8 }
        return (
          <g
            key={b.key}
            data-section={s.id}
            role="button"
            tabIndex={0}
            aria-pressed={s.id === selected}
            aria-label={`${s.name} section, ${sectionSummary(s)}`}
            aria-describedby={s.id === selected ? keysHintId : undefined}
            onClick={() => onSelect(s.id)}
            onKeyDown={key(s.id)}
            className="cursor-pointer outline-none [&:focus-visible_.hit]:stroke-(--lot-name) [&:focus-visible_.hit]:stroke-[3px]"
          >
            {on && <rect {...outline} fill="none" stroke="var(--lot-halo)" strokeWidth={lifted ? 7 : 5} />}
            <rect
              {...outline}
              className={`hit section-hit ${on ? 'on' : ''}`}
              data-refused={refused || undefined}
              fill={refused ? 'var(--color-alert)' : on ? 'var(--lot-select)' : 'transparent'}
              fillOpacity={on ? (lifted ? 0.26 : 0.16) : 1}
              stroke={refused ? 'var(--color-alert)' : on ? 'var(--lot-select)' : 'var(--lot-line)'}
              strokeWidth={lifted ? 4 : on ? 2.6 : 1.2}
              strokeDasharray={refused ? '7 4' : on ? undefined : '5 4'}
            />
            <rect {...chip} className="section-chip" fill={on ? 'var(--lot-select)' : 'transparent'} fillOpacity={on ? 0.3 : 1} stroke={on ? 'none' : 'var(--lot-line)'} strokeWidth={1} />
          </g>
        )
      })}
    </g>
  )
}

/** A size handle is this many screen pixels square, at any zoom (WCAG target size, and a thumb). */
const HANDLE_PX = 44

/**
 * The selected section's two size handles (Phase 28), over the map: one on the end of its rows (x) and one on its bottom (y).
 * Plain boxes over the map's box, placed in % of the view, so each is 44 px on screen at any zoom, with a smaller pill inside.
 * Pointer only: the keyboard uses Shift and the arrow keys on the section, so the handles are hidden from screen readers.
 */
export function SizeHandles({ drawn, sectionId, view }: { drawn: Drawn; sectionId: string | null; view: View }) {
  const b = drawn.blocks.find((x) => x.key === sectionId)
  if (!b?.section) return null
  const spots = [
    { axis: 'x', cx: b.x + b.w + PAD, cy: b.y + b.h / 2, pill: 'h-8 w-4', cursor: 'cursor-ew-resize' },
    { axis: 'y', cx: b.x + b.w / 2, cy: b.y + b.h + PAD, pill: 'h-4 w-8', cursor: 'cursor-ns-resize' },
  ]
  return spots.map(({ axis, cx, cy, pill, cursor }) => (
    <div
      key={axis}
      aria-hidden
      data-handle={axis}
      data-for={b.key}
      className={`absolute grid -translate-x-1/2 -translate-y-1/2 touch-none place-items-center ${cursor}`}
      style={{ left: `${((cx - view.x) / view.w) * 100}%`, top: `${((cy - view.y) / view.h) * 100}%`, width: HANDLE_PX, height: HANDLE_PX }}
    >
      <span className={`${pill} rounded-full border-2 border-(--lot-halo) bg-(--lot-select) shadow-sm`} />
    </div>
  ))
}
