import { describe, expect, it } from 'vitest'
import { COULDNT_REACH, dbErrorWords, SOMETHING_WENT_WRONG, words } from './words.ts'

describe('dbErrorWords: only the refusals written for people reach the screen', () => {
  it.each([
    ['P0001', 'That job is for Rosie.', 'That job is for Rosie.'],
    ['22023', 'Pick a groomer who is on the board, or Any groomer.', 'Pick a groomer who is on the board, or Any groomer.'],
    ['42501', 'You are not allowed to do that.', 'You are not allowed to do that.'],
    ['42501', 'permission denied for function start_task', SOMETHING_WENT_WRONG],
    ['23514', 'new row for relation "tasks" violates check constraint "tasks_finish_note_check"', SOMETHING_WENT_WRONG],
    ['23505', 'duplicate key value violates unique constraint "cars_pkey"', SOMETHING_WENT_WRONG],
    [undefined, 'TypeError: Failed to fetch', COULDNT_REACH],
    ['', 'fetch failed', COULDNT_REACH],
    ['23514', 'canceling statement due to statement timeout', SOMETHING_WENT_WRONG],
    [undefined, 'The resource already exists', SOMETHING_WENT_WRONG],
  ])('code %s, "%s"', (code, message, shown) => expect(dbErrorWords({ code, message })).toBe(shown))
})

describe('dbErrorWords by error type', () => {
  it('a storage upload that failed without an HTTP status says to check the connection; with a status it falls back', () => {
    expect(dbErrorWords({ name: 'StorageUnknownError', message: 'x' })).toBe(COULDNT_REACH)
    expect(dbErrorWords({ name: 'StorageApiError', message: 'The resource already exists', status: 409 })).toBe(SOMETHING_WENT_WRONG)
  })
})

describe('words', () => {
  it('shows our own errors, and the plain fallback for anything else', () => {
    expect(words(new Error('Only a queued task can be started.'))).toBe('Only a queued task can be started.')
    expect(words(new TypeError('Failed to fetch'))).toBe(COULDNT_REACH)
    expect(words(Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }))).toBe(COULDNT_REACH)
    expect(words(Object.assign(new Error('boom'), { name: 'StorageUnknownError' }))).toBe(COULDNT_REACH)
    expect(words('boom')).toBe(SOMETHING_WENT_WRONG)
  })
})
