import { describe, expect, it } from 'vitest'
import { MAX_TRIES, WAIT_MS, addFail, waitLeft, type Fails } from './pinTries.ts'

const fails = (n: number, at = 1000): Fails => Array.from({ length: n }, (_, i) => at + i)

describe('wrong PIN tries', () => {
  it('allows tries until the 5th wrong one', () => {
    expect(waitLeft(fails(MAX_TRIES - 1), 2000)).toBe(0)
  })

  it('waits a minute after the 5th wrong try', () => {
    const five = fails(MAX_TRIES)
    const last = five[five.length - 1]
    expect(waitLeft(five, last)).toBe(WAIT_MS)
    expect(waitLeft(five, last + WAIT_MS - 1)).toBe(1)
    expect(waitLeft(five, last + WAIT_MS)).toBe(0)
  })

  it('starts counting again after the wait', () => {
    const five = fails(MAX_TRIES)
    const after = five[five.length - 1] + WAIT_MS + 5
    expect(addFail(five, after)).toEqual([after])
  })

  it('keeps only the last 5 and never changes the old list', () => {
    const four = fails(4)
    const next = addFail(four, 5000)
    expect(next).toHaveLength(5)
    expect(four).toHaveLength(4)
  })
})
