// @vitest-environment happy-dom
import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { addDays, fullDayLabel, lastBookableDay, monthLabel, stepMonth, weekOf } from '../domain/calendar.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { Task } from '../domain/types.ts'
import { yardAt } from '../lib/time.ts'
import { AppProvider } from '../state.tsx'
import Calendar from './Calendar.tsx'

// A fixed clock (only Date is faked, so timers and userEvent run as normal), so the tests never depend on the day they run on.
const NOW = new Date('2026-12-04T00:00:00Z') // 4 Dec 2026, 1pm in Christchurch
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const today = yardDate(NOW)
const EDITED = '2026-12-03T22:00:00Z'
// Days relative to today.
const later = addDays(today, 3)
const nextWeek = addDays(today, 7)

async function setup(who: string, tasks: Task[], extra: Partial<DataStore> = {}, path = '/calendar') {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const store = { load: async () => state, subscribe: () => () => {}, ...extra } as unknown as DataStore
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[path]}>
        <Calendar />
      </MemoryRouter>
    </AppProvider>,
  )
  await screen.findByRole('heading', { name: 'Calendar' })
}

const dayButton = (day: string) => new RegExp(`^(Today, )?${fullDayLabel(day)},`)
/** Taps a day (all the days used here are in the month on show). */
const tap = (user: ReturnType<typeof userEvent.setup>, day: string) => user.click(screen.getByRole('button', { name: dayButton(day) }))
const jobsOn = (day: string) => screen.getByRole('list', { name: `Jobs on ${fullDayLabel(day)}` })

