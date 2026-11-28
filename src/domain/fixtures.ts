import type { Task } from './types.ts'

/** Test helper: the KP admin login (Phase 13), the demo store's own. Never in the seed or the sample data. */
export { ADMIN } from '../data/demoStore.ts'

/** Test helper: a queued Medium-blank task from Rosie for Eyad, with any field overridden. */
export function makeTask(over: Partial<Task> = {}): Task {
  return {
    id: 't1',
    type: 'Groom car',
    details: '',
    rego: null,
    priority: null,
    startBy: null,
    doneBy: null,
    createdBy: 'rosie',
    createdAt: '2026-11-24T09:00:00',
    status: 'queued',
    startedAt: null,
    finishedAt: null,
    finishNote: null,
    flagged: false,
    editedAt: null,
    assignedTo: 'eyad',
    scheduledFor: null,
    ...over,
  }
}
