// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { dayLine } from '../lib/dayLine.ts'
import YourDay from './YourDay.tsx'

afterEach(cleanup)

describe('dayLine', () => {
  it('says done, average and waiting in words', () => {
    expect(dayLine({ done: 2, onTheGo: 0, waiting: 2, avgJobMin: 21 })).toBe('2 done, average 21 min. 2 waiting for you.')
  })
  it('copes with an empty day', () => {
    expect(dayLine({ done: 0, onTheGo: 0, waiting: 0, avgJobMin: null })).toBe('Nothing done yet. Nothing waiting for you.')
    expect(dayLine({ done: 1, onTheGo: 1, waiting: 0, avgJobMin: null })).toBe('1 done. 1 on the go. Nothing waiting for you.')
  })
})

describe('YourDay', () => {
  it('shows the line', () => {
    render(<YourDay done={1} onTheGo={0} waiting={1} avgJobMin={10} />)
    expect(screen.getByText('1 done, average 10 min. 1 waiting for you.')).toBeTruthy()
  })
})
