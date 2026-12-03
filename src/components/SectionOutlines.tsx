import type { KeyboardEvent } from 'react'
import { sectionSummary } from '../domain/yardEdit.ts'
import { BAY_PITCH, NAME_CHAR, type Drawn } from '../lib/mapDraw.ts'
import type { View } from '../lib/mapZoom.ts'

/**
 * The layout editor's drawing over the lot (Phase 25), under the bays: a faint dot grid at bay spacing and, round each section, a dashed
 * outline with a name chip. A section is a keyboard-reachable button. The picked one is a solid thick outline in teal on a halo with a
 * tinted fill: a different shape, so it never depends on colour alone. Taps on the bays themselves go to the bays (they are drawn later).
 */
interface Props {
  drawn: Drawn
  fit: View
  selected: string | null
  onSelect: (sectionId: string) => void
}

/** Room round a block; a nose-in block has its row tags on the left, a side-on one has them above. */
const PAD = 5
const TAGS_PAD = 16

export default function SectionOutlines({ drawn, fit, selected, onSelect }: Props) {
  const key = (id: string) => (e: KeyboardEvent<SVGGElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      onSelect(id)
    }
  }
  return (
    <g>
      <pattern id="editGrid" width={BAY_PITCH} height={BAY_PITCH} patternUnits="userSpaceOnUse">
        <circle cx="1" cy="1" r="0.8" fill="var(--lot-line)" fillOpacity="0.5" />
      </pattern>
      <rect x={fit.x} y={fit.y} width={fit.w} height={fit.h} fill="url(#editGrid)" pointerEvents="none" aria-hidden />
      {drawn.blocks.map((b) => {
        const s = b.section
        if (!s) return null
        const on = s.id === selected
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
            aria-pressed={on}
            aria-label={`${s.name} section, ${sectionSummary(s)}`}
            onClick={() => onSelect(s.id)}
            onKeyDown={key(s.id)}
            className="cursor-pointer outline-none [&:focus-visible_.hit]:stroke-(--lot-name) [&:focus-visible_.hit]:stroke-[3px]"
          >
            {on && <rect {...outline} fill="none" stroke="var(--lot-halo)" strokeWidth={5} />}
            <rect
              {...outline}
              className={`hit section-hit ${on ? 'on' : ''}`}
              fill={on ? 'var(--lot-select)' : 'transparent'}
              fillOpacity={on ? 0.16 : 1}
              stroke={on ? 'var(--lot-select)' : 'var(--lot-line)'}
              strokeWidth={on ? 2.6 : 1.2}
              strokeDasharray={on ? undefined : '5 4'}
            />
            <rect {...chip} className="section-chip" fill={on ? 'var(--lot-select)' : 'none'} fillOpacity={on ? 0.3 : 1} stroke={on ? 'none' : 'var(--lot-line)'} strokeWidth={1} />
          </g>
        )
      })}
    </g>
  )
}
