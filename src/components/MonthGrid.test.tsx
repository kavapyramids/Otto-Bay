// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bookedByDay, monthGrid } from '../domain/calendar.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { Task } from '../domain/types.ts'
import MonthGrid from './MonthGrid.tsx'

afterEach(cleanup)

// Today is Thursday 3 Dec 2026, so the last bookable day is Wednesday 3 Mar 2027.
const TODAY = '2026-12-03'

function setup(tasks: Task[] = [], { day = TODAY, meId = null }: { day?: string; meId?: string | null } = {}) {
  const onSelect = vi.fn()
  const byDay = bookedByDay(tasks, monthGrid(day).flat())
  render(<MonthGrid day={day} today={TODAY} byDay={byDay} meId={meId} onSelect={onSelect} />)
  return { onSelect }
}
const cell = (name: RegExp | string) => screen.getByRole('button', { name })

describe('MonthGrid', () => {
  it('is a grid of Mon to Sun heads and 42 day buttons, named for the month', () => {
    setup()
    const grid = screen.getByRole('grid', { name: 'December 2026' })
    expect(within(grid).getAllByRole('columnheader').map((h) => h.textContent)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(within(grid).getAllByRole('row')).toHaveLength(7)
    expect(within(grid).getAllByRole('button')).toHaveLength(42)
  })

  it('names the month in a polite live region', () => {
    setup()
    const heading = screen.getByRole('heading', { name: 'December 2026' })
    expect(heading.getAttribute('aria-live')).toBe('polite')
  })

  it('labels each day with its date and its job count, and today says so', () => {
    setup([
      makeTask({ id: 'a', scheduledFor: '2026-12-04' }),
      makeTask({ id: 'b', scheduledFor: '2026-12-04', priority: 'high' }),
      makeTask({ id: 'c', scheduledFor: '2026-12-05' }),
    ])
    expect(cell('Today, Thursday 3 December, no jobs').getAttribute('aria-current')).toBe('date')
    expect(cell(/^Friday 4 December, 2 jobs/)).toBeTruthy()
    expect(cell(/^Saturday 5 December, 1 job(?!s)/)).toBeTruthy()
    expect(cell('Sunday 6 December, no jobs').getAttribute('aria-current')).toBeNull()
  })

  it('puts the priority in words in the label, whatever the screen width', () => {
    setup([makeTask({ id: 'a', scheduledFor: '2026-12-04', priority: 'high' }), makeTask({ id: 'b', scheduledFor: '2026-12-04', priority: null })])
    expect(cell('Friday 4 December, 2 jobs, 1 high priority, 1 medium priority')).toBeTruthy()
  })

  it('marks the days with a job for the signed-in groomer, and not Any groomer jobs', () => {
    setup(
      [
        makeTask({ id: 'mine', scheduledFor: '2026-12-04', assignedTo: 'eyad' }),
        makeTask({ id: 'any', scheduledFor: '2026-12-04', assignedTo: null }),
        makeTask({ id: 'any2', scheduledFor: '2026-12-07', assignedTo: null }),
        makeTask({ id: 'other', scheduledFor: '2026-12-08', assignedTo: 'rosie' }),
      ],
      { meId: 'eyad' },
    )
    expect(cell(/^Friday 4 December, 2 jobs.*, 1 for you$/)).toBeTruthy()
    expect(cell(/^Monday 7 December, 1 job/).getAttribute('aria-label')).not.toContain('for you')
    expect(cell(/^Tuesday 8 December, 1 job/).getAttribute('aria-label')).not.toContain('for you')
    expect(screen.getAllByTestId('mine-marker')).toHaveLength(1)
  })

  it('greys out days that have passed and days beyond 90 days, and they cannot be tapped', async () => {
    const user = userEvent.setup()
    const { onSelect } = setup()
    const past = cell(/^Monday 30 November/) as HTMLButtonElement
    expect(past.disabled).toBe(true)
    await user.click(past)
    expect(onSelect).not.toHaveBeenCalled()
    expect((cell(/^Wednesday 2 December/) as HTMLButtonElement).disabled).toBe(true)
    expect((cell(/^Today, Thursday 3 December/) as HTMLButtonElement).disabled).toBe(false)
  })

  it('is one tab stop: the selected day', () => {
    setup([], { day: '2026-12-10' })
    const stops = screen.getAllByRole('button').filter((b) => b.getAttribute('tabindex') === '0' && b.closest('[role=grid]'))
    expect(stops).toHaveLength(1)
    expect(stops[0].getAttribute('aria-label')).toMatch(/^Thursday 10 December/)
    expect(stops[0].closest('[role=gridcell]')?.getAttribute('aria-selected')).toBe('true')
  })

  it('selects a day when tapped', async () => {
    const user = userEvent.setup()
    const { onSelect } = setup()
    await user.click(cell(/^Friday 11 December/))
    expect(onSelect).toHaveBeenCalledWith('2026-12-11')
  })

  describe('keys', () => {
    const press = async (key: string, day = TODAY) => {
      const user = userEvent.setup()
      const { onSelect } = setup([], { day })
      ;(screen.getAllByRole('button').find((b) => b.getAttribute('tabindex') === '0' && b.closest('[role=grid]')) as HTMLElement).focus()
      await user.keyboard(key)
      return onSelect
    }

    it('arrows move a day or a week', async () => {
      expect(await press('{ArrowRight}', '2026-12-10')).toHaveBeenCalledWith('2026-12-11')
      cleanup()
      expect(await press('{ArrowLeft}', '2026-12-10')).toHaveBeenCalledWith('2026-12-09')
      cleanup()
      expect(await press('{ArrowDown}', '2026-12-10')).toHaveBeenCalledWith('2026-12-17')
      cleanup()
      expect(await press('{ArrowUp}', '2026-12-10')).toHaveBeenCalledWith('2026-12-03')
    })

    it('arrows do not go past the booking limits', async () => {
      expect(await press('{ArrowLeft}')).not.toHaveBeenCalled()
      cleanup()
      expect(await press('{ArrowUp}', '2026-12-08')).not.toHaveBeenCalled()
      cleanup()
      expect(await press('{ArrowRight}', '2027-03-03')).not.toHaveBeenCalled()
      cleanup()
      expect(await press('{ArrowDown}', '2027-02-26')).not.toHaveBeenCalled()
    })

    it('Home and End go to the start and end of the week, kept inside the limits', async () => {
      expect(await press('{Home}', '2026-12-10')).toHaveBeenCalledWith('2026-12-07')
      cleanup()
      expect(await press('{End}', '2026-12-10')).toHaveBeenCalledWith('2026-12-13')
      cleanup()
      expect(await press('{Home}', '2026-12-04')).toHaveBeenCalledWith('2026-12-03') // Monday 30 Nov has passed
      cleanup()
      expect(await press('{End}', '2027-03-03')).not.toHaveBeenCalled() // the Sunday is past the limit: stays put
    })

    it('Page up and Page down change month, keeping the date and the limits', async () => {
      expect(await press('{PageDown}', '2026-12-15')).toHaveBeenCalledWith('2027-01-15')
      cleanup()
      expect(await press('{PageUp}', '2027-01-15')).toHaveBeenCalledWith('2026-12-15')
      cleanup()
      expect(await press('{PageUp}', '2026-12-15')).not.toHaveBeenCalled()
      cleanup()
      expect(await press('{PageDown}', '2027-02-20')).toHaveBeenCalledWith('2027-03-03')
      cleanup()
      expect(await press('{PageDown}', '2027-03-02')).not.toHaveBeenCalled()
    })
  })

  describe('month buttons', () => {
    it('Previous month is off in this month and Next month is off in the last bookable month', () => {
      setup()
      expect((screen.getByRole('button', { name: /Previous month/ }) as HTMLButtonElement).disabled).toBe(true)
      expect((screen.getByRole('button', { name: /Next month/ }) as HTMLButtonElement).disabled).toBe(false)
      cleanup()
      setup([], { day: '2027-03-01' })
      expect((screen.getByRole('button', { name: /Next month/ }) as HTMLButtonElement).disabled).toBe(true)
      expect((screen.getByRole('button', { name: /Previous month/ }) as HTMLButtonElement).disabled).toBe(false)
    })

    it('step by a month, kept inside the limits, and This month returns to today', async () => {
      const user = userEvent.setup()
      const { onSelect } = setup([], { day: '2026-12-20' })
      await user.click(screen.getByRole('button', { name: /Next month/ }))
      expect(onSelect).toHaveBeenLastCalledWith('2027-01-20')
      await user.click(screen.getByRole('button', { name: 'This month' }))
      expect(onSelect).toHaveBeenLastCalledWith(TODAY)
      cleanup()
      const back = setup([], { day: '2027-01-02' })
      await user.click(screen.getByRole('button', { name: /Previous month/ }))
      expect(back.onSelect).toHaveBeenLastCalledWith(TODAY) // 2 Dec has passed: clamped to today
    })
  })
})
