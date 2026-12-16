import { describe, expect, it } from 'vitest'
import { canBringBack, carKey, cleanColourName, cleanStockNo, keyTaken } from './carRules.ts'

describe('a car key (the database words)', () => {
  it('is the rego for a registered car, tidied, and refuses a bad one', () => {
    expect(carKey(true, ' gba101 ', '')).toEqual({ key: 'GBA101', stock: null })
    expect(carKey(true, '', '40217')).toEqual({ problem: 'Regos are letters and numbers, up to 8.' })
    expect(carKey(true, 'GB-101', null)).toEqual({ problem: 'Regos are letters and numbers, up to 8.' })
    expect(carKey(true, 'ABCDEFGHI', null)).toEqual({ problem: 'Regos are letters and numbers, up to 8.' })
  })

  it('is the stock number for a car with no rego, and a registered car may remember its stock number', () => {
    expect(carKey(false, 'ignored', ' 40217 ')).toEqual({ key: '40217', stock: '40217' })
    expect(carKey(false, '', '')).toEqual({ problem: 'Type the stock number.' })
    expect(carKey(true, 'GBA101', 'st-1')).toEqual({ problem: 'Stock numbers are letters and numbers, up to 8.' })
    expect(carKey(true, 'GBA101', 'ab12')).toEqual({ key: 'GBA101', stock: 'AB12' })
    expect(cleanStockNo('  ')).toBeNull()
  })

  it('may be brought back from a picked-up car only registered under its own rego (database review, 15 Dec 2026)', () => {
    expect(canBringBack({ registered: true }, { registered: true })).toBe(true)
    expect(canBringBack({ registered: false }, { registered: false })).toBe(false)
    expect(canBringBack({ registered: true }, { registered: false })).toBe(false)
    expect(canBringBack({ registered: false }, { registered: true })).toBe(false)
    expect(keyTaken(true)).toBe('Rego already exists')
    expect(keyTaken(false)).toBe('That stock number is already used.')
  })
})

describe('colour names', () => {
  it('are tidied the way add_colour stores them', () => {
    expect(cleanColourName('  burnt   orange ')).toBe('Burnt orange')
    expect(cleanColourName('māori red')).toBe('Māori red')
    expect(cleanColourName('Dark-blue')).toBe('Dark-blue')
    expect(cleanColourName('ĀĒĪŌŪ')).toBe('ĀĒĪŌŪ')
    expect(cleanColourName('mauve\u0304')).toBe('Mauv\u0113') // NFKC folds a typed macron into its vowel
  })

  it('refuse digits, symbols, one letter and more than 20', () => {
    for (const bad of ['', 'R', 'Red 2', 'Red!', '-red', 'A'.repeat(21), 'Red\u200Bish', 'Café', 'Кrasный', 'Red\u3164', 'a\u0301bc']) expect(cleanColourName(bad)).toBeNull()
  })
})
