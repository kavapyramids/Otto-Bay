/** Shared shapes for the task rules and the data layer (plan section 4, "Data"). Times are ISO strings so they survive localStorage and Postgres. */

export type Role = 'groomer' | 'sales' | 'manager' | 'gm'

/** The groomer's shift status. Information for the office, never a block on sending tasks. */
export type ShiftStatus = 'on_shift' | 'on_break' | 'off'

export interface Staff {
  id: string
  name: string
  role: Role
  /** 3 GM, 2 manager, 1 sales, 0 groomer. Used to break priority ties. */
  rank: number
  /** Only the groomer changes his; everyone else stays 'on_shift'. */
  shiftStatus: ShiftStatus
}

export const TASK_TYPES = [
  'Groom car',
  'Move to main yard',
  'Move to storage yard',
  'Drop off for work',
  'Airport pickup',
  'Customer pickup prep',
  'Other',
] as const
export type TaskType = (typeof TASK_TYPES)[number]

export type Priority = 'low' | 'medium' | 'high'
export type TaskStatus = 'queued' | 'in_progress' | 'done' | 'cancelled'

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
}

export interface Yard {
  id: string
  name: string
}

export interface Slot {
  yardId: string
  /** Same scheme as the v0.1.0 demo: L-1 (left fence), M1-2 (middle row 1), R2-4 (right row 2). */
  code: string
  x: number
  y: number
  vertical: boolean
}

/** What a car on the yard maps needs. "Being groomed" isn't stored: it comes from the job in progress (domain/cars.ts). */
export type CarStatus = 'needs_groom' | 'ready' | 'sold' | 'on_hold'

export interface Car {
  rego: string
  make: string
  colour: string
  /** Both null when the car isn't parked in a yard. */
  yardId: string | null
  slot: string | null
  /** A new car starts as needs_groom. Saving or moving a car leaves its status alone. */
  status: CarStatus
}
