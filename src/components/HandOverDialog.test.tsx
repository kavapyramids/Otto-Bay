// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { STAFF } from '../data/seed.ts'
import { makeTask } from '../domain/fixtures.ts'
import HandOverDialog from './HandOverDialog.tsx'

afterEach(cleanup)

const radios = () => screen.getAllByRole('radio').map((r) => r.closest('label')!.textContent ?? '')

describe('HandOverDialog', () => {
  it('a Service job goes to mechanics only, with who is free or busy', () => {
    const service = makeTask({ id: 's', type: 'Service', team: 'service', assignedTo: 'kiz', status: 'in_progress', startedAt: new Date().toISOString() })
    const busy = makeTask({ id: 'b', status: 'in_progress', assignedTo: 'hemi', team: 'service', type: 'Service' })
    render(<HandOverDialog task={service} title="Service" staff={STAFF} tasks={[service, busy]} onDone={() => {}} onClose={() => {}} />)
    const names = radios()
    expect(names.some((n) => n.includes('Hemi') && n.includes('Busy'))).toBe(true)
    expect(names.some((n) => n.includes('Priya') && n.includes('Free'))).toBe(true)
    expect(names.some((n) => n.includes('Eyad') || n.includes('Charlie') || n.includes('Kiz'))).toBe(false)
    expect(screen.getByText('Service jobs go to mechanics only.')).toBeTruthy()
  })

  it('never offers the person who already has the job, and the heading can change', () => {
    const task = makeTask({ id: 'g', type: 'Groom car', assignedTo: 'eyad', status: 'in_progress', startedAt: new Date().toISOString() })
    render(<HandOverDialog task={task} heading="Hand over" title="Groom car" staff={STAFF} tasks={[task]} onDone={() => {}} onClose={() => {}} />)
    const names = radios()
    expect(names.some((n) => n.includes('Eyad'))).toBe(false)
    expect(names.some((n) => n.includes('Charlie'))).toBe(true)
    expect(screen.getByRole('dialog', { name: 'Hand over: Groom car' })).toBeTruthy()
  })

  it('counts the note down from 200 and stops at 200', async () => {
    const task = makeTask({ status: 'in_progress', startedAt: new Date().toISOString() })
    const done = vi.fn()
    render(<HandOverDialog task={task} title="Groom car" staff={STAFF} tasks={[task]} onDone={done} onClose={() => {}} />)
    const box = screen.getByRole('textbox', { name: /Note/ })
    expect(box.getAttribute('maxlength')).toBe('200')
    await userEvent.type(box, 'abc')
    expect(screen.getByText('197 characters left')).toBeTruthy()
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Hand over' }))
    expect(done).toHaveBeenCalledWith(null, 'abc')
  })
})
