import { describe, expect, it } from 'vitest'
import { BODY_TYPES, BODY_TYPE_LABEL, bodyTypeOf, guessBodyType, isBodyType } from './bodyType.ts'
import type { Car } from './types.ts'

const car = (over: Partial<Car> = {}): Car => ({ rego: 'GBA202', make: 'Corolla', colour: 'Red', yardId: null, slot: null, status: 'needs_groom', ...over })

describe('body type (Phase 18)', () => {
  it('lists the six types in order with a label each, and a label for "not sure"', () => {
    expect(BODY_TYPES).toEqual(['hatch', 'sedan', 'suv', 'ute', 'van', 'people_mover'])
    expect(BODY_TYPES.map((t) => BODY_TYPE_LABEL[t])).toEqual(['Hatch', 'Sedan', 'SUV', 'Ute', 'Van', 'People mover'])
    expect(BODY_TYPE_LABEL.unknown).toBe('Not sure')
  })

  it('guesses from common models across many makes', () => {
    const cases: [string, string][] = [
      ['Toyota RAV4', 'suv'],
      ['Mazda CX-5', 'suv'],
      ['Mitsubishi Outlander', 'suv'],
      ['Nissan X-Trail', 'suv'],
      ['Kia Sportage', 'suv'],
      ['Ford Ranger', 'ute'],
      ['Toyota Hilux', 'ute'],
      ['Isuzu D-Max', 'ute'],
      ['Mazda BT-50', 'ute'],
      ['Toyota Hiace', 'van'],
      ['Ford Transit Custom', 'van'],
      ['Mercedes-Benz Sprinter', 'van'],
      ['Honda Odyssey', 'people_mover'],
      ['Kia Carnival', 'people_mover'],
      ['Toyota Alphard', 'people_mover'],
      ['Suzuki Swift', 'hatch'],
      ['Volkswagen Golf', 'hatch'],
      ['Mazda 3', 'hatch'],
      ['Toyota Camry', 'sedan'],
      ['Tesla Model 3', 'sedan'],
      ['Tesla Model Y', 'suv'],
    ]
    for (const [make, type] of cases) expect([make, guessBodyType(make)]).toEqual([make, type])
  })

  it('takes the make and model as one text or two', () => {
    expect(guessBodyType('Toyota', 'Land Cruiser')).toBe('suv')
    expect(guessBodyType(null, 'Hilux')).toBe('ute')
  })

  it('ignores case, spaces and hyphens', () => {
    for (const s of ['C-HR', 'chr', 'c hr', 'C_HR', '  C - HR  ']) expect(guessBodyType(s)).toBe('suv')
    for (const s of ['Land Cruiser', 'LANDCRUISER', 'land-cruiser']) expect(guessBodyType(s)).toBe('suv')
    expect(guessBodyType('rav 4')).toBe('suv')
  })

  it('matches whole words only, so a model name inside another word does not count', () => {
    expect(guessBodyType('Avantime')).toBe('unknown')
    expect(guessBodyType('Fitzroy special')).toBe('unknown')
  })

  it('prefers a longer name over a shorter one inside it', () => {
    expect(guessBodyType('Toyota Corolla')).toBe('hatch')
    expect(guessBodyType('Toyota Corolla Cross')).toBe('suv')
    expect(guessBodyType('Toyota Hilux Surf')).toBe('suv')
    expect(guessBodyType('Hyundai Ioniq 5')).toBe('suv')
    expect(guessBodyType('Hyundai Ioniq 6')).toBe('sedan')
  })

  it('a body word typed in the text wins over the model', () => {
    expect(guessBodyType('Toyota Corolla Sedan')).toBe('sedan')
    expect(guessBodyType('Land Cruiser 79 double cab')).toBe('ute')
    expect(guessBodyType('Holden Commodore ute')).toBe('ute')
    expect(guessBodyType('Some new thing hatchback')).toBe('hatch')
    expect(guessBodyType('people mover')).toBe('people_mover')
  })

  it('ignores a year in the text unless nothing else matches', () => {
    expect(guessBodyType('2008 Toyota Corolla')).toBe('hatch')
    expect(guessBodyType('Toyota Corolla 2008')).toBe('hatch')
    expect(guessBodyType('2019 Mazda CX-5')).toBe('suv')
    expect(guessBodyType('Peugeot 2008')).toBe('suv')
    expect(guessBodyType('Peugeot', '2008')).toBe('suv')
    expect(guessBodyType('1899 thing')).toBe('unknown')
  })

  it('when two model names appear, the later one wins', () => {
    expect(guessBodyType('Subaru Legacy Outback')).toBe('suv')
    expect(guessBodyType('Toyota Corolla Cross')).toBe('suv')
    expect(guessBodyType('Toyota Land Cruiser Prado')).toBe('suv')
  })

  it('reads accented names', () => {
    expect(guessBodyType('Renault Mégane')).toBe('hatch')
    expect(guessBodyType('Škoda Kodiaq')).toBe('suv')
    expect(guessBodyType('Citroën C-Élysée Sedan')).toBe('sedan')
    expect(guessBodyType('Kía Sportagé')).toBe('suv')
  })

  it('says "unknown" when unsure, and never throws on empty or missing text', () => {
    expect(guessBodyType('Toyota')).toBe('unknown')
    expect(guessBodyType('Test car')).toBe('unknown')
    expect(guessBodyType('')).toBe('unknown')
    expect(guessBodyType('   ')).toBe('unknown')
    expect(guessBodyType(null)).toBe('unknown')
    expect(guessBodyType(undefined, undefined)).toBe('unknown')
    expect(guessBodyType('Škoda Kodiaq')).toBe('suv')
    expect(guessBodyType('!!!')).toBe('unknown')
  })

  it('a stored correction always wins over the guess; no stored value means the guess', () => {
    expect(bodyTypeOf(car())).toBe('hatch')
    expect(bodyTypeOf(car({ bodyType: null }))).toBe('hatch')
    expect(bodyTypeOf(car({ bodyType: 'sedan' }))).toBe('sedan')
    expect(bodyTypeOf(car({ make: 'Mystery', bodyType: 'van' }))).toBe('van')
    expect(bodyTypeOf(car({ make: 'Mystery' }))).toBe('unknown')
  })

  it('knows the six stored values and nothing else', () => {
    for (const t of BODY_TYPES) expect(isBodyType(t)).toBe(true)
    for (const t of ['unknown', 'Hatch', 'wagon', '', null, undefined, 3]) expect(isBodyType(t)).toBe(false)
  })
})
