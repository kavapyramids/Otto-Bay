import { eitherTeamType, jobKind } from './jobs.ts'
import type { Staff, Task, TaskType } from './types.ts'

/**
 * The "For" list of Phase 36 (owner, 16 Dec 2026): Groomers and Mechanics, each with its shared queue first and then the
 * active people. Service jobs go only to mechanics, Groom jobs only to groomers, the rest to either.
 */
export type Side = 'groomers' | 'mechanics'

/** The id the For list gives Any mechanic (a shared queue has no person; Any groomer's is null). */
export const ANY_MECHANIC = 'any-mechanic'

export interface ForChoice {
  /** The person's id, null for Any groomer, ANY_MECHANIC for Any mechanic. */
  id: string | null
  side: Side
  name: string
  /** The person, or null for a shared queue. */
  person: Staff | null
}

export interface ForGroup {
  side: Side
  title: string
  choices: ForChoice[]
}

const TITLE: Record<Side, string> = { groomers: 'Groomers', mechanics: 'Mechanics' }
const ROLE: Record<Side, Staff['role']> = { groomers: 'groomer', mechanics: 'mechanic' }

/** The sides a job type can go to. */
export const sidesFor = (type: TaskType): Side[] => (type === 'Service' ? ['mechanics'] : type === 'Groom car' ? ['groomers'] : ['groomers', 'mechanics'])

/** The groups the For list shows for a job type: only the sides it allows, the shared queue first in each. */
export const forGroups = (type: TaskType, staff: Staff[]): ForGroup[] =>
  sidesFor(type).map((side) => ({
    side,
    title: TITLE[side],
    choices: [
      { id: side === 'groomers' ? null : ANY_MECHANIC, side, name: side === 'groomers' ? 'Any groomer' : 'Any mechanic', person: null },
      ...staff.filter((s) => s.role === ROLE[side] && s.active).map((s): ForChoice => ({ id: s.id, side, name: s.name, person: s })),
    ],
  }))

/**
 * The choice to use: the one asked for when the job type allows it, else that side's shared queue (the first allowed
 * side's, when the type allows both and the pick is gone). `moved` is true when the choice had to change.
 */
export function settleFor(groups: ForGroup[], forId: string | null): { pick: ForChoice; moved: boolean } {
  const all = groups.flatMap((g) => g.choices)
  const found = all.find((c) => c.id === forId)
  return { pick: found ?? groups[0].choices[0], moved: !found }
}

/** The short line that says why the choice changed: "Service jobs are for mechanics, so this is now Any mechanic." */
export const movedWords = (type: TaskType, pick: ForChoice): string => `${jobKind(type)} jobs are for ${pick.side}, so this is now ${pick.name}.`

/** A job for nobody in particular, in words: "Anyone" for either team, else "Any mechanic" or "Any groomer" (Phase 38). */
export const anyWords = (task: Pick<Task, 'team' | 'eitherTeam'>): string => (task.eitherTeam ? 'Anyone' : task.team === 'service' ? 'Any mechanic' : 'Any groomer')

/**
 * Who a started job can be handed over or put back to (Phase 38, as hand_over and release_task): the shared queue first
 * (id null or ANY_MECHANIC, both saved as null), then the other active people. A Groom job goes to groomers, a Service
 * job to mechanics, Move car, Fill tank and Other to either; a retired job type keeps to its own queue.
 */
export function giveToGroup(task: Task, staff: Staff[]): ForGroup {
  const own = forGroups(task.team === 'service' ? 'Service' : 'Groom car', staff)[0]
  const group: ForGroup = eitherTeamType(task.type)
    ? {
        side: own.side,
        title: 'Groomers and mechanics',
        choices: [{ id: null, side: own.side, name: 'Anyone', person: null }, ...forGroups(task.type, staff).flatMap((g) => g.choices.filter((c) => c.person))],
      }
    : own
  return { ...group, choices: group.choices.filter((c) => c.person === null || c.id !== task.assignedTo) }
}
