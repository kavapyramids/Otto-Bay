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

async function setup(who: string, tasks: Task[]) {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks, log: [], photos: [] }
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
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
})
