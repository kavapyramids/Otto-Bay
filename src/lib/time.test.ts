import { describe, expect, it } from 'vitest'
import { timeLabel } from './time.ts'

describe('timeLabel', () => {
  const now = new Date('2026-11-24T10:00:00')

  it('counts down before the due time', () => {
    expect(timeLabel(new Date('2026-11-24T10:25:00'), now)).toBe('due in 25 min')
  })

  it('counts up once overdue', () => {
    expect(timeLabel(new Date('2026-11-24T09:52:00'), now)).toBe('8 min overdue')
  })
})
