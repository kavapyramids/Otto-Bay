import type { YardBlock } from '../domain/types.ts'

/**
 * Roads, footpaths, buildings and fences on the yard map (Phase 37): part of the lot's ground, under the bays, drawing only.
 * Each kind has its own shape and pattern, so none depends on colour: a road has a dashed centre line, a footpath is paved, a
 * building has a slanted roof, and a fence has posts that stick out. The colours mix the --lot-* tokens, so they follow the theme.
 */

const mix = (percent: number) => `color-mix(in srgb, var(--lot-label) ${percent}%, var(--lot-slab))`
const ROAD = mix(16)

/** The paving and the roof tiles, for LotDefs. */
export function BlockPatterns() {
  return (
    <>
      <pattern id="lotPaving" width="8" height="6" patternUnits="userSpaceOnUse">
        <rect width="8" height="6" style={{ fill: mix(24) }} />
        <path d="M0 .5H8M4 .5V6" stroke="var(--lot-label)" strokeWidth="0.7" fill="none" />
      </pattern>
      <pattern id="lotRoof" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="6" height="6" style={{ fill: mix(22) }} />
        <path d="M0 0V6" stroke="var(--lot-label)" strokeWidth="1.1" opacity="0.8" />
      </pattern>
    </>
  )
}

/** The eave round a building's roof. */
const EAVE = 4
/** A fence has a post about this often. */
const POST_EVERY = 12
/** Outfit 600 at the name sizes here is about this wide a letter. */
const NAME_CHAR = 5.2

function Shape({ b }: { b: YardBlock }) {
  const { x, y, w, h } = b
  const wide = w >= h
  const box = { x, y, width: w, height: h }
  const middle = (inset: number) => (wide ? `M${x + inset} ${y + h / 2}H${x + w - inset}` : `M${x + w / 2} ${y + inset}V${y + h - inset}`)
  if (b.kind === 'road')
    return (
      <>
        <rect {...box} className="lot-block" style={{ fill: ROAD }} stroke="var(--lot-line)" strokeWidth="0.8" />
        {Math.max(w, h) > 12 && <path d={middle(6)} className="lot-block-line" stroke="var(--lot-label)" strokeWidth="1.6" strokeDasharray="9 7" />}
      </>
    )
  if (b.kind === 'footpath') return <rect {...box} rx="1.5" fill="url(#lotPaving)" stroke="var(--lot-line)" strokeWidth="0.9" />
  if (b.kind === 'building')
    return (
      <>
        <rect {...box} rx="2" className="lot-block" style={{ fill: mix(30) }} stroke="var(--lot-label)" strokeWidth="1.6" />
        {w > 2 * EAVE && h > 2 * EAVE && (
          <>
            <rect x={x + EAVE} y={y + EAVE} width={w - 2 * EAVE} height={h - 2 * EAVE} fill="url(#lotRoof)" stroke="var(--lot-line)" strokeWidth="0.8" />
            <path d={middle(EAVE)} className="lot-block-line" stroke="var(--lot-label)" />
          </>
        )}
      </>
    )
  const long = wide ? w : h
  const gaps = Math.max(1, Math.floor(long / POST_EVERY))
  const posts = Array.from({ length: gaps + 1 }, (_, i) => (i * long) / gaps - 1.6)
  return (
    <>
      <rect {...box} className="lot-block-bar" fill="var(--lot-label)" />
      {posts.map((at) => (
        <rect
          key={at}
          {...(wide ? { x: x + at, y: y - 2.6, width: 3.2, height: h + 5.2 } : { x: x - 2.6, y: y + at, width: w + 5.2, height: 3.2 })}
          rx="0.8"
          className="lot-block-bar"
          fill="var(--lot-label)"
          stroke="var(--lot-slab)"
          strokeWidth="0.6"
        />
      ))}
    </>
  )
}

/** One block with its name: in its middle, or under a fence. */
export default function BlockArt({ block: b }: { block: YardBlock }) {
  const cx = b.x + b.w / 2
  const cy = b.kind === 'fence' ? b.y + b.h + 9 : b.y + b.h / 2
  const name = b.name?.trim()
  return (
    <g data-yard-block={b.kind}>
      <Shape b={b} />
      {/* A plate in the road's colour, so the centre line never runs through the name. */}
      {name && b.kind === 'road' && (
        <rect x={cx - (name.length * NAME_CHAR) / 2 - 4} y={cy - 6} width={name.length * NAME_CHAR + 8} height="12" rx="3" className="lot-block-plate" style={{ fill: ROAD }} />
      )}
      {name && (
        <text
          x={cx}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          fontSize={b.kind === 'road' ? 9 : 8.5}
          className="font-display lot-text lot-block-name"
          fontWeight={600}
          fill="var(--lot-name)"
          stroke="var(--lot-slab)"
          strokeWidth="2.4"
          paintOrder="stroke"
        >
          {name}
        </text>
      )}
    </g>
  )
}
