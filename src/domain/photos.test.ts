import { describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { ADMIN, makeTask } from './fixtures.ts'
import { canDeleteTaskPhoto, MAX_PHOTOS, photoProblem, photosOf } from './photos.ts'
import type { Role, Staff } from './types.ts'

const who = (id: string) => STAFF.find((s) => s.id === id)!
const done = makeTask({ id: 'a', status: 'done', flagged: true })

describe('photos on jobs (Phase 6, task 2)', () => {
  it('Eyad adds up to 3 photos to a job he has finished or flagged', () => {
    expect(MAX_PHOTOS).toBe(3)
    expect(photoProblem(who('eyad'), done, 0, 3)).toBeNull()
    expect(photoProblem(who('eyad'), { ...done, flagged: false }, 2, 1)).toBeNull()
  })

  it('no more than 3 a job, counting the ones already there', () => {
    expect(photoProblem(who('eyad'), done, 0, 4)).toBe('Up to 3 photos a job.')
    expect(photoProblem(who('eyad'), done, 2, 2)).toBe('Up to 3 photos a job.')
  })

  it('only the groomer uploads, and only on a finished job', () => {
    expect(photoProblem(who('rosie'), done, 0, 1)).toBe('You are not allowed to do that.')
    expect(photoProblem(who('rj'), done, 0, 1)).toBe('You are not allowed to do that.')
    expect(photoProblem(who('eyad'), { ...done, status: 'in_progress' }, 0, 1)).toBe('Photos go on a finished job.')
  })

  it("only on the groomer's own job, never another groomer's or an Any-groomer one", () => {
    expect(photoProblem(who('charlie'), done, 0, 1)).toBe('You are not allowed to do that.')
    expect(photoProblem(who('eyad'), { ...done, assignedTo: null }, 0, 1)).toBe('You are not allowed to do that.')
    expect(photoProblem(who('charlie'), { ...done, assignedTo: 'charlie' }, 0, 1)).toBeNull()
  })

  it("photosOf lists one job's photos, oldest first", () => {
    const photos = [
      { taskId: 'a', path: 'a/2.jpg', uploadedBy: 'eyad', uploadedAt: '2026-11-24T10:02:00Z' },
      { taskId: 'b', path: 'b/1.jpg', uploadedBy: 'eyad', uploadedAt: '2026-11-24T10:00:00Z' },
      { taskId: 'a', path: 'a/1.jpg', uploadedBy: 'eyad', uploadedAt: '2026-11-24T10:01:00Z' },
    ]
    expect(photosOf(photos, 'a').map((p) => p.path)).toEqual(['a/1.jpg', 'a/2.jpg'])
  })

  it('the KP admin adds photos like a groomer: its own finished job only (Phase 13)', () => {
    expect(photoProblem(ADMIN, { ...done, assignedTo: 'karlos' }, 0, 1)).toBeNull()
    expect(photoProblem(ADMIN, done, 0, 1)).toBe('You are not allowed to do that.')
  })
})

describe('deleting a job photo', () => {
  const person = (role: Role): Staff => ({ id: role, name: role, role, rank: 0, shiftStatus: 'on_shift', active: true })
  it.each<[Role, boolean]>([['manager', true], ['gm', true], ['admin', true], ['groomer', false], ['sales', false]])('%s: %s', (role, ok) => {
    expect(canDeleteTaskPhoto(person(role))).toBe(ok)
  })
})