describe('Calendar (Phase 26: the month grid)', () => {
  it('shows this month with today picked, and lists today\'s jobs under its date', async () => {
    await setup('rj', [makeTask({ id: 'a', type: 'Groom car', rego: 'GBA101', scheduledFor: today, assignedTo: null })])
    expect(screen.getByRole('heading', { name: monthLabel(today) })).toBeTruthy()
    expect(screen.getByRole('heading', { name: new RegExp(fullDayLabel(today)) })).toBeTruthy()
    expect(screen.getByRole('button', { name: new RegExp(`^Today, ${fullDayLabel(today)}, 1 job`) }).closest('[role=gridcell]')?.getAttribute('aria-selected')).toBe('true')
    const list = jobsOn(today)
    expect(within(list).getByText('GBA101')).toBeTruthy()
    expect(within(list).getByText('Any groomer')).toBeTruthy()
  })

  it('a tapped day lists its jobs, with who each is for, and the last day goes', async () => {
    const user = userEvent.setup()
    await setup('rj', [
      makeTask({ id: 'a', rego: 'GBA101', scheduledFor: today }),
      makeTask({ id: 'b', type: 'Other', rego: 'GBA102', scheduledFor: later, assignedTo: 'eyad' }),
    ])
    expect(screen.queryByText('GBA102')).toBeNull()
    await tap(user, later)
    expect(within(jobsOn(later)).getByText('Eyad')).toBeTruthy()
    expect(screen.queryByText('GBA101')).toBeNull()
  })

  it('lays a day out by the hour: Any time first, then each job under its hour, and a Now line only today', async () => {
    const user = userEvent.setup()
    await setup('rj', [
      makeTask({ id: 'a', rego: 'GBA101', scheduledFor: today }),
      makeTask({ id: 'b', rego: 'GBA102', scheduledFor: today, startBy: yardAt(today, '10:40') }),
      makeTask({ id: 'c', rego: 'GBA103', scheduledFor: today, doneBy: yardAt(today, '15:05') }),
      makeTask({ id: 'd', rego: 'GBA104', scheduledFor: later, startBy: yardAt(later, '11:00') }),
    ])
    const list = jobsOn(today)
    expect(within(list).getByText('Any time')).toBeTruthy()
    const order = within(list).getAllByRole('article').map((a) => a.getAttribute('aria-label'))
    expect(order).toEqual(['Groom car GBA101', 'Groom car GBA102', 'Groom car GBA103'])
    expect(within(screen.getByRole('region', { name: 'By the hour' })).getByText('Start by')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'By the hour' })).getByText('3:05 pm')).toBeTruthy()
    expect(screen.getByText('Now 1:00 pm')).toBeTruthy()
    await tap(user, later)
    expect(screen.queryByText(/^Now /)).toBeNull()
    expect(within(jobsOn(later)).getByText('11:00 am')).toBeTruthy()
  })

  it('says so plainly when the day is empty, still draws the hours with the Now line, and a job with no day is not listed', async () => {
    const user = userEvent.setup()
    await setup('eyad', [makeTask({ id: 'now', rego: 'GBA999', scheduledFor: null })])
    expect(screen.getByText('Nothing booked for this day.')).toBeTruthy()
    expect(screen.queryByText('GBA999')).toBeNull()
    expect(within(jobsOn(today)).queryAllByRole('article')).toHaveLength(0)
    // The timeline is there on an empty day: the rows 8 am to 5 pm (the day ends at 6 pm) and today's Now line (1 pm here).
    const hours = screen.getByRole('region', { name: 'By the hour' })
    expect(within(hours).getByText('8 am')).toBeTruthy()
    expect(within(hours).getByText('5 pm')).toBeTruthy()
    expect(within(hours).getByText('Now 1:00 pm')).toBeTruthy()
    // The first row is 8 am, and 8 am to 5 pm is drawn in full: no inner scroll box.
    expect(hours.querySelector('[data-hour]')?.getAttribute('data-hour')).toBe('8')
    expect(hours.className).not.toContain('max-h-85')
    // On a laptop the box fills the height beside the month and the hour rows share it (Phase 31).
    expect(hours.className).toContain('lg:flex-1')
    expect(hours.querySelector('[data-hour]')?.className).toContain('lg:flex-[1_0_auto]')
    // An empty later day: the hours, no Now line.
    await tap(user, later)
    expect(screen.getByText('Nothing booked for this day.')).toBeTruthy()
    expect(within(screen.getByRole('region', { name: 'By the hour' })).getByText('8 am')).toBeTruthy()
    expect(screen.queryByText(/^Now /)).toBeNull()
  })

  it('scrolls the hours only when a job runs outside 8 am to 5 pm', async () => {
    await setup('rj', [makeTask({ id: 'late', rego: 'GBA404', scheduledFor: today, startBy: yardAt(today, '19:30') })])
    const hours = screen.getByRole('region', { name: 'By the hour' })
    expect(hours.className).toContain('max-h-85')
    expect(within(hours).getByText('7 pm')).toBeTruthy()
  })

  it('opens on the day in the address, and falls back to today for a day that is not bookable', async () => {
    await setup('rj', [makeTask({ id: 'n', rego: 'GBA303', scheduledFor: nextWeek })], {}, `/calendar?day=${nextWeek}`)
    expect(screen.getByText('GBA303')).toBeTruthy()
    cleanup()
    for (const bad of [addDays(today, -1), addDays(lastBookableDay(today), 1), '2026-12-45', 'soon']) {
      await setup('rj', [makeTask({ id: 'n', rego: 'GBA303', scheduledFor: nextWeek })], {}, `/calendar?day=${bad}`)
      expect(screen.getByRole('heading', { name: new RegExp(fullDayLabel(today)) })).toBeTruthy()
      expect(screen.queryByText('GBA303')).toBeNull()
      cleanup()
    }
  })

  it('steps by a month with the buttons, stopping at this month and at the last bookable month', async () => {
    const user = userEvent.setup()
    await setup('tracy', [])
    const prev = () => screen.getByRole('button', { name: /Previous month/ }) as HTMLButtonElement
    const next = () => screen.getByRole('button', { name: /Next month/ }) as HTMLButtonElement
    expect(prev().disabled).toBe(true)
    await user.click(next())
    expect(prev().disabled).toBe(false)
    expect(screen.getByRole('heading', { name: monthLabel(stepMonth(today, 1)) })).toBeTruthy()
    for (let i = 0; i < 4 && !next().disabled; i++) await user.click(next())
    expect(next().disabled).toBe(true)
    expect(screen.getByRole('heading', { name: monthLabel(lastBookableDay(today)) })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'This month' }))
    expect(screen.getByRole('heading', { name: monthLabel(today) })).toBeTruthy()
    expect(prev().disabled).toBe(true)
  })

  it('marks the days with a job for the groomer who is signed in', async () => {
    await setup('eyad', [makeTask({ id: 'a', scheduledFor: today, assignedTo: 'eyad' }), makeTask({ id: 'b', scheduledFor: later, assignedTo: null })])
    expect(screen.getAllByTestId('mine-marker')).toHaveLength(1)
  })

  describe('the card opens the job pop-up, with Edit and Cancel job inside (Phase 32)', () => {
    // The version the edit sends back is the last change's time (the pop-up writes it out, so it has to be a real one).
    const booked = (day = today) => makeTask({ id: 'b', rego: 'GBA101', createdBy: 'rosie', scheduledFor: day, editedAt: EDITED })
    const card = () => screen.getByRole('button', { name: 'Groom car GBA101, show details' })
    const popup = () => screen.getByRole('dialog', { name: 'Groom car' })
    const actions = () => within(popup()).queryAllByRole('button', { name: /^(Edit|Cancel job)$/ })
    const openPopup = async (user: ReturnType<typeof userEvent.setup>) => {
      await user.click(card())
      return popup()
    }

    it('the card has no buttons of its own: one button named with the job, the rego and its time', async () => {
      await setup('rj', [booked(), makeTask({ id: 't', type: 'Airport pickup', rego: 'GBA102', scheduledFor: today, startBy: yardAt(today, '09:30') })])
      expect(screen.queryAllByRole('button', { name: /^(Edit|Cancel)/ })).toHaveLength(0)
      expect(card()).toBeTruthy()
      expect(screen.getByRole('button', { name: 'Airport pickup GBA102, start by 9:30 am, show details' })).toBeTruthy()
    })

    it('a groomer can open it and sees the details but no Edit or Cancel job', async () => {
      const user = userEvent.setup()
      await setup('eyad', [booked()])
      const box = await openPopup(user)
      expect(within(box).getByText('GBA101')).toBeTruthy()
      expect(actions()).toHaveLength(0)
    })

    it('sales gets them on their own job only; Tracy and RJ on any', async () => {
      const user = userEvent.setup()
      await setup('martin', [booked()])
      await openPopup(user)
      expect(actions()).toHaveLength(0)
      cleanup()
      await setup('rosie', [booked()])
      await openPopup(user)
      expect(actions().map((b) => b.textContent)).toEqual(['Edit', 'Cancel job'])
      cleanup()
      await setup('tracy', [booked()])
      await openPopup(user)
      expect(actions()).toHaveLength(2)
    })

    it('opens with Enter and with Space, and focus goes back to the card when it closes', async () => {
      const user = userEvent.setup()
      await setup('rj', [booked()])
      card().focus()
      await user.keyboard('{Enter}')
      expect(popup()).toBeTruthy()
      await user.click(within(popup()).getByRole('button', { name: 'Close' }))
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(card())
      await user.keyboard(' ')
      expect(popup()).toBeTruthy()
    })

    it('the rego plate opens the car on the map, not the pop-up', async () => {
      const user = userEvent.setup()
      const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [{ rego: 'GBA101', make: 'Toyota Hilux', colour: 'White', yardId: null, slot: null, status: 'needs_groom' }], tasks: [booked()], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
      await setup('rj', [], { load: async () => state })
      const plate = await screen.findByRole('link', { name: 'GBA101' })
      expect(plate.getAttribute('href')).toBe('/yards?car=GBA101')
      await user.click(plate)
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('Cancel job asks first, then cancels and closes the pop-up', async () => {
      const user = userEvent.setup()
      const cancelTask = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }))
      await setup('rj', [booked()], { cancelTask })
      const box = await openPopup(user)
      await user.click(within(box).getByRole('button', { name: 'Cancel job' }))
      expect(cancelTask).not.toHaveBeenCalled()
      const ask = within(box).getByRole('group', { name: 'Are you sure?' })
      expect(within(ask).getByText(/can't be brought back/)).toBeTruthy()
      await user.click(within(ask).getByRole('button', { name: 'Cancel job' }))
      expect(cancelTask).toHaveBeenCalledWith('rj', 'b')
      expect(await screen.findByText('Cancelled Groom car GBA101.')).toBeTruthy()
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement?.getAttribute('data-day')).toBe(today)
    })

    it('Keep it as it is closes the question without cancelling, back on Cancel job', async () => {
      const user = userEvent.setup()
      const cancelTask = vi.fn()
      await setup('rj', [booked()], { cancelTask })
      const box = await openPopup(user)
      await user.click(within(box).getByRole('button', { name: 'Cancel job' }))
      await user.click(within(box).getByRole('button', { name: 'Keep it as it is' }))
      expect(cancelTask).not.toHaveBeenCalled()
      expect(screen.queryByRole('group', { name: 'Are you sure?' })).toBeNull()
      expect(document.activeElement).toBe(within(box).getByRole('button', { name: 'Cancel job' }))
    })

    it('Edit opens the form with the day, and an untouched save sends the same day and closes the pop-up', async () => {
      const user = userEvent.setup()
      const updateTask = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [booked(nextWeek)], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }))
      await setup('rj', [booked(nextWeek)], { updateTask })
      await tap(user, nextWeek)
      const box = await openPopup(user)
      expect(within(box).getByText(/^Booked for /)).toBeTruthy()
      expect(within(box).queryByText('Waiting')).toBeNull()
      await user.click(within(box).getByRole('button', { name: 'Edit' }))
      expect((screen.getByLabelText('Day') as HTMLInputElement).value).toBe(nextWeek)
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(updateTask).toHaveBeenCalledWith('rj', 'b', expect.objectContaining({ scheduledFor: nextWeek }), EDITED)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement).toBe(card())
    })

    it('a failed edit shows its refusal once, in the form, and not again in the pop-up after the form closes', async () => {
      const user = userEvent.setup()
      const updateTask = vi.fn(async () => {
        throw Object.assign(new Error('That job changed. Look again.'), { code: 'P0001' })
      })
      await setup('rj', [booked()], { updateTask })
      const box = await openPopup(user)
      await user.click(within(box).getByRole('button', { name: 'Edit' }))
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(updateTask).toHaveBeenCalled()
      expect(await screen.findAllByRole('alert')).toHaveLength(1)
      await user.click(screen.getByRole('button', { name: 'Back' }))
      expect(popup()).toBeTruthy()
      expect(screen.queryAllByRole('alert')).toHaveLength(0)
    })

    it('closes and puts focus on the day when its job goes away elsewhere while open', async () => {
      const user = userEvent.setup()
      let tasks = [booked()]
      let changed = () => {}
      const load = async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks, log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] })
      await setup('rj', [], { load, subscribe: (cb: () => void) => ((changed = cb), () => {}) })
      await openPopup(user)
      tasks = []
      await act(async () => changed())
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(document.activeElement?.getAttribute('data-day')).toBe(today)
    })
  })
})


