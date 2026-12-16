// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import PriorityButtons from './PriorityButtons.tsx'

afterEach(cleanup)

it('tints each button by its priority and marks only the picked one', async () => {
  const pick = vi.fn()
  render(<PriorityButtons label="Set priority" value="medium" onPick={pick} />)
  const high = screen.getByRole('button', { name: 'High' })
  const med = screen.getByRole('button', { name: 'Medium' })
  const low = screen.getByRole('button', { name: 'Low' })
  expect(high.className).toContain('bg-priority-high')
  expect(med.className).toContain('bg-priority-medium')
  expect(low.className).toContain('bg-priority-low')
  expect(med.getAttribute('aria-pressed')).toBe('true')
  expect(med.className).toContain('ring-ink')
  expect(high.className).not.toContain('ring-ink')
  await userEvent.click(med)
  expect(pick).not.toHaveBeenCalled()
  await userEvent.click(low)
  expect(pick).toHaveBeenCalledWith('low')
})
