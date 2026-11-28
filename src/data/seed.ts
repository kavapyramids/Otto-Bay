import { startOfDay } from 'date-fns'
import type { Car, Priority, Section, Slot, Staff, Task, TaskType, Yard } from '../domain/types.ts'
import { sectionBays } from '../domain/yards.ts'
import type { LogEntry } from './store.ts'

/** The sample site's staff (plan section 1). First names only. */
export const STAFF: Staff[] = [
  { id: 'rj', name: 'RJ', role: 'gm', rank: 3, shiftStatus: 'on_shift', active: true },
  { id: 'tracy', name: 'Tracy', role: 'manager', rank: 2, shiftStatus: 'on_shift', active: true },
  { id: 'rosie', name: 'Rosie', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true },
  { id: 'martin', name: 'Martin', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true },
  { id: 'tama', name: 'Tama', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true },
  { id: 'kiz', name: 'Kiz', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true },
  { id: 'jean', name: 'Jean', role: 'sales', rank: 1, shiftStatus: 'on_shift', active: true },
  { id: 'eyad', name: 'Eyad', role: 'groomer', rank: 0, shiftStatus: 'on_shift', active: true },
  { id: 'charlie', name: 'Charlie', role: 'groomer', rank: 0, shiftStatus: 'on_shift', active: true },
]

export const YARDS: Yard[] = [
  { id: 'moorhouse', name: 'Display' },
  { id: 'st-david', name: 'Storage' },
]

/**
 * Stand-in layout using the v0.1.0 demo's scheme: a left fence (L-n, side-on), middle rows (Mr-n, nose-in)
 * and right rows (Rr-n, side-on). Positions are in the demo's pixel grid. The same sections are made in the
 * Phase 6 yard layout migration from the live slots.
 * ponytail: stand-in sizes until the real yards are measured; a groomer, Tracy or RJ enters those in the yard editor.
 */
function standIn(yardId: string, fence: number, middle: [rows: number, bays: number], right: [rows: number, bays: number]): Section[] {
  const at = (prefix: string) => `${yardId}-${prefix}`
  return [
    ...(fence ? [{ id: at('L'), yardId, name: 'Left fence', prefix: 'L', rows: 1, bays: fence, facing: 'left' as const, x: 14, y: 30 }] : []),
    { id: at('M'), yardId, name: 'Middle rows', prefix: 'M', rows: middle[0], bays: middle[1], facing: 'gate', x: 110, y: 60 },
    { id: at('R'), yardId, name: 'Right rows', prefix: 'R', rows: right[0], bays: right[1], facing: 'right', x: 310, y: 30 },
  ]
}

export const SECTIONS: Section[] = [
  ...standIn('moorhouse', 4, [2, 4], [2, 5]),
  ...standIn('st-david', 0, [2, 3], [1, 6]),
]

export const SLOTS: Slot[] = SECTIONS.flatMap(sectionBays)

/**
 * A dealership's yard holds its own brand's cars, so the sample cars are one brand's models.
 * The pitch demo picks the brand with VITE_DEMO_BRAND.
 */
export const BRAND_MODELS = {
  Toyota: ['RAV4', 'Corolla', 'Hilux', 'C-HR', 'Highlander', 'Yaris', 'Land Cruiser', 'Prius', 'Camry', 'Hiace', 'bZ4X'],
  Kia: ['Sportage', 'Cerato', 'Tasman', 'Stonic', 'Sorento', 'Picanto', 'Carnival', 'Niro', 'Seltos', 'PV5', 'EV6'],
  Hyundai: ['Tucson', 'i30', 'Santa Fe', 'Kona', 'Palisade', 'i20', 'Ioniq 6', 'Venue', 'Inster', 'Staria', 'Ioniq 5'],
  Mazda: ['CX-5', 'Mazda3', 'BT-50', 'CX-30', 'CX-90', 'Mazda2', 'CX-60', 'MX-5', 'Mazda6', 'CX-80', 'CX-3'],
  Ford: ['Escape', 'Puma', 'Ranger', 'Everest', 'Ranger Raptor', 'Mustang', 'F-150', 'Mustang Mach-E', 'Bronco', 'Transit', 'Transit Custom'],
  BMW: ['X3', '3 Series', 'X5', 'X1', 'X7', '1 Series', '5 Series', 'i4', '7 Series', 'iX3', 'iX'],
} satisfies Record<string, string[]>

