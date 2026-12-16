import { Fragment, useEffect, useRef } from 'react'
import { carLabel } from '../domain/cars.ts'
import type { Car } from '../domain/types.ts'
import type { DrawnBay, Rect } from '../lib/mapDraw.ts'
import type { View } from '../lib/mapZoom.ts'
import { bayCode } from '../lib/slots.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useApp } from '../state.tsx'
import Drawer from './Drawer.tsx'
import { CarTop } from './LotBays.tsx'
import { BTN, BTN_MAIN } from './buttons.ts'

/** Above the map while a bay is being picked for a car. Focus lands on its words, so a screen reader says what to do next. */
export function MoveBanner({ car, onCancel }: { car: Car; onCancel: () => void }) {
  const words = useRef<HTMLParagraphElement>(null)
  useEffect(() => words.current?.focus(), [])
  return (
    <div className="flex items-center justify-between gap-3 rounded-md border-2 border-brand bg-brand-tint py-1 pr-1 pl-3">
      <p ref={words} data-move-banner tabIndex={-1} className="font-semibold outline-none">
        {`Pick a bay for ${carLabel(car)}`}
      </p>
      <button type="button" className={BTN} onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

/** The question before a car moves: nothing is saved until Move is pressed. */
export function MoveConfirm({ question, onMove, onClose }: { question: string; onMove: () => void; onClose: () => void }) {
  const { busy } = useApp()
  return (
    <Drawer labelledBy="move-title" look="popup" onClose={onClose}>
      <h3 id="move-title" data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
        {/* Each word stays whole, or a phone breaks the line inside a bay's code ("M2-" / "1?"). */}
        {question.split(' ').map((word, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span className="whitespace-nowrap">{word}</span>
          </Fragment>
        ))}
      </h3>
      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" className={BTN_MAIN} disabled={busy} onClick={onMove}>
          {busy ? 'Saving…' : 'Move'}
        </button>
        <button type="button" className={BTN} disabled={busy} onClick={onClose}>
          Cancel
        </button>
      </div>
    </Drawer>
  )
}

const middle = (r: Rect) => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 })

interface CarriedCarProps {
  car: Car
  view: View
  /** The bay the car came from; undefined when it isn't in the yard on screen. */
  home: DrawnBay | undefined
  /** The free bay it would drop in, or has been dropped in. */
  target: DrawnBay | null
  /** Set while it is held: how far it has been carried, and the bay under it, free or not. */
  held?: { dx: number; dy: number; over: DrawnBay | null }
}

/**
 * The car being moved, drawn over the map: its home bay dashed, the car where it is held or where it would go, and (while held) a
 * line saying what a drop would do. Drawn apart from the bays so they are not all redrawn on every move of the finger.
 */
export function CarriedCar({ car, view, home, target, held }: CarriedCarProps) {
  const still = useMedia('(prefers-reduced-motion: reduce)')
  // It turns to face the bay it is over, and sits on a free one it would drop in.
  const facing = target ?? held?.over ?? home
  if (!facing) return null
  const start = middle(home ?? facing)
  const at = target ? middle(target) : { x: start.x + (held?.dx ?? 0), y: start.y + (held?.dy ?? 0) }
  const { w, h } = facing
  const lifted = held && !still
  const taken = !!held?.over && !target && held.over !== home
  const left = ((at.x - view.x) / view.w) * 100
  const top = ((at.y - h / 2 - view.y) / view.h) * 100
  const below = top < 20
  return (
    <>
      <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} className="pointer-events-none absolute inset-0 size-full" aria-hidden data-carried={car.rego}>
        {home && <rect x={home.x} y={home.y} width={home.w} height={home.h} rx={2} fill="none" stroke="var(--lot-select)" strokeWidth={1.8} strokeDasharray="5 3.5" />}
        {home && !held && target && <path d={`M${start.x} ${start.y}L${at.x} ${at.y}`} stroke="var(--lot-select)" strokeWidth={1.8} strokeDasharray="5 3.5" />}
        <g transform={`translate(${at.x} ${at.y})${lifted ? ' scale(1.14)' : ''}`} style={lifted ? { filter: 'drop-shadow(0 3px 3px rgb(0 0 0 / 0.5))' } : undefined}>
          <CarTop car={car} x={0} y={0} turned={facing.slot.vertical} />
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill="none" stroke="var(--lot-halo)" strokeWidth={held && still ? 7 : 4.6} />
          <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={4} fill="none" stroke="var(--lot-select)" strokeWidth={held && still ? 4.6 : 2.6} />
        </g>
      </svg>
      {held && (
        <p
          data-readout
          aria-hidden
          // Kept clear of the zoom buttons on the right, which sit over it.
          className={`pointer-events-none absolute z-10 -translate-x-1/2 rounded-sm px-2 py-1 text-sm font-semibold whitespace-nowrap shadow ${below ? 'mt-3' : '-mt-3 -translate-y-full'} ${taken ? 'bg-alert text-on-alert' : 'bg-(--lot-name) text-(--lot-slab)'}`}
          style={{ left: `clamp(5.5rem, ${left}%, calc(100% - 8.25rem))`, top: `${Math.min(Math.max(below ? ((at.y + h / 2 - view.y) / view.h) * 100 : top, 0), 100)}%` }}
        >
          {target ? `Drop in ${bayCode(target.slot)}` : 'Drop on a free bay'}
        </p>
      )}
    </>
  )
}
