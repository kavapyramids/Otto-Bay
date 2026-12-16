import type { Car } from './types.ts'
import { isRegistered } from './cars.ts'

/**
 * The car rules the database enforces (20261222000100_cars.sql), in its words, so the demo store and the forms say the
 * same things. A refusal is returned as text; null means fine.
 */

const KEY = /^[A-Z0-9]{1,8}$/

/** Upper case, trimmed; a blank one counts as none (null). */
export const cleanStockNo = (text: string | null | undefined): string | null => text?.trim().toUpperCase() || null

/** The car's key (its rego, or its stock number while it has no rego) and tidy stock number, or the words it is refused with. */
export function carKey(registered: boolean, rego: string | null | undefined, stockNo: string | null | undefined): { key: string; stock: string | null } | { problem: string } {
  const stock = cleanStockNo(stockNo)
  if (stock && !KEY.test(stock)) return { problem: 'Stock numbers are letters and numbers, up to 8.' }
  if (registered) {
    const key = rego?.trim().toUpperCase() ?? ''
    return KEY.test(key) ? { key, stock } : { problem: 'Regos are letters and numbers, up to 8.' }
  }
  return stock ? { key: stock, stock } : { problem: 'Type the stock number.' }
}

/** Whether a picked-up car's key may be brought back by adding this one: only a registered car back under its own rego. */
export const canBringBack = (gone: Pick<Car, 'registered'>, adding: { registered: boolean }): boolean => isRegistered(gone) && adding.registered

/** The words for a key that is taken. */
export const keyTaken = (registered: boolean): string => (registered ? 'Rego already exists' : 'That stock number is already used.')

export const COLOURS_PER_DAY = 5
export const ADDED_COLOURS_MAX = 80

/** A colour name as add_colour stores it: NFKC, trimmed, runs of spaces made one, first letter a capital. Null if it is refused. Letters are A to Z and the ten macron vowels (the bay names' letters), as in the database. */
export function cleanColourName(name: string): string | null {
  const v = name.normalize('NFKC').trim().replace(/ {2,}/g, ' ')
  if (v.length < 2 || v.length > 20 || !/^[A-Za-z\u0100\u0112\u012A\u014C\u016A\u0101\u0113\u012B\u014D\u016B][A-Za-z\u0100\u0112\u012A\u014C\u016A\u0101\u0113\u012B\u014D\u016B -]+$/.test(v)) return null
  return v.charAt(0).toUpperCase() + v.slice(1)
}

export const COLOUR_NAME_WORDS = 'Colour names use letters, spaces and hyphens, 2 to 20 of them.'
export const COLOURS_TODAY_WORDS = `You've added ${COLOURS_PER_DAY} colours today. Try again tomorrow.`
export const COLOUR_LIST_FULL_WORDS = 'The colour list is full. Ask your manager.'
export const PICK_PAINT_WORDS = 'Pick the closest paint for this colour.'
