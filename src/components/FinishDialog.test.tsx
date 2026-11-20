// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FinishDialog from './FinishDialog.tsx'

afterEach(cleanup)

describe('FinishDialog', () => {
  it('finishes with a note and a flag', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    render(<FinishDialog title="Groom car GBA101" onDone={onDone} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Finish: Groom car GBA101' })).toBeTruthy()
    await user.type(screen.getByLabelText('Done. Anything to add? (optional)'), 'Car was in L-2')
    await user.click(screen.getByLabelText(/Flag a problem/))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: 'Car was in L-2', flagged: true })
  })

  it('finishes with nothing added when the groomer just taps Done', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    render(<FinishDialog title="Groom car" onDone={onDone} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: '', flagged: false })
  })
})
