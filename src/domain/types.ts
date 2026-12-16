/** Shared shapes for the task rules and the data layer (plan section 4, "Data"). Times are ISO strings so they survive localStorage and Postgres. */

/** 'admin' is KP Enterprise's own login (Phase 13): made only from the database, never from the Staff page. */
export type Role = 'groomer' | 'mechanic' | 'sales' | 'team_manager' | 'manager' | 'gm' | 'admin'

/** The four teams (Phase 34). Only the groomers' team is automatic; a sales person may have none yet. */
export type Team = 'new_cars' | 'used_cars' | 'service' | 'groomers'

/** The groomer's shift status. Information for the office, never a block on sending tasks. */
export type ShiftStatus = 'on_shift' | 'on_break' | 'off'

export interface Staff {
  id: string
  name: string
  role: Role
  /** 4 admin, 3 GM, 2 manager, 1 sales and department manager, 0 groomer and mechanic. Used to break priority ties. */
  rank: number
  /** Each groomer and mechanic sets their own; everyone else stays 'on_shift'. */
  shiftStatus: ShiftStatus
  /** Off: they can't sign in, and their history stays (Phase 7). */
  active: boolean
  /**
   * Phase 34: groomers are in 'groomers'; a team manager in 'new_cars' or 'used_cars'; sales people in any of the three
   * sales teams or none yet (missing reads as none); the GM, branch manager and admin have none.
   */
  team?: Team | null
}

/** The jobs people send (Phase 36), in the order of the Send a job buttons. Groom car is shown as "Groom". */
export const TASK_TYPES = ['Groom car', 'Fill tank', 'Move car', 'Service', 'Other'] as const
/** Retired types (Phase 36): old rows keep these names, and a job of one still waiting finishes as before. */
export const OLD_TASK_TYPES = ['Move to storage yard', 'Drop off for work', 'Airport pickup', 'Customer pickup prep'] as const
/** Every type a job row can have, for reading rows and the History filter. */
export const ALL_TASK_TYPES = [...TASK_TYPES, ...OLD_TASK_TYPES] as const
export type TaskType = (typeof ALL_TASK_TYPES)[number]
export type SendableType = (typeof TASK_TYPES)[number]

/**
 * The queue a job is in (Phase 36): the groomers', or 'service', the mechanics' (owner, 16 Dec 2026). Each has its Any
 * (Any groomer, Any mechanic) and its named people. Service jobs are the mechanics', Groom jobs the groomers'.
 */
export type JobTeam = 'groomers' | 'service'
/** A tank level: what a Fill tank job (or a Groom job's "Fill the tank too") asks for, and on a finished job what it got. */
export type Fuel = 'half' | 'full'

export type Priority = 'low' | 'medium' | 'high'
type TaskStatus = 'queued' | 'in_progress' | 'done' | 'cancelled'

export interface Task {
  id: string
  type: TaskType
  details: string
  rego: string | null
  /** Blank counts as medium. */
  priority: Priority | null
  startBy: string | null
  doneBy: string | null
  createdBy: string
  createdAt: string
  status: TaskStatus
  startedAt: string | null
  finishedAt: string | null
  finishNote: string | null
  flagged: boolean
  /** Set when someone changed the task after sending it (shows "Edited" on the card). */
  editedAt: string | null
  /** The groomer it's for (staff id), or null for Any groomer. An In progress task always has one (Phase 8). */
  assignedTo: string | null
  /** The booked day at the yard, 'YYYY-MM-DD', or null for ready now (Phase 14). Live from yard midnight on it: isLive. */
  scheduledFor: string | null
  /**
   * Phase 36. Optional so a task built without them reads as a groomers job with none of the new fields; every task from
   * the database or the demo store carries them all. Missing team is 'groomers'.
   */
  team?: JobTeam
  /** Fill tank (required) or Groom ("Fill the tank too"); once done, what the tank was filled to. */
  fuel?: Fuel | null
  /** Move car: a yard's id, or another place as typed (one of the two). */
  moveToYard?: string | null
  moveToPlace?: string | null
  /** Move car: one car to bring back in the same job, and where it goes (a yard or another place). */
  backRego?: string | null
  backToYard?: string | null
  backToPlace?: string | null
  /** Groom or Service: the car's status when the job was sent, put back if it is cancelled. Null: nothing to put back. */
  statusBefore?: CarStatus | null
  /** The sender's department when the job was sent (Phase 36), for the Reports table. Null: none, or a job from before. */
  senderTeam?: Team | null
  /** Phase 38: paused since (still `queued`, `startedAt` kept, always someone's). Missing or null: not paused. */
  pausedAt?: string | null
  /** Phase 38: handed over or put back to Any, for groomers and mechanics both (Move car, Fill tank, Other). */
  eitherTeam?: boolean
}