export type Brand = keyof typeof BRAND_MODELS

const pickBrand = (name: string | undefined): Brand => (name && name in BRAND_MODELS ? (name as Brand) : 'Kia')

/** The demo's brand: VITE_DEMO_BRAND if it is one of BRAND_MODELS, else Kia. */
export const DEMO_BRAND: Brand = pickBrand(import.meta.env.VITE_DEMO_BRAND)

const PARKED: Omit<Car, 'make'>[] = [
  { rego: 'GBA101', colour: 'White', yardId: 'moorhouse', slot: 'L-1', status: 'ready' },
  { rego: 'GBA202', colour: 'Red', yardId: 'moorhouse', slot: 'M1-2', status: 'needs_groom' },
  { rego: 'GBA303', colour: 'Black', yardId: 'moorhouse', slot: 'R2-4', status: 'sold' },
  { rego: 'GBA414', colour: 'White', yardId: 'moorhouse', slot: 'L-3', status: 'ready' },
  { rego: 'GBA525', colour: 'Grey', yardId: 'st-david', slot: 'M2-3', status: 'on_hold' },
  { rego: 'GBB404', colour: 'Blue', yardId: 'moorhouse', slot: 'M1-1', status: 'needs_groom' },
  { rego: 'GBB505', colour: 'Silver', yardId: 'moorhouse', slot: 'R1-3', status: 'ready' },
  { rego: 'GBB616', colour: 'Silver', yardId: 'moorhouse', slot: 'R2-2', status: 'needs_groom' },
  { rego: 'GBC606', colour: 'Grey', yardId: 'st-david', slot: 'R1-2', status: 'ready' },
  { rego: 'GBC727', colour: 'White', yardId: 'st-david', slot: 'M1-1', status: 'sold' },
  { rego: 'GBC838', colour: 'Blue', yardId: 'st-david', slot: 'R1-5', status: 'needs_groom' },
]

/**
 * Made-up regos only, with a mix of statuses. The live sample data (private.seed_cars() in
 * supabase/migrations/20261202000000_two_yards.sql) is carsFor('Toyota'), and a test checks they match.
 */
export const carsFor = (brand: Brand): Car[] => PARKED.map((car, i) => ({ ...car, make: `${brand} ${BRAND_MODELS[brand][i]}` }))

export const CARS: Car[] = carsFor(DEMO_BRAND)

/** A finished job from the past week: [days ago, asked at (hh:mm), wait min, work min, type, priority, asked by, rego, done by (min after asking), flag note]. */
export type HistoryRow = [number, string, number, number, TaskType, Priority | null, string, string, number | null, string | null]

/**
 * About a week of finished jobs, so the reports have something to show. Kept in step with the history rows in
 * supabase/migrations/20261202000000_two_yards.sql (a test checks they match). A flag note marks the job flagged.
 */
