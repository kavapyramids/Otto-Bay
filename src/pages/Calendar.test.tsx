// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { addDays, dayLabel, weekOf } from '../domain/calendar.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { Task } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
import Calendar from './Calendar.tsx'

afterEach(cleanup)

function screenIs(width: 'phone' | 'wide') {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') ? width === 'wide' : false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

const today = yardDate(new Date())
const thisWeek = weekOf(today)
/** A day in next week, so the tests never depend on which weekday they run on. */
const nextWeekDay = weekOf(addDays(today, 7))[2]

async function setup(who: string, tasks: Task[], extra: Partial<DataStore> = {}) {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks, log: [], photos: [] }
  const store = { load: async () => state, subscribe: () => () => {}, ...extra } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <Calendar />
      </MemoryRouter>
    </AppProvider>,
  )
  await screen.findByRole('heading', { name: 'Calendar' })
}

describe('Calendar (Phase 14)', () => {
  beforeEach(() => screenIs('wide'))

  it('lists a week with jobs on two days, each under its day, with who it is for', async () => {
    await setup('rj', [
      makeTask({ id: 'a', type: 'Groom car', rego: 'GBA101', scheduledFor: thisWeek[4], assignedTo: null }),
      makeTask({ id: 'b', type: 'Other', rego: 'GBA102', scheduledFor: thisWeek[1], assignedTo: 'eyad' }),
    ])
    const friday = screen.getByRole('list', { name: `Jobs on ${dayLabel(thisWeek[4])}` })
    expect(within(friday).getByText('GBA101')).toBeTruthy()
    expect(within(friday).getByText('Any groomer')).toBeTruthy()
    const tuesday = screen.getByRole('list', { name: `Jobs on ${dayLabel(thisWeek[1])}` })
    expect(within(tuesday).getByText('Eyad')).toBeTruthy()
    expect(screen.queryByText('Nothing booked this week.')).toBeNull()
  })

  it('says so plainly when the week is empty, and a job with no day is not listed', async () => {
    await setup('eyad', [makeTask({ id: 'now', rego: 'GBA999', scheduledFor: null })])
    expect(screen.getByText('Nothing booked this week.')).toBeTruthy()
    expect(screen.queryByText('GBA999')).toBeNull()
  })

  it('steps to next week and back, and This week returns', async () => {
    const user = userEvent.setup()
    await setup('tracy', [makeTask({ id: 'n', rego: 'GBA303', scheduledFor: nextWeekDay })])
    expect(screen.queryByText('GBA303')).toBeNull()
    expect((screen.getByRole('button', { name: /Previous week/ }) as HTMLButtonElement).disabled).toBe(true)
    await user.click(screen.getByRole('button', { name: /Next week/ }))
    expect(screen.getByText('GBA303')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Previous week/ }))
    expect(screen.queryByText('GBA303')).toBeNull()
    await user.click(screen.getByRole('button', { name: /Next week/ }))
    await user.click(screen.getByRole('button', { name: 'This week' }))
    expect(screen.getByText('Nothing booked this week.')).toBeTruthy()
  })

  it('on a phone shows empty days as one quiet line', async () => {
    screenIs('phone')
    await setup('rosie', [makeTask({ id: 'a', rego: 'GBA101', scheduledFor: thisWeek[4] })])
    expect(screen.getAllByText('Nothing booked')).toHaveLength(6)
    expect(screen.getByText('GBA101')).toBeTruthy()
  })

  describe('Edit and Cancel', () => {
    const booked = (day = thisWeek[4]) => makeTask({ id: 'b', rego: 'GBA101', createdBy: 'rosie', scheduledFor: day, editedAt: 'v1' })
    const buttons = () => screen.queryAllByRole('button', { name: /^(Edit|Cancel) / })

    it('a groomer sees no buttons', async () => {
      await setup('eyad', [booked()])
      expect(screen.getByText('GBA101')).toBeTruthy()
      expect(buttons()).toHaveLength(0)
    })

    it("sales sees them on their own job only; Tracy and RJ on any", async () => {
      await setup('martin', [booked()])
      expect(buttons()).toHaveLength(0)
      cleanup()
      await setup('rosie', [booked()])
      expect(buttons()).toHaveLength(2)
      cleanup()
      await setup('tracy', [booked()])
      expect(buttons()).toHaveLength(2)
    })

    it('Cancel asks first, then cancels', async () => {
      const user = userEvent.setup()
      const cancelTask = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }))
      await setup('rj', [booked()], { cancelTask })
      await user.click(screen.getByRole('button', { name: 'Cancel Groom car GBA101' }))
      expect(cancelTask).not.toHaveBeenCalled()
      const ask = screen.getByRole('group', { name: 'Are you sure?' })
      expect(within(ask).getByText(/can't be brought back/)).toBeTruthy()
      await user.click(within(ask).getByRole('button', { name: 'Cancel job' }))
      expect(cancelTask).toHaveBeenCalledWith('rj', 'b')
      expect(await screen.findByText('Cancelled Groom car GBA101.')).toBeTruthy()
    })

    it('Keep it as it is closes the question without cancelling', async () => {
      const user = userEvent.setup()
      const cancelTask = vi.fn()
      await setup('rj', [booked()], { cancelTask })
      await user.click(screen.getByRole('button', { name: 'Cancel Groom car GBA101' }))
      await user.click(screen.getByRole('button', { name: 'Keep it as it is' }))
      expect(cancelTask).not.toHaveBeenCalled()
      expect(screen.queryByRole('group', { name: 'Are you sure?' })).toBeNull()
    })

    it('Edit opens the form with the day, and an untouched save sends the same day', async () => {
      const user = userEvent.setup()
      const updateTask = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [booked(nextWeekDay)], log: [], photos: [] }))
      await setup('rj', [booked(nextWeekDay)], { updateTask })
      await user.click(screen.getByRole('button', { name: /Next week/ }))
      await user.click(screen.getByRole('button', { name: 'Edit Groom car GBA101' }))
      expect((screen.getByLabelText('Day (optional)') as HTMLInputElement).value).toBe(nextWeekDay)
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(updateTask).toHaveBeenCalledWith('rj', 'b', expect.objectContaining({ scheduledFor: nextWeekDay }), 'v1')
    })
  })
})
