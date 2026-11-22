import { describe, expect, it } from 'vitest'
import { serverWords, SOMETHING_WENT_WRONG, words } from './words.ts'

describe('serverWords: only the refusals written for people reach the screen', () => {
  it.each([
    'You are not allowed to do that.',
    'Rego already exists',
    'That job is for Rosie.',
    'Rosie is busy: choose "Add to queue" or "I\'ll sort it myself".',
    'The groomer is busy: finish the current task first.',
    'Someone just changed this job. Check it and try again.',
    "That job isn't in your queue.",
    'Slot L-2 is taken by GBA101.',
    'You already have a job in progress. Finish it first.',
    'Only a general manager can reset a manager\'s PIN.',
    'A note can be up to 500 characters.',
    "Saved, but the screen didn't refresh. Pull down or wait a moment.",
  ])('lets "%s" through', (m) => expect(serverWords(m)).toBe(m))

  it.each([
    'new row for relation "tasks" violates check constraint "tasks_finish_note_check"',
    'JWT expired',
    'duplicate key value violates unique constraint "cars_pkey"',
    'Failed to fetch',
    '',
  ])('hides "%s"', (m) => expect(serverWords(m)).toBe(SOMETHING_WENT_WRONG))
})

describe('words', () => {
  it('shows our own errors, and the plain fallback for anything else', () => {
    expect(words(new Error('Only a queued task can be started.'))).toBe('Only a queued task can be started.')
    expect(words(new TypeError('Failed to fetch'))).toBe(SOMETHING_WENT_WRONG)
    expect(words('boom')).toBe(SOMETHING_WENT_WRONG)
  })
})
