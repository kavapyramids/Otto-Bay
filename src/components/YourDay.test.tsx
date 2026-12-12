// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { dayLine } from '../lib/dayLine.ts'
import YourDay from './YourDay.tsx'

afterEach(cleanup)

describe('dayLine', () => {
  it('says what is on the go and waiting, and the average job, in words', () => {
    expect(dayLine({ done: 2, onTheGo: 1, waiting: 2, avgJobMin: 21 })).toEqual(['1 on the go, 2 waiting', 'Average job 21 min'])
  })
  it('copes with an empty day and with no average yet', () => {
    expect(dayLine({ done: 0, onTheGo: 0, waiting: 0, avgJobMin: null })).toEqual(['No jobs yet today.', null])
    expect(dayLine({ done: 1, onTheGo: 0, waiting: 0, avgJobMin: null })).toEqual(['0 on the go, 0 waiting', null])
  })
})

describe('YourDay (Phase 32)', () => {
  it('is a ring of jobs done out of the day, named in words, with the rest under the heading', () => {
    render(<YourDay done={3} onTheGo={1} waiting={1} avgJobMin={31} />)
    const card = screen.getByRole('region', { name: 'Your day' })
    // The ring's text equivalent: the same count as the figure in its middle.
    expect(screen.getByRole('img', { name: '3 of 5 jobs done today' }).textContent).toBe('3of 5')
    expect(card.textContent).toContain('1 on the go, 1 waiting')
    expect(card.textContent).toContain('Average job 31 min')
  })
  it('leaves out the average line until a job has been finished (avgJobMin is null)', () => {
    render(<YourDay done={0} onTheGo={1} waiting={2} avgJobMin={null} />)
    const card = screen.getByRole('region', { name: 'Your day' })
    expect(card.textContent).toContain('1 on the go, 2 waiting')
    expect(card.textContent).not.toContain('Average job')
    expect(card.querySelectorAll('p')).toHaveLength(1)
  })
  it('an empty day shows 0 of 0 and says so', () => {
    render(<YourDay done={0} onTheGo={0} waiting={0} avgJobMin={null} />)
    expect(screen.getByRole('img', { name: '0 of 0 jobs done today' })).toBeTruthy()
    expect(screen.getByText('No jobs yet today.')).toBeTruthy()
  })
})
