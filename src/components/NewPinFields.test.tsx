// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { isWeakPin } from '../../supabase/functions/_shared/guard.ts'
import { NewPinFields } from './NewPinFields.tsx'

afterEach(cleanup)

const boxes = () => ['New PIN', 'New PIN again'].map((l) => screen.getByLabelText(l, { exact: true }) as HTMLInputElement)

function renderForm() {
  render(
    <form aria-label="PIN form">
      <NewPinFields />
      <button type="reset">Start again</button>
    </form>,
  )
}

describe('NewPinFields: Suggest a PIN', () => {
  it('two masked 8-number boxes a password manager leaves alone, and a secondary Suggest a PIN button that never submits', () => {
    renderForm()
    for (const box of boxes()) {
      expect(box.type).toBe('password')
      expect(box.inputMode).toBe('numeric')
      expect(box.getAttribute('autocomplete')).toBe('off')
      expect(box.pattern).toBe('[0-9]{8}')
    }
    expect((screen.getByRole('button', { name: 'Suggest a PIN' }) as HTMLButtonElement).type).toBe('button')
  })

  it('fills both boxes with the same good PIN and says so politely, with the PIN in plain numbers', async () => {
    renderForm()
    const user = userEvent.setup({ delay: null })
    await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    const [pin, again] = boxes().map((b) => b.value)
    expect(pin).toMatch(/^[0-9]{8}$/)
    expect(again).toBe(pin)
    expect(isWeakPin(pin)).toBe(false)
    const said = screen.getByText(/^Suggested PIN filled in:/)
    expect(said.getAttribute('aria-live')).toBe('polite')
    expect(said.textContent).toBe(`Suggested PIN filled in: ${pin.slice(0, 4)} ${pin.slice(4)}. Learn it before you go on.`)
    // Browser page translation never sends the digits away.
    expect(screen.getByText(`${pin.slice(0, 4)} ${pin.slice(4)}`).getAttribute('translate')).toBe('no')
  })

  it('a second tap gives a fresh PIN', async () => {
    renderForm()
    const user = userEvent.setup({ delay: null })
    const seen = new Set<string>()
    for (let i = 0; i < 5; i++) {
      await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
      seen.add(boxes()[0].value)
    }
    expect(seen.size).toBeGreaterThan(1)
  })

  it('the shown PIN goes when a box is changed or the form is reset', async () => {
    renderForm()
    const user = userEvent.setup({ delay: null })
    await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    await user.clear(boxes()[1])
    expect(screen.queryByText(/^Suggested PIN filled in:/)).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    await user.click(screen.getByRole('button', { name: 'Start again' }))
    expect(screen.queryByText(/^Suggested PIN filled in:/)).toBeNull()
    expect(boxes().map((b) => b.value)).toEqual(['', ''])
  })
})
