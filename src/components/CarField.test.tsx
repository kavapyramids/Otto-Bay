// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, expect, it } from 'vitest'
import { CARS, YARDS } from '../data/seed.ts'
import CarField from './CarField.tsx'

afterEach(cleanup)

function Box() {
  const [v, setV] = useState('')
  return <CarField id="car" label="Car" value={v} onChange={setV} cars={CARS} yards={YARDS} tasks={[]} />
}

it('the match list works from the keyboard: arrows move, Enter picks, Escape closes', async () => {
  const user = userEvent.setup()
  render(<Box />)
  const box = screen.getByRole('combobox', { name: 'Car' })
  await user.type(box, 'GB')
  const list = screen.getByRole('listbox', { name: 'Cars' })
  const options = screen.getAllByRole('option')
  expect(options.length).toBeGreaterThan(1)
  expect(box.getAttribute('aria-activedescendant')).toBe(options[0].id)
  await user.keyboard('{ArrowDown}')
  expect(box.getAttribute('aria-activedescendant')).toBe(options[1].id)
  expect(options[1].getAttribute('aria-selected')).toBe('true')
  await user.keyboard('{Escape}')
  expect(screen.queryByRole('listbox')).toBeNull()
  expect(list.isConnected).toBe(false)
  await user.type(box, '{Backspace}')
  await user.keyboard('{ArrowDown}{Enter}')
  expect((box as HTMLInputElement).value).toMatch(/^GB/)
  expect(screen.queryByRole('listbox')).toBeNull()
})
