// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { makeTask } from '../domain/fixtures.ts'
import { CARS, STAFF } from '../data/seed.ts'
import TaskForm from './TaskForm.tsx'

afterEach(cleanup)

const LOCK = "Eyad is on a job. Add this to Eyad's queue, or sort it yourself?"
const common = { staff: STAFF, cars: CARS }

function setup(isBusy: boolean) {
  const onSubmit = vi.fn(async () => true)
  render(<TaskForm askFor={() => (isBusy ? LOCK : null)} {...common} assignedTo="eyad" onSubmit={onSubmit} />)
  return { onSubmit, user: userEvent.setup() }
}

describe('TaskForm one-job lock prompt', () => {
  it('sends straight away when Eyad is free', async () => {
    const { onSubmit, user } = setup(false)
    await user.type(screen.getByLabelText('Rego'), 'gba101')
    await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
    expect(screen.queryByText(LOCK)).toBeNull()
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'Groom car', rego: 'GBA101', priority: null, assignedTo: 'eyad' }), undefined)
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

describe('TaskForm edit mode', () => {
  const task = makeTask({ type: 'Airport pickup', details: 'Flight at 4', rego: 'GBA202', priority: 'low', doneBy: new Date('2026-11-24T15:30:00').toISOString() })

  it('starts filled in, keeps the type fixed and saves without the lock question', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => LOCK} {...common} onSubmit={onSubmit} editing={task} onCancel={() => {}} />)
    const user = userEvent.setup()
    expect(screen.getByRole('heading', { name: 'Change this job' })).toBeTruthy()
    expect((screen.getByLabelText('Type') as HTMLSelectElement).disabled).toBe(true)
    expect((screen.getByLabelText('Rego') as HTMLInputElement).value).toBe('GBA202')
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('15:30')
    await user.selectOptions(screen.getByLabelText('Priority'), 'high')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(screen.queryByText(LOCK)).toBeNull()
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ type: 'Airport pickup', details: 'Flight at 4', rego: 'GBA202', priority: 'high' }), undefined)
  })

  it('saving without touching the time keeps it exactly, even when it has already passed today', async () => {
    const overdue = makeTask({ doneBy: new Date(Date.now() - 30 * 60_000).toISOString() })
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} onSubmit={onSubmit} editing={overdue} onCancel={() => {}} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ doneBy: overdue.doneBy, startBy: null }), undefined)
  })

  it('keeps a Done by time the form does not show when a task has both times', async () => {
    const both = makeTask({ startBy: new Date(Date.now() + 60 * 60_000).toISOString(), doneBy: new Date(Date.now() + 120 * 60_000).toISOString() })
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} onSubmit={onSubmit} editing={both} onCancel={() => {}} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ startBy: both.startBy, doneBy: both.doneBy }), undefined)
  })

  it('Back leaves edit mode without saving', async () => {
    const onSubmit = vi.fn(async () => true)
    const onCancel = vi.fn()
    render(<TaskForm askFor={() => null} {...common} onSubmit={onSubmit} editing={task} onCancel={onCancel} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Back' }))
    expect(onCancel).toHaveBeenCalled()
    expect(onSubmit).not.toHaveBeenCalled()
  })
})

describe('TaskForm question wording', () => {
  it('shows whatever question the office page asks, e.g. when Eyad is on a break', async () => {
    const onSubmit = vi.fn(async () => true)
    const question = "Eyad is on a break. Add this to Eyad's queue, or sort it yourself?"
    render(<TaskForm askFor={() => question} {...common} assignedTo="eyad" onSubmit={onSubmit} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Send to Eyad' }))
    expect(screen.getByText(question)).toBeTruthy()
  })
})

describe('TaskForm "For" picker', () => {
  it('lists the active groomers and Any groomer, and sends to the pick', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} assignedTo={null} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    const pick = screen.getByLabelText('For') as HTMLSelectElement
    expect([...pick.options].map((o) => o.text)).toEqual(['Any groomer', 'Eyad', 'Charlie'])
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: null }), undefined)
    await user.selectOptions(pick, 'Charlie')
    await user.click(screen.getByRole('button', { name: 'Send to Charlie' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: 'charlie' }), undefined)
  })

  it('asks the question for the groomer picked, and never for Any groomer', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={(id) => (id === 'charlie' ? "Charlie is off. Add this to Charlie's queue, or sort it yourself?" : null)} {...common} assignedTo={null} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await user.selectOptions(screen.getByLabelText('For'), 'Charlie')
    await user.click(screen.getByRole('button', { name: 'Send to Charlie' }))
    expect(screen.getByText(/Charlie is off/)).toBeTruthy()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it("edit mode shows the job's groomer and saves a change of it", async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => 'ignored'} {...common} editing={makeTask({ assignedTo: 'eyad' })} onCancel={() => {}} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    expect((screen.getByLabelText('For') as HTMLSelectElement).value).toBe('eyad')
    await user.selectOptions(screen.getByLabelText('For'), 'Any groomer')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ assignedTo: null }), undefined)
  })
})
