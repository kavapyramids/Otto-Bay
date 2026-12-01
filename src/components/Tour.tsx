import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { findTarget, hasSeenTour, markTourSeen, placeCard, TOUR_EVENT, tourAutoOff, toursFor, type Box, type TourStep } from '../lib/tours.ts'
import { useApp } from '../state.tsx'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

/** How long a step waits for its button to appear after a page change before it is skipped. */
const WAIT_MS = 1500
const POLL_MS = 50
/** Breathing room between the ring and the button it surrounds. */
const RING_PAD = 4

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

const measure = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { top: r.top, left: r.left, width: r.width, height: r.height }
}

/** Where the card must stop: the top of the phone tab bar when it is a fixed bar, else the bottom of the screen. */
function bottomLimit(): number {
  const bar = document.querySelector('nav[aria-label="Dashboards"]')
  return bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : window.innerHeight
}

/**
 * The first-time tour (and its replay). Starts by itself once per person per device, unless the admin or the
 * `gb-tour-off` switch says no. Mounted once in App, where the signed-in person is known.
 */
export default function Tour() {
  const { me } = useApp()
  const [open, setOpen] = useState(false)
  const meId = me?.id
  const role = me?.role
  // Adjusting state while rendering: the first time a person is seen on this device, open their tour (and mark it seen).
  const [checkedFor, setCheckedFor] = useState<string | null>(null)
  if (meId && role && meId !== checkedFor) {
    setCheckedFor(meId)
    if (!tourAutoOff() && !hasSeenTour(meId) && toursFor(role).length > 0) {
      markTourSeen(meId)
      setOpen(true)
    }
  }
  useEffect(() => {
    const start = () => role && toursFor(role).length > 0 && setOpen(true)
    window.addEventListener(TOUR_EVENT, start)
    return () => window.removeEventListener(TOUR_EVENT, start)
  }, [role])
  if (!open || !role) return null
  return <TourDialog steps={toursFor(role)} onClose={() => setOpen(false)} />
}

function TourDialog({ steps, onClose }: { steps: TourStep[]; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const card = useRef<HTMLDivElement>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const target = useRef<HTMLElement | null>(null)
  const direction = useRef<1 | -1>(1)
  const [index, setIndex] = useState(0)
  const [ring, setRing] = useState<{ index: number; box: Box } | null>(null)
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null)
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const here = useRef(pathname)
  useEffect(() => {
    here.current = pathname
  })
  const step = steps[index]
  const last = index === steps.length - 1

  // Moving to another step clears the old ring and card until the new button is found.
  const moveTo = useCallback((to: number) => {
    setRing(null)
    setPos(null)
    setIndex(to)
  }, [])

  useEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal()
  }, [])

  // Find this step's button (going to its page first and waiting for it), or skip the step if it never shows.
  useEffect(() => {
    let live = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const began = Date.now()
    if (step.path && here.current !== step.path) void navigate(step.path)
    const look = () => {
      if (!live) return
      const el = findTarget(step.target)
      if (el) {
        target.current = el
        el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
        setRing({ index, box: measure(el) })
      } else if (Date.now() - began < WAIT_MS) {
        timer = setTimeout(look, POLL_MS)
      } else if (direction.current > 0 && index + 1 >= steps.length) {
        onClose()
      } else if (direction.current < 0 && index === 0) {
        direction.current = 1
        moveTo(1)
      } else {
        moveTo(index + direction.current)
      }
    }
    look()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [index, step, steps.length, navigate, onClose, moveTo])

  // Keep the ring on its button while the page scrolls or resizes.
  useEffect(() => {
    let frame = 0
    const follow = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const el = target.current
        if (el?.isConnected) setRing((r) => r && { ...r, box: measure(el) })
      })
    }
    window.addEventListener('resize', follow)
    window.addEventListener('scroll', follow, true)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', follow)
      window.removeEventListener('scroll', follow, true)
    }
  }, [])

  // Place the card once it has a size, before it is painted.
  useLayoutEffect(() => {
    if (!ring || !card.current) return
    const size = { width: card.current.offsetWidth, height: card.current.offsetHeight }
    setPos(placeCard(ring.box, size, { width: window.innerWidth, height: window.innerHeight }, bottomLimit()))
  }, [ring])

  // Each step starts with its heading focused, so a screen reader reads it.
  const shownIndex = ring?.index
  useEffect(() => {
    if (shownIndex !== undefined) heading.current?.focus()
  }, [shownIndex])

  const go = (by: 1 | -1) => {
    direction.current = by
    moveTo(index + by)
  }
  const motion = 'transition-all duration-200 motion-reduce:transition-none'

  return (
    <dialog
      ref={dialog}
      aria-labelledby="tour-title"
      aria-describedby="tour-text"
      onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-transparent p-0 text-ink backdrop:bg-transparent"
    >
      {ring && (
        <>
          <div
            aria-hidden
            className={`pointer-events-none fixed rounded-md border-[3px] border-brand shadow-[0_0_0_100vmax_rgb(0_0_0/0.5)] ${motion}`}
            style={{ top: ring.box.top - RING_PAD, left: ring.box.left - RING_PAD, width: ring.box.width + RING_PAD * 2, height: ring.box.height + RING_PAD * 2 }}
          />
          <div
            ref={card}
            style={pos ?? { top: 0, left: 0, visibility: 'hidden' }}
            className={`fixed w-[min(22rem,calc(100vw-1rem))] space-y-3 rounded-md border border-line bg-surface p-4 shadow-lg ${motion}`}
          >
            <h2 id="tour-title" ref={heading} tabIndex={-1} className="font-display text-xl leading-6 font-bold outline-none focus-visible:outline-2 focus-visible:outline-brand-text">
              {steps[ring.index].title}
            </h2>
            <p id="tour-text">{steps[ring.index].text}</p>
            <p className="text-sm text-ink-muted">
              Step {ring.index + 1} of {steps.length}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {!last && (
                <button type="button" onClick={() => dialog.current?.close()} className={`${BTN} min-h-11`}>
                  Skip
                </button>
              )}
              <span className="ml-auto flex gap-2">
                {index > 0 && (
                  <button type="button" onClick={() => go(-1)} className={`${BTN} min-h-11`}>
                    Back
                  </button>
                )}
                <button type="button" onClick={() => (last ? dialog.current?.close() : go(1))} className={`${BTN_MAIN} min-h-11`}>
                  {last ? 'Done' : 'Next'}
                </button>
              </span>
            </div>
          </div>
        </>
      )}
    </dialog>
  )
}
