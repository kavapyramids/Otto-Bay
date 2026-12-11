import { NOTE_MAX } from './cars.ts'
import { cleanFeedbackText } from './feedback.ts'
import { isAdmin } from './permissions.ts'
import { MAX_PHOTOS } from './photos.ts'
import type { Staff } from './types.ts'

/**
 * A car's Notes (Phase 16; Damage notes until Phase 30, now the one place for notes on a car: damage, photos, anything). Same rules and words as add_car_note,
 * add_car_note_photo and delete_car_note in the database. Always on (no switch since Phase 24).
 */
export interface CarNote {
  id: string
  body: string
  /** The admin's is "Karlos (KP)" to the admin and "Office" to everyone else (Phase 26). */
  authorName: string
  /** ISO time. */
  createdAt: string
  /** The caller wrote it. */
  mine: boolean
  /** Paths in the car-note-photos bucket, oldest first. */
  photoPaths: string[]
  /** Who added each photo, in the same order (the admin as for authorName). */
  photoAddedBy: string[]
}

/** Photos on a note are the same rule as photos on a job. */
export const MAX_CAR_NOTE_PHOTOS = MAX_PHOTOS
export const CAR_NOTE_MAX = NOTE_MAX
export const CAR_NOTES_PER_DAY = 30
/** Files a person adds to the car-note bucket in a yard day (the file guard's cap). */
export const CAR_NOTE_PHOTOS_PER_DAY = 20

const BLANK_NOTE_WORDS = 'Write something first.'
const NOTE_TOO_LONG_WORDS = `A note can be up to ${CAR_NOTE_MAX} characters.`
export const NOTES_LIMIT_WORDS = `That's ${CAR_NOTES_PER_DAY} car notes for today. You can add more tomorrow.`
export const PHOTOS_LIMIT_WORDS = `That's ${CAR_NOTE_PHOTOS_PER_DAY} car note photos for today. You can add more tomorrow.`
export const NOTE_FULL_WORDS = `This note has ${MAX_CAR_NOTE_PHOTOS} photos, the most it takes.`
export const NOTE_HINT = 'For example: dent on rear door, or back from the panel shop. No customer names or phone numbers.'

/** The text as it is stored: control characters and new lines become spaces, then blank characters are trimmed off both ends. */
export const cleanCarNote = (body: string): string => cleanFeedbackText(body.replace(/\p{Cc}/gu, ' '))

/** Why this text can't be saved, or null. Counted on the cleaned text, like the database. */
export function carNoteProblem(body: string): string | null {
  const text = cleanCarNote(body)
  if (text.length === 0) return BLANK_NOTE_WORDS
  return [...text].length > CAR_NOTE_MAX ? NOTE_TOO_LONG_WORDS : null
}

/** How many more photos a note takes. Anyone who may write notes adds them, to any note, at any time. */
export const notePhotoRoom = (note: Pick<CarNote, 'photoPaths'>): number => Math.max(0, MAX_CAR_NOTE_PHOTOS - note.photoPaths.length)

/** Managers, general managers and the admin delete notes. */
export const canDeleteCarNote = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'manager' || staff.role === 'gm' || isAdmin(staff)
