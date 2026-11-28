import { NOTE_MAX } from './cars.ts'
import { cleanFeedbackText } from './feedback.ts'
import { isAdmin } from './permissions.ts'
import { MAX_PHOTOS } from './photos.ts'
import type { Staff } from './types.ts'

/**
 * Damage notes on cars (Phase 16). A note is for the mechanic: what and where. Same rules and words as add_car_note,
 * add_car_note_photo and delete_car_note in the database. Switched off on live until the paid plan (car_notes_enabled).
 */
export interface CarNote {
  id: string
  body: string
  /** The admin's carries " (KP)". */
  authorName: string
  /** ISO time. */
  createdAt: string
  /** The caller wrote it: only the author adds photos. */
  mine: boolean
  /** Paths in the car-note-photos bucket, oldest first. */
  photoPaths: string[]
}

/** Photos on a note are the same rule as photos on a job. */
export const MAX_CAR_NOTE_PHOTOS = MAX_PHOTOS
export const CAR_NOTE_MAX = NOTE_MAX
/** The author adds photos for this long after writing the note. */
export const PHOTO_WINDOW_MS = 15 * 60_000
export const CAR_NOTES_PER_DAY = 30

export const BLANK_NOTE_WORDS = 'Write something first.'
export const NOTE_TOO_LONG_WORDS = `A note can be up to ${CAR_NOTE_MAX} characters.`
export const NOTES_LIMIT_WORDS = `That's ${CAR_NOTES_PER_DAY} car notes for today. You can add more tomorrow.`
export const PHOTO_WINDOW_WORDS = 'Photos can be added for 15 minutes after the note is written.'
export const NOT_AUTHOR_WORDS = 'Only the person who wrote the note can add its photos.'
export const NOTE_HINT = 'What and where, for example: dent on rear door. No customer names or phone numbers.'

/** The text as it is stored: control characters and new lines become spaces, then blank characters are trimmed off both ends. */
export const cleanCarNote = (body: string): string => cleanFeedbackText(body.replace(/\p{Cc}/gu, ' '))

/** Why this text can't be saved, or null. Counted on the cleaned text, like the database. */
export function carNoteProblem(body: string): string | null {
  const text = cleanCarNote(body)
  if (text.length === 0) return BLANK_NOTE_WORDS
  return [...text].length > CAR_NOTE_MAX ? NOTE_TOO_LONG_WORDS : null
}

/** Managers, general managers and the admin delete notes. */
export const canDeleteCarNote = (staff: Pick<Staff, 'role'>): boolean => staff.role === 'manager' || staff.role === 'gm' || isAdmin(staff)

/** The author, inside the 15 minutes, while the note has room for another photo. */
export const canAddPhotos = (note: CarNote, now: Date): boolean =>
  note.mine && now.getTime() - Date.parse(note.createdAt) < PHOTO_WINDOW_MS && note.photoPaths.length < MAX_CAR_NOTE_PHOTOS
