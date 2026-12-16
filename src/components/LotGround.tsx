import { memo, useMemo } from 'react'
import type { Drawn, DrawnBay } from '../lib/mapDraw.ts'
import type { View } from '../lib/mapZoom.ts'
import BlockArt, { BlockPatterns } from './BlockArt.tsx'

/**
 * The ground of the yard map (Phase 25): the lot's slab with its texture, the worn painted bay lines, wheel stops, aisle arrows,
 * section names and row tags. It never changes while someone pans or zooms, so React draws it once per layout (memo).
 * Everything cheap on purpose: the texture is tiled patterns defined once, the wear is one mask, no per-bay filters, and the
 * words are drawn outside the mask so they stay sharp. The colours are the --lot-* tokens (index.css), switched by the theme.
 */

/** Painted lines are 1.35 wide; a nose-in bay is 26 across and its lines sit 1 outside it. */
const LINE_W = 1.35

const noise = (id: string, freq: string, octaves: number, seed: number, tile: number, matrix: string) => (
  <filter key={id} id={id} filterUnits="userSpaceOnUse" x="0" y="0" width={tile} height={tile}>
    <feTurbulence type="fractalNoise" baseFrequency={freq} numOctaves={octaves} seed={seed} stitchTiles="stitch" />
    <feColorMatrix type="matrix" values={matrix} />
  </filter>
)
const tile = (id: string, filter: string, size: number) => (
  <pattern key={id} id={id} width={size} height={size} patternUnits="userSpaceOnUse">
    <rect width={size} height={size} filter={`url(#${filter})`} />
  </pattern>
)

/** The shared pieces, drawn once inside the map's svg: texture tiles, the oil stain, and the top-down car every bay reuses. */
export function LotDefs() {
  return (
    <defs>
      {noise('lotGrainWhiteF', '1.15', 2, 4, 96, '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  2.2 0 0 0 -1.12')}
      {noise('lotGrainBlackF', '0.9', 2, 9, 96, '0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -1.15')}
      {noise('lotPatchLightF', '0.018 0.03', 3, 2, 240, '0 0 0 0 0.62  0 0 0 0 0.72  0 0 0 0 0.78  1.4 0 0 0 -0.55')}
      {noise('lotPatchDarkF', '0.02 0.035', 3, 5, 240, '0 0 0 0 0.45  0 0 0 0 0.52  0 0 0 0 0.57  1.5 0 0 0 -0.6')}
      {noise('lotWearF', '0.62 0.5', 3, 11, 96, '0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  4 0 0 0 -0.6')}
      {tile('lotGrainWhite', 'lotGrainWhiteF', 96)}
      {tile('lotGrainBlack', 'lotGrainBlackF', 96)}
      {tile('lotPatchLight', 'lotPatchLightF', 240)}
      {tile('lotPatchDark', 'lotPatchDarkF', 240)}
      {tile('lotWearTile', 'lotWearF', 96)}
      {/* Taken bays while a bay is being picked: hatched, so they differ by pattern as well as by fading. */}
      <pattern id="lotTaken" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <path d="M0 0V6" stroke="var(--lot-name)" strokeWidth="2" />
      </pattern>
      <BlockPatterns />
      <radialGradient id="lotOil">
        <stop offset="0" stopColor="#05090c" stopOpacity="0.4" />
        <stop offset="0.6" stopColor="#05090c" stopOpacity="0.16" />
        <stop offset="1" stopColor="#05090c" stopOpacity="0" />
      </radialGradient>
      {/* A car seen from above, nose to the right, 40 by 19: no shadow, a thin outline, plain glass and small mirrors (Phase 30, option A). The paint and the edge colour come from --car-paint, --car-edge and --car-glass on the <use>. */}
      <g id="carBody">
        <g fill="#0a0f13">
          <rect x="-14.5" y="-12.2" width="8" height="4.4" rx="1.4" />
          <rect x="8.5" y="-12.2" width="8" height="4.4" rx="1.4" />
          <rect x="-14.5" y="7.8" width="8" height="4.4" rx="1.4" />
          <rect x="8.5" y="7.8" width="8" height="4.4" rx="1.4" />
        </g>
        <rect x="-20" y="-9.6" width="40" height="19.2" rx="7.8" strokeWidth="1.1" style={{ fill: 'var(--car-paint)', stroke: 'var(--car-edge)' }} />
        <g fill="#000" style={{ fillOpacity: 'var(--car-glass)' }}>
          <path d="M5.5 -7.6L12.6 -5.6V5.6L5.5 7.6Z" />
          <path d="M-8.6 -7.2L-14.6 -5.2V5.2L-8.6 7.2Z" />
        </g>
        <ellipse cx="6.3" cy="-10.4" rx="1.8" ry="1.1" strokeWidth="0.6" style={{ fill: 'var(--car-paint)', stroke: 'var(--car-edge)' }} />
        <ellipse cx="6.3" cy="10.4" rx="1.8" ry="1.1" strokeWidth="0.6" style={{ fill: 'var(--car-paint)', stroke: 'var(--car-edge)' }} />
        <g fill="#ffe9a8">
          <rect x="17.2" y="-6.6" width="1.8" height="3.2" rx="0.8" />
          <rect x="17.2" y="3.4" width="1.8" height="3.2" rx="0.8" />
        </g>
        <g fill="#ff6b6b">
          <rect x="-19" y="-6.6" width="1.6" height="3" rx="0.7" />
          <rect x="-19" y="3.6" width="1.6" height="3" rx="0.7" />
        </g>
      </g>
    </defs>
  )
}