export const HISTORY: HistoryRow[] = [
  [6, '08:10', 8, 35, 'Groom car', null, 'rosie', 'GBA202', null, null],
  [6, '09:05', 20, 25, 'Move to storage yard', 'medium', 'tracy', 'GBB505', null, null],
  [6, '10:30', 12, 40, 'Customer pickup prep', 'high', 'martin', 'GBA414', 90, null],
  [6, '13:15', 35, 20, 'Drop off for work', null, 'kiz', 'GBC606', null, null],
  [6, '15:40', 10, 30, 'Groom car', 'low', 'jean', 'GBB616', null, null],
  [5, '07:55', 5, 45, 'Groom car', 'high', 'rj', 'GBA525', 60, null],
  [5, '08:40', 25, 15, 'Airport pickup', null, 'tama', 'GBC727', null, null],
  [5, '09:20', 40, 30, 'Customer pickup prep', 'high', 'rosie', 'GBA101', 45, null],
  [5, '11:00', 15, 35, 'Move to storage yard', 'medium', 'tracy', 'GBA303', null, null],
  [5, '12:10', 18, 25, 'Groom car', null, 'martin', 'GBB404', null, 'Car not where the map says. It was in row 2.'],
  [5, '14:30', 22, 40, 'Groom car', 'low', 'kiz', 'GBC838', null, null],
  [5, '16:05', 8, 20, 'Other', null, 'jean', 'GBA202', null, null],
  [4, '08:15', 10, 30, 'Groom car', null, 'tama', 'GBA414', null, null],
  [4, '09:00', 30, 25, 'Move to storage yard', 'medium', 'rosie', 'GBB616', null, null],
  [4, '10:45', 12, 45, 'Customer pickup prep', 'high', 'tracy', 'GBC606', 120, null],
  [4, '11:30', 45, 20, 'Drop off for work', null, 'martin', 'GBA525', 60, null],
  [4, '13:50', 15, 35, 'Groom car', null, 'jean', 'GBB505', null, null],
  [4, '15:20', 20, 30, 'Airport pickup', 'high', 'rj', 'GBC727', 90, null],
  [3, '08:05', 6, 40, 'Groom car', 'high', 'kiz', 'GBA101', 60, null],
  [3, '09:10', 25, 20, 'Move to storage yard', 'low', 'tama', 'GBA303', null, null],
  [3, '10:00', 35, 30, 'Customer pickup prep', null, 'rosie', 'GBB404', 50, null],
  [3, '11:45', 10, 25, 'Groom car', 'medium', 'tracy', 'GBC838', null, null],
  [3, '13:05', 20, 45, 'Groom car', null, 'martin', 'GBA202', null, 'Scratch on the rear bumper, already there. Photo sent to Tracy.'],
  [3, '14:40', 15, 20, 'Other', 'low', 'jean', 'GBB616', null, null],
  [3, '16:15', 8, 30, 'Drop off for work', null, 'kiz', 'GBC606', null, null],
  [2, '07:50', 12, 35, 'Groom car', null, 'rosie', 'GBA414', null, null],
  [2, '08:55', 18, 25, 'Move to storage yard', 'medium', 'rj', 'GBB505', null, null],
  [2, '10:20', 10, 40, 'Customer pickup prep', 'high', 'martin', 'GBA525', 75, null],
  [2, '12:00', 30, 20, 'Airport pickup', null, 'tama', 'GBC727', null, null],
  [2, '13:30', 25, 35, 'Groom car', 'low', 'jean', 'GBA101', null, null],
  [2, '15:10', 40, 25, 'Groom car', 'high', 'tracy', 'GBA303', 45, null],
  [1, '08:20', 8, 30, 'Groom car', null, 'kiz', 'GBB404', null, null],
  [1, '09:30', 15, 40, 'Customer pickup prep', 'high', 'rosie', 'GBC838', 90, null],
  [1, '11:10', 22, 20, 'Move to storage yard', null, 'tracy', 'GBA202', null, null],
  [1, '12:45', 35, 30, 'Groom car', 'medium', 'martin', 'GBB616', null, null],
  [1, '14:00', 10, 25, 'Drop off for work', 'low', 'tama', 'GBC606', null, null],
  [1, '15:30', 20, 35, 'Groom car', null, 'jean', 'GBA414', null, null],
]

/** Charlie's finished jobs (Phase 8), in the same shape. Kept in step with the `charlie` rows in private.seed_tasks(). */
export const CHARLIE_HISTORY: HistoryRow[] = [
  [3, '09:40', 10, 30, 'Groom car', null, 'tama', 'GBA202', null, null],
  [2, '11:15', 15, 25, 'Move to storage yard', 'medium', 'kiz', 'GBC727', 60, null],
  [1, '13:20', 12, 35, 'Groom car', 'low', 'rosie', 'GBA525', null, null],
]

/** "Sorted it myself" choices from the same week: [days ago, at (hh:mm), who, rego]. */
export const SORTED_MYSELF: [number, string, string, string][] = [
  [5, '09:35', 'tama', 'GBA303'],
  [3, '10:20', 'kiz', 'GBC727'],
  [1, '12:55', 'rosie', 'GBB505'],
]