describe('Calendar on a phone (Phase 32: the strip of seven days)', () => {
  beforeEach(() => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(max-width: 639px)', addEventListener: () => {}, removeEventListener: () => {} }))
  })
  afterEach(() => vi.unstubAllGlobals())

  const strip = () => screen.getByRole('group', { name: 'Days' })
  const pressed = () => within(strip()).getAllByRole('button').filter((b) => b.getAttribute('aria-pressed') === 'true')

  it('leads with today and the next six days as buttons with spoken names, today marked and picked, and no month', async () => {
    const user = userEvent.setup()
    await setup('rj', [makeTask({ id: 'a', rego: 'GBA101', scheduledFor: later }), makeTask({ id: 'b', rego: 'GBA102', scheduledFor: later })])
    expect(screen.queryByRole('grid')).toBeNull()
    const days = within(strip()).getAllByRole('button')
    expect(days).toHaveLength(7)
    expect(days.map((b) => b.dataset.stripDay)).toEqual(Array.from({ length: 7 }, (_, i) => addDays(today, i)))
    expect(days[0].getAttribute('aria-label')).toBe(`Today, ${fullDayLabel(today)}, no bookings`)
    expect(days[0].getAttribute('aria-current')).toBe('date')
    expect(pressed()).toEqual([days[0]])
    expect(days[3].getAttribute('aria-label')).toBe(`${fullDayLabel(later)}, 2 bookings`)
    expect(days[3].querySelectorAll('.rounded-full')).toHaveLength(2)
    // Tapping a day picks it and lists its jobs under the strip.
    await user.click(days[3])
    expect(pressed()).toEqual([days[3]])
    expect(within(jobsOn(later)).getByText('GBA101')).toBeTruthy()
    expect(screen.getByText('2 booked')).toBeTruthy()
  })

  it('Month opens the month grid on the picked day; tapping a day there goes back to the strip on that day, with focus on it', async () => {
    const user = userEvent.setup()
    const far = addDays(today, 10)
    await setup('rj', [makeTask({ id: 'f', rego: 'GBA110', scheduledFor: far })])
    await user.click(screen.getByRole('button', { name: 'Month' }))
    expect(screen.queryByRole('group', { name: 'Days' })).toBeNull()
    expect(document.activeElement?.getAttribute('data-day')).toBe(today)
    // The arrow keys move the day in the month without closing it.
    await user.keyboard('{ArrowRight}')
    expect(screen.getByRole('grid')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: dayButton(far) }))
    // A day past the rolling seven: the strip shows the Monday-to-Sunday week that holds it, and Today goes back.
    expect(screen.queryByRole('grid')).toBeNull()
    expect(within(strip()).getAllByRole('button').map((b) => b.dataset.stripDay)).toEqual(weekOf(far))
    expect(pressed().map((b) => b.dataset.stripDay)).toEqual([far])
    expect(document.activeElement?.getAttribute('data-strip-day')).toBe(far)
    expect(within(jobsOn(far)).getByText('GBA110')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Today' }))
    expect(within(strip()).getAllByRole('button')[0].dataset.stripDay).toBe(today)
    expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
  })

  it('picking a day in the month that is already in the strip focuses it only once the address has it (the strip is redrawn then)', async () => {
    const user = userEvent.setup()
    // Viewing the week that holds today+7, which also holds today+3; picking today+3 brings back the rolling seven.
    await setup('rj', [], {}, `/calendar?day=${nextWeek}`)
    expect(within(strip()).getAllByRole('button').map((b) => b.dataset.stripDay)).toContain(later)
    await user.click(screen.getByRole('button', { name: 'Month' }))
    // Whether the day's button was already picked when it was focused: before the fix it was focused in the old strip, not yet picked.
    const pickedWhenFocused: (string | null)[] = []
    const realFocus = HTMLElement.prototype.focus
    const spy = vi.spyOn(HTMLElement.prototype, 'focus').mockImplementation(function (this: HTMLElement, options?: FocusOptions) {
      if (this.dataset.stripDay === later) pickedWhenFocused.push(this.getAttribute('aria-pressed'))
      realFocus.call(this, options)
    })
    await user.click(screen.getByRole('button', { name: dayButton(later) }))
    spy.mockRestore()
    expect(within(strip()).getAllByRole('button')[0].dataset.stripDay).toBe(today)
    expect(pressed().map((b) => b.dataset.stripDay)).toEqual([later])
    expect(document.activeElement?.getAttribute('data-strip-day')).toBe(later)
    expect(pickedWhenFocused).toEqual(['true'])
  })

  it('Close month goes back to the strip without changing the day', async () => {
    const user = userEvent.setup()
    await setup('rj', [], {}, `/calendar?day=${later}`)
    await user.click(screen.getByRole('button', { name: 'Month' }))
    await user.click(screen.getByRole('button', { name: 'Close month' }))
    expect(pressed().map((b) => b.dataset.stripDay)).toEqual([later])
    expect(document.activeElement?.getAttribute('data-strip-day')).toBe(later)
  })
})