/** The painted lines of one bay: its two sides and its back (the back is where the wheel stop is). Neighbours share a line, so it is drawn twice in one path, which costs nothing. */
function bayLines(b: DrawnBay): string {
  const { x, y, w, h } = b
  if (b.slot.vertical) return `M${x - 1} ${y + h}V${y}H${x + w + 1}V${y + h}`
  if (b.back === 'left') return `M${x + w} ${y - 1}H${x}V${y + h + 1}H${x + w}`
  if (b.back === 'right') return `M${x} ${y - 1}H${x + w}V${y + h + 1}H${x}`
  return `M${x} ${y}h${w}v${h}h${-w}z`
}

/** A wheel stop: a short bar just inside the back of the bay. */
function stopRect(b: DrawnBay): string {
  const { x, y, w } = b
  if (b.slot.vertical) return `M${x + 7.5} ${y + 4}h11v2.1h-11z`
  const sx = b.back === 'left' ? x + 4 : x + w - 6.1
  return `M${sx} ${y + 7.5}h2.1v11h-2.1z`
}

const arrowPath = (a: { x: number; y: number; dir: 'right' | 'down' }) =>
  a.dir === 'right'
    ? `M${a.x - 7} ${a.y}H${a.x + 6}M${a.x + 2} ${a.y - 3.2}L${a.x + 6} ${a.y}L${a.x + 2} ${a.y + 3.2}`
    : `M${a.x} ${a.y - 7}V${a.y + 6}M${a.x - 3.2} ${a.y + 2}L${a.x} ${a.y + 6}L${a.x + 3.2} ${a.y + 2}`

const FONT_NAME = 12
const FONT_TAG = 7.6

interface LotGroundProps {
  drawn: Drawn
  /** The whole yard as fitted to the box: the slab fills it, so the map always looks like a lot, not a floating drawing. */
  fit: View
}

function LotGround({ drawn, fit }: LotGroundProps) {
  const paths = useMemo(
    () => ({
      lines: drawn.bays.map(bayLines).join(''),
      stops: drawn.bays.map(stopRect).join(''),
      arrows: drawn.arrows.map(arrowPath).join(''),
    }),
    [drawn],
  )
  const { x, y, w, h } = fit
  const cx = (f: number) => x + w * f
  const cy = (f: number) => y + h * f
  return (
    <g aria-hidden pointerEvents="none">
      <rect x={x} y={y} width={w} height={h} className="lot-slab" fill="var(--lot-slab)" />
      <g className="lot-deco">
        <rect x={x} y={y} width={w} height={h} fill="url(#lotPatchLight)" style={{ opacity: 'var(--lot-patch-light-o)' }} />
        <rect x={x} y={y} width={w} height={h} fill="url(#lotPatchDark)" style={{ opacity: 'var(--lot-patch-dark-o)' }} />
        <g fill="none" stroke="#aab9c0" strokeWidth="0.7" style={{ opacity: 'var(--lot-joint-o)' }}>
          <path d={`M${cx(0.2)} ${y}V${y + h}M${cx(0.5)} ${y}V${y + h}M${cx(0.8)} ${y}V${y + h}M${x} ${cy(0.34)}H${x + w}M${x} ${cy(0.72)}H${x + w}`} />
        </g>
        <g fill="url(#lotOil)" style={{ opacity: 'var(--lot-oil-o)' }}>
          <ellipse cx={cx(0.3)} cy={cy(0.42)} rx="28" ry="13" />
          <ellipse cx={cx(0.8)} cy={cy(0.82)} rx="21" ry="10.5" />
        </g>
        <rect x={x} y={y} width={w} height={h} fill="url(#lotGrainBlack)" style={{ opacity: 'var(--lot-grain-dark-o)' }} />
        <rect x={x} y={y} width={w} height={h} fill="url(#lotGrainWhite)" style={{ opacity: 'var(--lot-grain-light-o)' }} />
        <path
          d={`M${x + 6} ${y + h - 20}l9 -6l7 3l11 -9l5 2M${cx(0.62)} ${y + 8}l-4 9l5 6l-3 9M${x + w - 12} ${y + h - 8}l-6 -10l4 -7`}
          fill="none"
          strokeWidth="0.5"
          strokeLinejoin="round"
          style={{
            stroke: 'var(--lot-crack)',
            strokeOpacity: 'var(--lot-crack-o)',
          }}
        />
        <rect x={x + 6} y={y + 6} width={w - 12} height={h - 12} rx="8" fill="none" strokeWidth="0.9" stroke="var(--lot-kerb)" />
      </g>
      {drawn.yardBlocks.map((b) => (
        <BlockArt key={b.id} block={b} />
      ))}
      <mask id="lotWear" maskUnits="userSpaceOnUse" x={x - 20} y={y - 20} width={w + 40} height={h + 40}>
        <rect x={x - 20} y={y - 20} width={w + 40} height={h + 40} fill="url(#lotWearTile)" />
      </mask>
      <g mask="url(#lotWear)" className="lot-lines" stroke="var(--lot-line)" fill="none">
        <path d={paths.lines} strokeWidth={LINE_W} />
        <path d={paths.arrows} strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" strokeOpacity="0.55" stroke="var(--lot-label)" />
        <path d={paths.stops} stroke="none" fill="var(--lot-line)" fillOpacity="0.75" />
      </g>
      {drawn.blocks.map((b) =>
        b.section ? (
          <g key={b.key}>
            <text x={b.nameX} y={b.nameY} fontSize={FONT_NAME} className="font-display lot-text" fontWeight={600} fill="var(--lot-name)">
              {b.label}
            </text>
            {b.tags.map((t) => (
              <text key={t.text} x={t.x} y={t.y} textAnchor={t.anchor} fontSize={FONT_TAG} className="font-mono lot-text" fontWeight={600} fill="var(--lot-label)">
                {t.text}
              </text>
            ))}
          </g>
        ) : null,
      )}
    </g>
  )
}

export default memo(LotGround)
