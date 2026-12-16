import { describe, expect, it } from 'vitest'
import { departmentRangeProblem, departmentReport, departmentTable, receiverTeam } from './departments.ts'
import type { Staff, Task, Team } from './types.ts'

/** Phase 36: the same counts and words as public.department_report (departments.test.sql). */
const person = (id: string, role: Staff['role'], team: Team | null): Staff => ({ id, name: id, role, rank: 0, shiftStatus: 'on_shift', active: true, team })
const staff = [person('sal', 'sales', 'used_cars'), person('gil', 'groomer', 'new_cars'), person('gary', 'groomer', null), person('kiz', 'sales', 'service')]
let n = 0
const job = (over: Partial<Task>): Task => ({
  id: `t${++n}`, type: 'Other', details: '', rego: null, priority: null, startBy: null, doneBy: null, createdBy: 'sal',
  createdAt: '2026-12-16T01:00:00Z', status: 'queued', startedAt: null, finishedAt: null, finishNote: null, flagged: false,
  editedAt: null, assignedTo: null, scheduledFor: null, team: 'groomers', senderTeam: 'used_cars', ...over,
})

describe('receiverTeam', () => {
  it("is the department of the person the job is for or who took it, as they are now", () => {
    expect(receiverTeam(job({ assignedTo: 'gil' }), staff)).toBe('new_cars')
    expect(receiverTeam(job({ assignedTo: 'gary' }), staff)).toBeNull()
    expect(receiverTeam(job({ assignedTo: 'kiz', team: 'service', status: 'in_progress' }), staff)).toBe('service')
  })
  it('a queued job: Any groomer has none, the Service team queue is Service', () => {
    expect(receiverTeam(job({}), staff)).toBeNull()
    expect(receiverTeam(job({ team: 'service' }), staff)).toBe('service')
  })
})

describe('departmentReport', () => {
  const tasks = [
    job({}),
    job({}),
    job({ assignedTo: 'gil' }),
    job({ senderTeam: 'new_cars', team: 'service' }),
    job({ senderTeam: null, team: 'service', status: 'cancelled' }),
    job({ senderTeam: null, createdAt: '2026-12-10T01:00:00Z' }),
    // 11:30 pm on the 16th in Auckland is the 16th at the yard.
    job({ senderTeam: null, team: 'service', createdAt: '2026-12-16T10:30:00Z' }),
  ]
  it('counts jobs by sending and receiving department over yard days, cancelled ones left out, in the database order', () => {
    expect(departmentReport(tasks, staff, '2026-12-15', '2026-12-16')).toEqual([
      { senderTeam: 'new_cars', receiverTeam: 'service', jobs: 1 },
      { senderTeam: 'used_cars', receiverTeam: 'new_cars', jobs: 1 },
      { senderTeam: 'used_cars', receiverTeam: null, jobs: 2 },
      { senderTeam: null, receiverTeam: 'service', jobs: 1 },
    ])
  })
  it('an old job with no sender recorded counts as no department', () => {
    expect(departmentReport(tasks, staff, '2026-12-10', '2026-12-10')).toEqual([{ senderTeam: null, receiverTeam: null, jobs: 1 }])
  })
})

describe('departmentRangeProblem', () => {
  it('the days the right way round, a year at most', () => {
    expect(departmentRangeProblem('2026-12-01', '2026-12-16')).toBeNull()
    expect(departmentRangeProblem('2026-12-16', '2026-12-15')).toBe('Pick a first day on or before the last day.')
    expect(departmentRangeProblem('2025-12-01', '2026-12-16')).toBe('Pick a year or less.')
    expect(departmentRangeProblem('2025-12-16', '2026-12-17')).toBeNull()
  })
})

describe('departmentTable (Reports, Phase 36)', () => {
  it('lays the counts out by sending row and receiving column, with totals, leaving out departments that do not appear', () => {
    const t = departmentTable([
      { senderTeam: 'new_cars', receiverTeam: 'service', jobs: 2 },
      { senderTeam: 'new_cars', receiverTeam: null, jobs: 3 },
      { senderTeam: null, receiverTeam: 'service', jobs: 1 },
    ])
    expect(t.columns).toEqual(['service', null])
    expect(t.rows).toEqual([
      { sender: 'new_cars', cells: [2, 3], total: 5 },
      { sender: null, cells: [1, 0], total: 1 },
    ])
    expect([t.total, t.columnTotals]).toEqual([6, [3, 3]])
  })

  it('is empty for no jobs', () => {
    expect(departmentTable([])).toEqual({ columns: [], rows: [], total: 0, columnTotals: [] })
  })
})