/** A started job given to someone else (Phase 38). `fromId` was on it since `startedAt`; `byId` tapped Hand over. */
export interface Handover {
  taskId: string
  byId: string
  fromId: string
  /** Null: handed to Any. */
  toId: string | null
  startedAt: string
  at: string
  note: string | null
}

export interface Yard {
  id: string
  name: string
  /** Phase 38: goes up with every saved layout change, so the editor can tell the yard was saved since it opened. */
  version?: number
}

export interface Slot {
  yardId: string
  /** Same scheme as the v0.1.0 demo: L-1 (left fence), M1-2 (middle row 1), R2-4 (right row 2). */
  code: string
  x: number
  y: number
  vertical: boolean
  /** The section that made this bay (domain/yards.ts). */
  sectionId: string | null
  /** Phase 28: an optional label, at most 10 characters (bayNameProblem in domain/yards.ts). The code stays the bay. */
  name?: string
}

/** Which way the cars in a section face: nose-in towards the gate, or side-on to the left or right. */
export type Facing = 'gate' | 'left' | 'right'

/**
 * A group of bays on a yard map, e.g. "Left fence" or "Middle rows" (Phase 6). The bays are made from it
 * (sectionBays); slots stay the table the map and cars read.
 */
export interface Section {
  id: string
  yardId: string
  name: string
  /** One capital letter that starts every bay code: L for the fence (L-1), else M1-2, R2-4. */
  prefix: string
  rows: number
  /** Bays in each row. */
  bays: number
  facing: Facing
  /** Top-left corner on the map, in the map's grid units. */
  x: number
  y: number
}

/** What a block on the yard map is (Phase 37). */
export type BlockKind = 'road' | 'footpath' | 'building' | 'fence'

/** A road, footpath, building or fence drawn under the bays: a plain box, drawing only, so it never stops a section or a car. */
export interface YardBlock {
  id: string
  yardId: string
  kind: BlockKind
  /** Top-left corner and size, whole map grid units. */
  x: number
  y: number
  w: number
  h: number
  name?: string
}

/**
 * The work status a car is stored with: Needs groom, Ready and (Phase 36) Needs service. Being groomed, Being serviced,
 * Being filled and On the move aren't stored: they come from the job in progress (domain/cars.ts). Sold and Unavailable
 * are flags on the car (soldAt, unavailable), not statuses. Jobs change the status; nobody sets it by hand.
 */
export type CarStatus = 'needs_groom' | 'ready' | 'needs_service'

/** A label only (Phase 35): everyone sees every car. Blank on the cars that were there before it. */
export type NewOrUsed = 'new' | 'used'

/**
 * The newer fields are optional so a car built without them reads as an ordinary registered car (missing `registered` is
 * true, the others are blank or off); every car from the database or the demo store carries all of them.
 */
export interface Car {
  /** The car's key everywhere (jobs, notes, history, links): its rego, or its stock number while it has no rego yet. */
  rego: string
  make: string
  colour: string
  /** Both null when the car isn't parked in a yard. */
  yardId: string | null
  slot: string | null
  /** Chosen once, when the car is added; after that only jobs change it (Phase 36). */
  status: CarStatus
  /** A correction staff made on the car form (Phase 18). Null or missing: the icon uses the guess (domain/bodyType.ts). */
  bodyType?: BodyType | null
  /** Off: no rego yet, and `rego` holds the stock number. Missing reads as true. */
  registered?: boolean
  stockNo?: string | null
  newOrUsed?: NewOrUsed | null
  /** The Sold flag and when it was set. Null or missing: not sold. */
  soldAt?: string | null
  /** The Unavailable flag (what On hold was). */
  unavailable?: boolean
  /** A sold car that has left the yard; it stays on the Cars page for 30 days (AppState.goneCars). */
  pickedUpAt?: string | null
  /** The car's last change, for the Cars page. */
  changedAt?: string
  /** Phase 36: where a car went that isn't a yard ("the panel shop"), as typed; null once it has a bay again. */
  awayNote?: string | null
  /** Phase 38: a sold car's own status from before it was sold, until it is groomed. Null or missing: nothing to bring back. */
  soldFrom?: CarStatus | null
}

/** A colour anyone can pick for a car (Phase 35): its name and the paint it is drawn with (a PAINT name in lib/paint.ts). */
export interface Colour {
  name: string
  paint: string
}

/** Same six values as the cars body_type check in the database. */
export type BodyType = 'hatch' | 'sedan' | 'suv' | 'ute' | 'van' | 'people_mover'

/** A photo a groomer added when finishing or flagging a job (Phase 6). The file lives in private storage at `path`. */
export interface TaskPhoto {
  taskId: string
  path: string
  uploadedBy: string
  uploadedAt: string
}