/** Local time on a day before `now`, e.g. (now, 2, '09:30') is 9.30am two days ago. */
function onDay(now: Date, daysAgo: number, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number)
  const d = new Date(now)
  d.setDate(d.getDate() - daysAgo)
  d.setHours(h, m, 0, 0)
  return d
}

const plus = (d: Date, min: number) => new Date(d.getTime() + min * 60_000).toISOString()

function historyTask([days, at, wait, work, type, priority, createdBy, rego, due, note]: HistoryRow, assignedTo: string, now: Date): Task {
  const asked = onDay(now, days, at)
  return {
    id: `h-${assignedTo}-${days}-${at.replace(':', '')}`,
    type,
    details: '',
    rego,
    priority,
    startBy: null,
    doneBy: due === null ? null : plus(asked, due),
    createdBy,
    createdAt: asked.toISOString(),
    status: 'done',
    startedAt: plus(asked, wait),
    finishedAt: plus(asked, wait + work),
    finishNote: note,
    flagged: note !== null,
    editedAt: null,
    assignedTo,
  }
}

/** Today's jobs go back at most this far; just after midnight they squeeze into the minutes since, so they stay today. */
const TODAY_SPAN_MIN = 120

/**
 * The jobs a reset sets up: the past week's history (Eyad's, and three of Charlie's), today's two finished jobs and one low job
 * from Jean waiting (all Eyad's), one job queued for Charlie, and one for Any groomer.
 * Kept in step with private.seed_tasks() in the sample data migration. Times count back from the reset.
 */
export function sampleTasks(now: Date): Task[] {
  const sinceMidnight = (now.getTime() - startOfDay(now).getTime()) / 60_000
  const squeeze = Math.min(1, sinceMidnight / TODAY_SPAN_MIN)
  const ago = (min: number) => plus(now, -min * squeeze)
  const base = { startBy: null, doneBy: null, flagged: false, editedAt: null, assignedTo: 'eyad' }
  return [
    ...HISTORY.map((row) => historyTask(row, 'eyad', now)),
    ...CHARLIE_HISTORY.map((row) => historyTask(row, 'charlie', now)),
    {
      ...base,
      id: 'today-1',
      type: 'Groom car',
      details: 'Front line for a test drive',
      rego: 'GBA101',
      priority: null,
      createdBy: 'rosie',
      createdAt: ago(110),
      status: 'done',
      startedAt: ago(100),
      finishedAt: ago(80),
      finishNote: 'Tyres shined too.',
    },
    {
      ...base,
      id: 'today-2',
      type: 'Customer pickup prep',
      details: 'Hilux handover, keys at reception',
      rego: 'GBA303',
      priority: 'high',
      createdBy: 'tracy',
      createdAt: ago(70),
      status: 'done',
      startedAt: ago(60),
      finishedAt: ago(35),
      finishNote: null,
    },
    {
      ...base,
      id: 'today-3',
      type: 'Groom car',
      details: 'Wash and vac when you get a chance',
      rego: 'GBB404',
      priority: 'low',
      createdBy: 'jean',
      createdAt: ago(20),
      status: 'queued',
      startedAt: null,
      finishedAt: null,
      finishNote: null,
    },
    {
      ...base,
      id: 'today-4',
      type: 'Groom car',
      details: 'Inside and out before Saturday',
      rego: 'GBB616',
      priority: null,
      createdBy: 'rosie',
      createdAt: ago(15),
      status: 'queued',
      startedAt: null,
      finishedAt: null,
      finishNote: null,
      assignedTo: 'charlie',
    },
    {
      ...base,
      id: 'today-5',
      type: 'Groom car',
      details: 'Front line for the weekend',
      rego: 'GBC838',
      priority: 'medium',
      createdBy: 'martin',
      createdAt: ago(10),
      status: 'queued',
      startedAt: null,
      finishedAt: null,
      finishNote: null,
      assignedTo: null,
    },
  ]
}

/** The log a reset sets up: only the "sorted it myself" choices, which the reports count. */
export function sampleLog(now: Date): LogEntry[] {
  return SORTED_MYSELF.map(([days, at, staffId, rego]) => ({
    at: onDay(now, days, at).toISOString(),
    staffId,
    action: 'sorted_myself',
    taskId: null,
    rego,
    note: null,
  }))
}
