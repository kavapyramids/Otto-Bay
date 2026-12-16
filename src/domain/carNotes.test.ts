import { describe, expect, it } from 'vitest'
import { MAX_PHOTOS } from './photos.ts'
import { canDeleteCarNote, carNoteProblem, cleanCarNote, latestWords, MAX_CAR_NOTE_PHOTOS, panelSourceWords, NOTE_FULL_WORDS, notePhotoRoom } from './carNotes.ts'
import type { Role, Staff } from './types.ts'

const person = (role: Role): Staff => ({ id: role, name: role, role, rank: 0, shiftStatus: 'on_shift', active: true })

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

describe('notePhotoRoom', () => {
  it.each([
    [0, 3],
    [2, 1],
    [3, 0],
    [4, 0],
  ])('a note with %i photos has room for %i more', (have, room) => {
    expect(notePhotoRoom({ photoPaths: Array.from({ length: have }, (_, i) => `n/${i}.jpg`) })).toBe(room)
  })
})

describe('NOTE_FULL_WORDS', () => {
  it('says the note is full and how many it takes', () => {
    expect(NOTE_FULL_WORDS).toBe('This note has 3 photos, the most it takes.')
  })
})

describe('MAX_CAR_NOTE_PHOTOS', () => {
  it('is the job photo limit (the same rule)', () => {
    expect(MAX_CAR_NOTE_PHOTOS).toBe(MAX_PHOTOS)
    expect(MAX_CAR_NOTE_PHOTOS).toBe(3)
  })
})

describe("where a line in a car's panel came from (Phase 38)", () => {
  it('says the source and the job', () => {
    expect(panelSourceWords({ source: 'car', jobType: null })).toBe('Car note')
    expect(panelSourceWords({ source: 'finish', jobType: 'Service' })).toBe('From a Service job')
    expect(panelSourceWords({ source: 'handover', jobType: 'Groom car' })).toBe('Handed over, Groom job')
    expect(panelSourceWords({ source: 'finish', jobType: 'Other' })).toMatch(/^From an Other/)
  })
  it('says it short with the author for the Cars page', () => {
    expect(latestWords({ source: 'car', jobType: null, authorName: 'Tracy' })).toBe('Car note, Tracy')
    expect(latestWords({ source: 'finish', jobType: 'Service', authorName: 'Hemi' })).toBe('Service job, Hemi')
    expect(latestWords({ source: 'handover', jobType: 'Groom car', authorName: 'Eyad' })).toBe('Handed over, Eyad')
    expect(latestWords({ source: null, jobType: null, authorName: null })).toBeNull()
  })
})
