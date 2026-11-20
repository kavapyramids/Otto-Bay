// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CARS } from '../data/seed.ts'
import TaskForm from './TaskForm.tsx'

afterEach(cleanup)

const LOCK = 'Eyad is on a job. Add this to his queue, or sort it yourself?'

function setup(isBusy: boolean) {
  const onSubmit = vi.fn(async () => true)
  render(<TaskForm isBusy={isBusy} cars={CARS} onSubmit={onSubmit} />)
  return { onSubmit, user: userEvent.setup() }
}

describe('TaskForm one-job lock prompt', () => {
  it('sends straight away when Eyad is free', async () => {
    const { onSubmit, user } = setup(false)
    await user.type(screen.getByLabelText('Rego'), 'gba101')
    await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
    expect(screen.queryByText(LOCK)).toBeNull()
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'Groom car', rego: 'GBA101', priority: null }), undefined)
  })

  it('asks first when Eyad is busy, then adds to the queue', async () => {
    const { onSubmit, user } = setup(true)
    await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
    expect(screen.getByText(LOCK)).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Add to queue' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'Groom car' }), 'queue')
  })

  it('logs "sort it myself" when the asker chooses that', async () => {
    const { onSubmit, user } = setup(true)
    await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
    await user.click(screen.getByRole('button', { name: "I'll sort it myself" }))
    expect(onSubmit).toHaveBeenCalledWith(expect.anything(), 'self')
  })
})
