// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CodeCard } from './Staff.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const shown = { name: 'Rosie', code: 'K7QM-3XWP', added: false }

describe('the Copy button on a setup code', () => {
  it('copies the code in its XXXX-XXXX form and says Copied politely', async () => {
    const user = userEvent.setup()
    const write = vi.spyOn(navigator.clipboard, 'writeText')
    render(<CodeCard shown={shown} onDone={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(write).toHaveBeenCalledWith('K7QM-3XWP')
    const note = await screen.findByText('Copied')
    expect(note.getAttribute('aria-live')).toBe('polite')
  })

  it('says to read the code out when the clipboard refuses', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'))
    render(<CodeCard shown={shown} onDone={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Copy' }))
    expect(await screen.findByText("Copy didn't work. Read the code out instead.")).toBeTruthy()
    expect(screen.queryByText('Copied')).toBeNull()
  })

  it('has no Copy button when there is no clipboard', () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true })
    render(<CodeCard shown={shown} onDone={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Copy' })).toBeNull()
  })
})
