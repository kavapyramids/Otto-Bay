import { describe, expect, it } from 'vitest'
import { MAX_PHOTOS } from './photos.ts'
import { canAddPhotos, canDeleteCarNote, carNoteProblem, cleanCarNote, MAX_CAR_NOTE_PHOTOS, type CarNote } from './carNotes.ts'
import type { Role, Staff } from './types.ts'

const person = (role: Role): Staff => ({ id: role, name: role, role, rank: 0, shiftStatus: 'on_shift', active: true })
const NOW = new Date('2026-11-28T10:00:00Z')
const note = (over: Partial<CarNote> = {}): CarNote => ({ id: 'n1', body: 'Dent on rear door', authorName: 'Eyad', createdAt: '2026-11-28T09:50:00Z', mine: true, photoPaths: [], ...over })

describe('carNoteProblem', () => {
  it('accepts 1 to 200 characters', () => {
    expect(carNoteProblem('Dent on rear door')).toBeNull()
    expect(carNoteProblem('x'.repeat(200))).toBeNull()
  })
  it('refuses blank text, including spaces, new lines and invisible characters, in the database words', () => {
    for (const blank of ['', '   ', '\n\t', '\u200B\u00A0']) expect(carNoteProblem(blank)).toBe('Write something first.')
  })
  it('refuses more than 200 characters, in the database words', () => {
    expect(carNoteProblem('x'.repeat(201))).toBe('A note can be up to 200 characters.')
  })
  it('counts the cleaned text: spaces at the ends do not count against the 200', () => {
    expect(carNoteProblem(`  ${'x'.repeat(200)}  `)).toBeNull()
  })
})

describe('cleanCarNote', () => {
  it('turns control characters and new lines into spaces and trims blank characters off both ends', () => {
    expect(cleanCarNote('  Dent\non\tdoor \u200B')).toBe('Dent on door')
  })
})

describe('canDeleteCarNote', () => {
  it.each<[Role, boolean]>([['manager', true], ['gm', true], ['admin', true], ['groomer', false], ['sales', false]])('%s: %s', (role, ok) => {
    expect(canDeleteCarNote(person(role))).toBe(ok)
  })
})

describe('canAddPhotos', () => {
  it('is for the author inside the 15 minutes', () => {
    expect(canAddPhotos(note(), NOW)).toBe(true)
  })
  it('is not for anyone else', () => {
    expect(canAddPhotos(note({ mine: false }), NOW)).toBe(false)
  })
  it('stops at exactly 15 minutes, like the database (created_at must be after now minus 15 minutes)', () => {
    expect(canAddPhotos(note({ createdAt: '2026-11-28T09:45:01Z' }), NOW)).toBe(true)
    expect(canAddPhotos(note({ createdAt: '2026-11-28T09:45:00Z' }), NOW)).toBe(false)
  })
  it('is not for a note that already has the most photos', () => {
    expect(canAddPhotos(note({ photoPaths: ['a', 'b', 'c'] }), NOW)).toBe(false)
  })
})

describe('MAX_CAR_NOTE_PHOTOS', () => {
  it('is the job photo limit (the same rule)', () => {
    expect(MAX_CAR_NOTE_PHOTOS).toBe(MAX_PHOTOS)
    expect(MAX_CAR_NOTE_PHOTOS).toBe(3)
  })
})
