// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import type { LogEntry } from '../data/store.ts'
import { activityLines } from '../domain/activity.ts'
import { makeTask } from '../domain/fixtures.ts'
import { buildReport, todayJobs, todaySummary } from '../domain/reports.ts'
import ActivityFeed from './ActivityFeed.tsx'
import TodayStrip from './TodayStrip.tsx'

afterEach(cleanup)

const NOW = new Date('2026-11-25T14:00:00')
const at = (s: string) => new Date(s).toISOString()
const tasks = [
  makeTask({ id: 'a', rego: 'GBA101', status: 'done', createdAt: at('2026-11-25T08:10:00'), startedAt: at('2026-11-25T08:20:00'), finishedAt: at('2026-11-25T08:50:00'), doneBy: at('2026-11-25T09:00:00') }),
  makeTask({ id: 'go', rego: 'GBB616', status: 'in_progress', createdAt: at('2026-11-25T12:00:00'), startedAt: at('2026-11-25T12:10:00') }),
  makeTask({ id: 'w', rego: 'GBB404', createdAt: at('2026-11-25T13:00:00') }),
]

describe('TodayStrip', () => {
  it('shows the date and time inside the card, under its heading', () => {
    render(<TodayStrip summary={todaySummary(tasks, STAFF, NOW)} jobs={[]} now={NOW} yesterday={buildReport(tasks, STAFF, 'today', NOW)} />)
    const card = screen.getByRole('region', { name: 'Today so far' })
    expect(card.textContent).toContain('Wednesday 25 Nov, 2:00 pm')
  })

  it('shows a ring of jobs done out of the day, three tiles against yesterday, and drops the job chart down from its button (Phase 32)', async () => {
    const user = userEvent.setup()
    // Yesterday by this time: one job, on time, 5 min wait and 25 min job.
    const day = [...tasks, makeTask({ id: 'y', status: 'done', createdAt: at('2026-11-24T08:00:00'), startedAt: at('2026-11-24T08:05:00'), finishedAt: at('2026-11-24T08:30:00'), doneBy: at('2026-11-24T09:00:00') })]
    render(<TodayStrip summary={todaySummary(day, STAFF, NOW)} jobs={todayJobs(day, STAFF, NOW)} now={NOW} yesterday={buildReport(day, STAFF, 'today', NOW)} />)
    expect(screen.getByRole('heading', { name: 'Today so far' })).toBeTruthy()
    expect(screen.getByRole('img', { name: '1 of 3 jobs done today' })).toBeTruthy()
    expect(screen.getByText('1 on the go, 1 waiting')).toBeTruthy()
    const tile = (name: string) => screen.getByRole('region', { name })
    expect(tile('Average wait').textContent).toBe('Average wait10 minYesterday 5 min')
    expect(tile('Average job').textContent).toBe('Average job30 minYesterday 25 min')
    expect(tile('On time').textContent).toBe('On time1 of 1Yesterday 1 of 1')
    // "Average", never "Typical".
    expect(screen.queryByText(/Typical/)).toBeNull()

    const toggle = screen.getByRole('button', { name: /Show the day chart/ })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('img', { name: /Each job today/ })).toBeNull()

    await user.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(toggle.textContent).toContain('Hide the day chart')
    expect(screen.getByRole('img', { name: /Each job today/ })).toBeTruthy()
    // The text fallback lists every job.
    expect(screen.getAllByText(/GBB404, for Eyad: asked .*, waiting/).length).toBeGreaterThan(0)

    await user.click(toggle)
    expect(screen.queryByRole('img', { name: /Each job today/ })).toBeNull()
  })

  it('the chart shows 8 am to 6 pm only: a job running past 6 pm is cut off at 6 pm, and Now after 6 pm is not drawn', async () => {
    const user = userEvent.setup()
    const evening = new Date('2026-11-25T19:30:00')
    const late = [makeTask({ id: 'l', rego: 'GBL101', status: 'done', createdAt: at('2026-11-25T17:00:00'), startedAt: at('2026-11-25T17:30:00'), finishedAt: at('2026-11-25T19:00:00') })]
    render(<TodayStrip summary={todaySummary(late, STAFF, evening)} jobs={todayJobs(late, STAFF, evening)} now={evening} yesterday={buildReport(late, STAFF, 'today', evening)} />)
    await user.click(screen.getByRole('button', { name: /Show the day chart/ }))
    const chart = screen.getByRole('img', { name: /Each job today/ })
    expect(chart.textContent).toContain('6pm')
    expect(chart.textContent).not.toContain('7pm')
    expect(chart.textContent).not.toContain('Now')
    const right = Math.max(...[...chart.querySelectorAll('rect[y]')].map((r) => Number(r.getAttribute('x')) + Number(r.getAttribute('width'))))
    const sixPm = [...chart.querySelectorAll('text')].find((t) => t.textContent === '6pm')!
    expect(right).toBeCloseTo(Number(sixPm.getAttribute('x')))
  })

  it('an empty day says so, with no chart rows to draw', async () => {
    const user = userEvent.setup()
    render(<TodayStrip summary={todaySummary([], STAFF, NOW)} jobs={[]} now={NOW} yesterday={buildReport([], STAFF, 'today', NOW)} />)
    expect(screen.getByText('No jobs yet today.')).toBeTruthy()
    expect(screen.getByRole('img', { name: '0 of 0 jobs done today' })).toBeTruthy()
    expect(screen.getByRole('region', { name: 'Average wait' }).textContent).toBe('Average waitNone yetYesterday: none')
    // On time says just "None", so it fits a phone's third of the row.
    expect(screen.getByRole('region', { name: 'On time' }).textContent).toBe('On timeNoneYesterday: none')
    await user.click(screen.getByRole('button', { name: /Show the day chart/ }))
    expect(screen.getByText(/No jobs to chart yet/)).toBeTruthy()
  })
})

describe('ActivityFeed', () => {
  it('shows lines with the rego plate, the late note and a link to all history', () => {
    const log: LogEntry[] = [{ at: at('2026-11-25T08:50:00'), staffId: 'eyad', action: 'finished', taskId: 'a', rego: 'GBA101', note: null }]
    const lines = activityLines(log, [{ ...tasks[0], doneBy: at('2026-11-25T08:44:00') }], STAFF, 'tracy', 5)
    render(
      <MemoryRouter>
        <ActivityFeed now={NOW} lines={lines} />
      </MemoryRouter>,
    )
    expect(screen.getByText('GBA101')).toBeTruthy()
    expect(screen.getByText(/6 min late/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'All history' }).getAttribute('href')).toBe('/history')
  })

  it('says what the panel is for when nothing has happened', () => {
    render(
      <MemoryRouter>
        <ActivityFeed now={NOW} lines={[]} />
      </MemoryRouter>,
    )
    expect(screen.getByText(/show up here/)).toBeTruthy()
  })
})
