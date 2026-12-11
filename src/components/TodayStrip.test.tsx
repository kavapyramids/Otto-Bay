// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import { STAFF } from '../data/seed.ts'
import type { LogEntry } from '../data/store.ts'
import { activityLines } from '../domain/activity.ts'
import { makeTask } from '../domain/fixtures.ts'
import { todayJobs, todaySummary } from '../domain/reports.ts'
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
  it('says the counts in words and drops the job chart down from the header button', async () => {
    const user = userEvent.setup()
    render(<TodayStrip summary={todaySummary(tasks, STAFF, NOW)} jobs={todayJobs(tasks, STAFF, NOW)} now={NOW} />)
    expect(screen.getByText('1 done, 1 on the go, 1 waiting')).toBeTruthy()
    expect(screen.getByText('1 of 1')).toBeTruthy()
    const header = screen.getByRole('button', { name: /Today so far/ })
    expect(header.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('img')).toBeNull()

    await user.click(header)
    expect(header.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('img', { name: /Each job today/ })).toBeTruthy()
    // The text fallback lists every job.
    expect(screen.getAllByText(/GBB404, for Eyad: asked .*, waiting/).length).toBeGreaterThan(0)

    await user.click(header)
    expect(screen.queryByRole('img')).toBeNull()
  })

  it('the chart shows 8 am to 6 pm only: a job running past 6 pm is cut off at 6 pm, and Now after 6 pm is not drawn', async () => {
    const user = userEvent.setup()
    const evening = new Date('2026-11-25T19:30:00')
    const late = [makeTask({ id: 'l', rego: 'GBL101', status: 'done', createdAt: at('2026-11-25T17:00:00'), startedAt: at('2026-11-25T17:30:00'), finishedAt: at('2026-11-25T19:00:00') })]
    render(<TodayStrip summary={todaySummary(late, STAFF, evening)} jobs={todayJobs(late, STAFF, evening)} now={evening} />)
    await user.click(screen.getByRole('button', { name: /Today so far/ }))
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
    render(<TodayStrip summary={todaySummary([], STAFF, NOW)} jobs={[]} now={NOW} />)
    expect(screen.getByText('No jobs yet today.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /Today so far/ }))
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
