import type { Role } from '../domain/types.ts'

/** Every id a tour may point at. Each is a `data-tour` attribute in the app. */
export const TOUR_TARGETS = ['tab-my-jobs', 'tab-map', 'tab-calendar', 'tab-reports', 'tab-staff', 'send-job', 'board', 'now', 'search', 'account'] as const
export type TourTarget = (typeof TOUR_TARGETS)[number]

/** One stop on a tour: the button it points at (`data-tour="<target>"`), a heading, a sentence, and the page that button lives on if it isn't on every page. */
export interface TourStep {
  target: TourTarget
  title: string
  text: string
  path?: string
}

/** Who has seen their tour on this device: a map of staff id to true (same pattern as Fold's choices). */
const SEEN_KEY = 'gb-tours'
/** Set to anything to stop tours starting by themselves (the end-to-end tests do this). */
const OFF_KEY = 'gb-tour-off'
/** The window event that starts the tour, from "Show me around". */
export const TOUR_EVENT = 'gb-tour'

const search: TourStep = { target: 'search', title: 'Find a rego', text: 'Type a rego here to find a car from any page.' }
const account: TourStep = { target: 'account', title: 'Your profile', text: 'Open Settings from here to turn on phone alerts or replay this tour.' }
const send: TourStep = { target: 'send-job', title: 'Send a job', text: "Send a job here: the rego, how urgent it is and who it's for.", path: '/office' }
const board = (text: string): TourStep => ({ target: 'board', title: 'The board', text, path: '/office' })
const map: TourStep = { target: 'tab-map', title: 'Map', text: "Map shows every car's bay. Tap a bay to add, move or check a car. In Edit layout, empty gaps close up when you save." }

const boss = (staffText: string): TourStep[] => [
  send,
  board("Each groomer's or mechanic's column shows what they're on. You can move a job or put it back in the queue."),
  { target: 'tab-reports', title: 'Reports', text: "Reports shows how the groomers' day and week are going." },
  { target: 'tab-staff', title: 'Staff', text: staffText },
  search,
  account,
]

const TOURS: Partial<Record<Role, TourStep[]>> = {
  groomer: [
    { target: 'tab-my-jobs', title: 'My jobs', text: "My jobs shows the job you're on now and what's up next." },
    { target: 'now', title: 'Now', text: "Tap Start or I'm on it for the top job, then Finish when it's done.", path: '/groomer' },
    { target: 'account', title: 'Your status', text: "Tap your name to go On shift, On a break or Off shift. Jobs for any groomer reach you while you're On shift." },
    map,
    search,
    account,
  ],
  sales: [
    send,
    board("Each groomer's or mechanic's column shows what they're on and what's next."),
    { ...map, text: 'Map shows where every car is parked and which cars are Ready.' },
    search,
    { target: 'tab-calendar', title: 'Calendar', text: 'Calendar shows jobs booked for a later day.' },
    account,
  ],
  manager: boss('Staff is where you add people, change roles and reset PINs.'),
  gm: boss('Staff is where you add people, branch managers included, and reset PINs.'),
}

/** The steps for a role. The admin (KP's own login) gets none. */
export const toursFor = (role: Role): TourStep[] => TOURS[role] ?? []

function readSeen(): Record<string, boolean> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SEEN_KEY) ?? '{}')
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

/** Who was marked seen while storage refused writes, so the tour doesn't reopen on every page load until the tab closes. */
const seenInMemory = new Set<string>()

export const hasSeenTour = (staffId: string): boolean => seenInMemory.has(staffId) || readSeen()[staffId] === true

export function markTourSeen(staffId: string): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify({ ...readSeen(), [staffId]: true }))
  } catch {
    // Private browsing or a full disk: remember it for this session only. It may show again after a restart, which is harmless.
    seenInMemory.add(staffId)
  }
}

export function tourAutoOff(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) !== null
  } catch {
    return false
  }
}

/** Starts the tour for whoever is signed in (Settings' "Show me around again"). */
export const replayTour = (): void => void window.dispatchEvent(new Event(TOUR_EVENT))

/** The first element carrying `data-tour="<id>"` that is on screen, so a phone and a laptop version of one control can share an id. */
export function findTarget(id: TourTarget): HTMLElement | null {
  const all = document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)
  return [...all].find((el) => el.checkVisibility?.() ?? true) ?? null
}

interface Size {
  width: number
  height: number
}
export interface Box extends Size {
  top: number
  left: number
}

const GAP = 12
const MARGIN = 8
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

/**
 * Where the card goes: above the target when the target is in the lower half of the screen, below it otherwise, and
 * always fully inside the screen. `bottomLimit` is where usable space ends (the top of the phone tab bar, else the screen's bottom).
 */
export function placeCard(target: Box, card: Size, view: Size, bottomLimit: number): { top: number; left: number } {
  const below = target.top + target.height / 2 < view.height / 2
  const wanted = below ? target.top + target.height + GAP : target.top - GAP - card.height
  return {
    top: clamp(wanted, MARGIN, bottomLimit - card.height - MARGIN),
    left: clamp(target.left + target.width / 2 - card.width / 2, MARGIN, view.width - card.width - MARGIN),
  }
}
