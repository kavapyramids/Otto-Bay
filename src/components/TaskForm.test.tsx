// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ADMIN, makeTask } from '../domain/fixtures.ts'
import type { Task } from '../domain/types.ts'
import { CARS, STAFF, YARDS } from '../data/seed.ts'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { addDays } from '../domain/calendar.ts'
import { yardAt } from '../lib/time.ts'
import { lockQuestion } from '../lib/status.ts'
import TaskForm from './TaskForm.tsx'

afterEach(cleanup)

const LOCK = "Eyad is on a job. Add this to Eyad's queue, or sort it yourself?"
const common = { staff: STAFF, tasks: [] as Task[], cars: CARS }

function setup(isBusy: boolean) {
  const onSubmit = vi.fn(async () => true)
  render(<TaskForm askFor={() => (isBusy ? LOCK : null)} {...common} assignedTo="eyad" onSubmit={onSubmit} />)
  return { onSubmit, user: userEvent.setup() }
}

describe('TaskForm one-job lock prompt', () => {
  it('sends straight away when Eyad is free', async () => {
    const { onSubmit, user } = setup(false)
    await user.type(screen.getByLabelText('Car'), 'gba101')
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
    expect(within(screen.getByRole('group', { name: 'Job' })).getAllByRole('button').map((b) => b.textContent)).toEqual(['Airport pickup'])
    expect((screen.getByLabelText('Car') as HTMLInputElement).value).toBe('GBA202')
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('15:30')
    await user.click(within(screen.getByRole('group', { name: 'Priority' })).getByRole('button', { name: 'High' }))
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

describe('TaskForm "For" list', () => {
  const forList = () => screen.getByRole('radiogroup', { name: 'For' })
  const radio = (name: RegExp) => screen.getByRole('radio', { name })

  const labels = () => within(forList()).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0].textContent)

  it('is a radio group: Any groomer first, then each active groomer, and sends to the pick (a Groom job: groomers only)', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} assignedTo={null} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    expect(labels()).toEqual(['Any groomerFirst free groomer takes it', 'EyadFree', 'CharlieFree'])
    expect((radio(/^Any groomer/) as HTMLInputElement).checked).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: null }), undefined)
    await user.click(radio(/^Charlie/))
    await user.click(screen.getByRole('button', { name: 'Send to Charlie' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ assignedTo: 'charlie' }), undefined)
  })

  it('arrow keys move the pick', async () => {
    render(<TaskForm askFor={() => null} {...common} assignedTo={null} onSubmit={async () => true} />)
    const user = userEvent.setup()
    radio(/^Any groomer/).focus()
    await user.keyboard('{ArrowDown}')
    expect((radio(/^Eyad/) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByRole('button', { name: 'Send to Eyad' })).toBeTruthy()
  })

  it("says each groomer's status in words, with how many jobs wait for them", () => {
    const tasks = [
      makeTask({ id: 'a', assignedTo: 'eyad', status: 'in_progress', startedAt: '2026-11-24T09:05:00' }),
      makeTask({ id: 'b', assignedTo: 'eyad' }),
      makeTask({ id: 'c', assignedTo: 'charlie' }),
      makeTask({ id: 'd', assignedTo: 'charlie' }),
    ]
    const staff = STAFF.map((s) => (s.id === 'charlie' ? { ...s, shiftStatus: 'on_break' as const } : s))
    render(<TaskForm askFor={() => null} staff={staff} tasks={tasks} cars={CARS} assignedTo={null} onSubmit={async () => true} />)
    expect(radio(/^Eyad/).closest('label')?.textContent).toBe('EyadBusy, 1 waiting')
    expect(radio(/^Charlie/).closest('label')?.textContent).toBe('CharlieOn a break, 2 waiting')
    // One text run, no negative margin: a wrapped line never starts with a comma, and a screen reader hears "Busy, 1 waiting".
    const run = radio(/^Eyad/).closest('label')?.querySelector('span.inline-flex')
    expect(Array.from(run?.childNodes ?? []).filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent).join('')).toBe('Busy, 1 waiting')
    expect(radio(/^Eyad/).closest('label')?.innerHTML).not.toContain('-ml-2')
  })

  it('says Off shift for a groomer who is off and has nothing waiting', () => {
    const staff = STAFF.map((s) => (s.id === 'charlie' ? { ...s, shiftStatus: 'off' as const } : s))
    render(<TaskForm askFor={() => null} staff={staff} tasks={[]} cars={CARS} assignedTo={null} onSubmit={async () => true} />)
    expect(radio(/^Charlie/).closest('label')?.textContent).toBe('CharlieOff shift')
  })

  it('asks the question for the groomer picked, and never for Any groomer', async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={(id) => (id === 'charlie' ? "Charlie is off. Add this to Charlie's queue, or sort it yourself?" : null)} {...common} assignedTo={null} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenCalledTimes(1)
    await user.click(radio(/^Charlie/))
    await user.click(screen.getByRole('button', { name: 'Send to Charlie' }))
    expect(screen.getByText(/Charlie is off/)).toBeTruthy()
    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it("edit mode shows the job's groomer and saves a change of it", async () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => 'ignored'} {...common} editing={makeTask({ assignedTo: 'eyad' })} onCancel={() => {}} onSubmit={onSubmit} />)
    const user = userEvent.setup()
    expect((radio(/^Eyad/) as HTMLInputElement).checked).toBe(true)
    await user.click(radio(/^Any groomer/))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ assignedTo: null }), undefined)
  })
})

describe('TaskForm while a write is in flight', () => {
  it('shows Sending… (disabled) on a new job and Saving… on an edit', () => {
    const { unmount } = render(<TaskForm askFor={() => null} {...common} assignedTo="eyad" onSubmit={async () => true} busy />)
    expect((screen.getByRole('button', { name: 'Sending…' }) as HTMLButtonElement).disabled).toBe(true)
    unmount()
    render(<TaskForm askFor={() => null} {...common} editing={makeTask({ rego: 'GBA202' })} onSubmit={async () => true} busy />)
    expect((screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})
describe('TaskForm "For" list and the KP admin (Phase 13)', () => {
  it('lists Any groomer and the groomers, never the admin', () => {
    render(<TaskForm askFor={() => null} {...common} staff={[...STAFF, ADMIN]} onSubmit={vi.fn(async () => true)} />)
    const forList = screen.getByRole('radiogroup', { name: 'For' })
    expect(within(forList).getByRole('radio', { name: /^Eyad/ })).toBeTruthy()
    expect(within(forList).queryByRole('radio', { name: /Karlos/ })).toBeNull()
  })
})

describe('TaskForm booked day (Phase 14)', () => {
  const ahead = (n: number) => addDays(yardDate(new Date()), n)
  const dayBox = () => screen.getByLabelText('Day') as HTMLInputElement
  const PAST = "A job can't be booked for a day that has passed."
  const FAR = 'A job can be booked up to 90 days ahead.'

  function setup(editing?: Task) {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} assignedTo={null} editing={editing} onCancel={() => {}} onSubmit={onSubmit} />)
    return { onSubmit, user: userEvent.setup() }
  }

  it('has a day box limited to today at the yard and 90 days ahead', () => {
    setup()
    expect(dayBox().type).toBe('date')
    expect(dayBox().min).toBe(ahead(0))
    expect(dayBox().max).toBe(ahead(90))
  })

  it('an empty day sends scheduledFor null and the time works as today or tomorrow, as before', async () => {
    const { onSubmit, user } = setup()
    fireEvent.change(screen.getByLabelText('Time kind'), { target: { value: 'doneBy' } })
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '14:00' } })
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    const draft = (onSubmit.mock.calls[0] as unknown[])[0] as { scheduledFor: string | null; doneBy: string | null }
    expect(draft.scheduledFor).toBeNull()
    expect(new Date(draft.doneBy!).getHours()).toBe(14)
    expect(Date.parse(draft.doneBy!) - Date.now()).toBeLessThanOrEqual(24 * 3_600_000)
  })

  it('a picked day sends that day with the times on that day at the yard (00:30 is the day before in UTC)', async () => {
    const { onSubmit, user } = setup()
    const day = ahead(7)
    fireEvent.change(dayBox(), { target: { value: day } })
    fireEvent.change(screen.getByLabelText('Time kind'), { target: { value: 'startBy' } })
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '00:30' } })
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ scheduledFor: day, startBy: yardAt(day, '00:30'), doneBy: null }), undefined)
  })

  describe('with Eyad on a job (the real lock question)', () => {
    const busy = [makeTask({ status: 'in_progress', assignedTo: 'eyad' })]
    const form = () => {
      const onSubmit = vi.fn(async () => true)
      render(<TaskForm askFor={(id, d) => lockQuestion(STAFF, busy, id, d)} staff={STAFF} tasks={busy} cars={CARS} assignedTo="eyad" onSubmit={onSubmit} />)
      return { onSubmit, user: userEvent.setup() }
    }

    it('books a later day without asking and sends no choice', async () => {
      const { onSubmit, user } = form()
      const day = ahead(7)
      fireEvent.change(dayBox(), { target: { value: day } })
      await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
      expect(screen.queryByRole('button', { name: 'Add to queue' })).toBeNull()
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ scheduledFor: day, assignedTo: 'eyad' }), undefined)
    })

    it('still asks for the same job with no day', async () => {
      const { onSubmit, user } = form()
      await user.click(screen.getByRole('button', { name: 'Send to Eyad' }))
      expect(screen.getByRole('button', { name: 'Add to queue' })).toBeTruthy()
      expect(onSubmit).not.toHaveBeenCalled()
    })
  })

  it('tells the office when the job shows on the board', () => {
    setup()
    fireEvent.change(dayBox(), { target: { value: ahead(7) } })
    expect(screen.getByText(/^Shows on the board on .+\. It's in the Calendar until then\.$/)).toBeTruthy()
  })

  it('refuses a day that has passed and one more than 90 days ahead', async () => {
    const { onSubmit, user } = setup()
    fireEvent.change(dayBox(), { target: { value: ahead(-1) } })
    expect(screen.getByText(PAST)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    fireEvent.change(dayBox(), { target: { value: ahead(91) } })
    expect(screen.getByText(FAR)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('edit mode shows the booked day and an untouched save sends day and times back unchanged', async () => {
    const day = ahead(10)
    const booked = makeTask({ scheduledFor: day, startBy: yardAt(day, '08:15'), doneBy: yardAt(day, '11:00') })
    const { onSubmit, user } = setup(booked)
    expect(dayBox().value).toBe(day)
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('08:15')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ scheduledFor: day, startBy: booked.startBy, doneBy: booked.doneBy }), undefined)
  })

  // Booked for today with Start by midnight (always passed): only the details change, so day and times go back as they were.
  async function editTodayDetails() {
    const today = ahead(0)
    const booked = makeTask({ scheduledFor: today, startBy: yardAt(today, '00:00'), doneBy: yardAt(today, '00:05') })
    const { onSubmit, user } = setup(booked)
    fireEvent.change(screen.getByLabelText('Details'), { target: { value: 'New details' } })
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ details: 'New details', scheduledFor: today, startBy: booked.startBy, doneBy: booked.doneBy }),
      undefined,
    )
  }

  it('editing a job booked for today, after its time has passed, keeps its day and times', editTodayDetails)

  it('the same on a device that is not set to NZ time', async () => {
    vi.stubEnv('TZ', 'America/Los_Angeles')
    try {
      await editTodayDetails()
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('a picked today is sent as picked, with the time on today at the yard', async () => {
    const { onSubmit, user } = setup()
    const today = ahead(0)
    fireEvent.change(dayBox(), { target: { value: today } })
    fireEvent.change(screen.getByLabelText('Time kind'), { target: { value: 'startBy' } })
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '23:59' } })
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ scheduledFor: today, startBy: yardAt(today, '23:59'), doneBy: null }), undefined)
  })
})

describe('TaskForm job types (Phase 36)', () => {
  const sendable = () => {
    const onSubmit = vi.fn(async () => true)
    render(<TaskForm askFor={() => null} {...common} yards={YARDS} assignedTo={null} onSubmit={onSubmit} />)
    return { onSubmit, user: userEvent.setup() }
  }
  const job = (name: string) => screen.getByRole('button', { name })

  it('has the five job buttons with Groom pressed to begin with', () => {
    sendable()
    const names = within(screen.getByRole('group', { name: 'Job' })).getAllByRole('button').map((b) => b.textContent)
    expect(names).toEqual(['Groom', 'Fill tank', 'Move car', 'Service', 'Other'])
    expect(job('Groom').getAttribute('aria-pressed')).toBe('true')
  })

  it('Groom with "Fill the tank too" sends the fuel; without it sends none', async () => {
    const { onSubmit, user } = sendable()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Groom car', fuel: null, team: 'groomers' }), undefined)
    await user.click(screen.getByLabelText('Fill the tank too'))
    await user.click(within(screen.getByRole('group', { name: 'How much fuel' })).getByRole('button', { name: 'Full' }))
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ fuel: 'full' }), undefined)
  })

  it('Fill tank sends Half or Full', async () => {
    const { onSubmit, user } = sendable()
    await user.click(job('Fill tank'))
    await user.click(within(screen.getByRole('group', { name: 'How much fuel' })).getByRole('button', { name: 'Half' }))
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Fill tank', fuel: 'half' }), undefined)
  })

  it('Service offers only the mechanics, has one Job details box, and goes to Any mechanic or a named mechanic', async () => {
    const { onSubmit, user } = sendable()
    await user.click(job('Service'))
    const names = within(screen.getByRole('radiogroup', { name: 'For' })).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0].textContent)
    expect(names).toEqual(['Any mechanicFirst free mechanic takes it', 'KizFree', 'HemiFree', 'PriyaFree'])
    expect(screen.queryByLabelText('Details')).toBeNull()
    expect((screen.getByLabelText('Job details') as HTMLTextAreaElement).required).toBe(true)
    await user.type(screen.getByLabelText('Job details'), 'Replace wiper blades')
    await user.click(screen.getByRole('button', { name: 'Send to Any mechanic' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Service', team: 'service', assignedTo: null, details: 'Replace wiper blades' }), undefined)
    // A sent job starts the form again, so pick Service again.
    await user.click(job('Service'))
    await user.click(screen.getByRole('radio', { name: /^Hemi/ }))
    await user.type(screen.getByLabelText('Job details'), 'Oil')
    await user.click(screen.getByRole('button', { name: 'Send to Hemi' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Service', team: 'service', assignedTo: 'hemi' }), undefined)
  })

  it('Move car, Fill tank and Other go to either side: groomers, then mechanics (owner, 16 Dec 2026)', async () => {
    const { onSubmit, user } = sendable()
    await user.click(job('Other'))
    const names = within(screen.getByRole('radiogroup', { name: 'For' })).getAllByRole('radio').map((r) => (r as HTMLInputElement).labels?.[0].textContent?.replace(/Free|First free.*$/, ''))
    expect(names).toEqual(['Any groomer', 'Eyad', 'Charlie', 'Any mechanic', 'Kiz', 'Hemi', 'Priya'])
    await user.click(screen.getByRole('radio', { name: /^Kiz/ }))
    await user.click(screen.getByRole('button', { name: 'Send to Kiz' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Other', team: 'service', assignedTo: 'kiz' }), undefined)
    // Kiz picked, then Groom: Kiz can't take a Groom job, so the pick falls back to Any groomer.
    await user.click(job('Other'))
    await user.click(screen.getByRole('radio', { name: /^Kiz/ }))
    await user.click(job('Groom'))
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Groom car', team: 'groomers', assignedTo: null }), undefined)
  })

  it('groups the For list under Groomers and Mechanics headings, and says so when a job type moves the choice', async () => {
    const { user } = sendable()
    await user.click(job('Other'))
    const list = screen.getByRole('radiogroup', { name: 'For' })
    expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Groomers', 'Mechanics'])
    await user.click(screen.getByRole('radio', { name: /^Kiz/ }))
    expect(list.textContent).not.toContain('so this is now')
    await user.click(job('Groom'))
    expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Groomers'])
    expect(list.textContent).toContain('Groom jobs are for groomers, so this is now Any groomer.')
    await user.click(job('Service'))
    expect(within(list).getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual(['Mechanics'])
    // Kiz was the pick before the move to Groom, and a mechanic can take a Service job, so the choice is Kiz again.
    expect((screen.getByRole('radio', { name: /^Kiz/ }) as HTMLInputElement).checked).toBe(true)
  })

  it('shows the refusal for empty Job details beside the box', async () => {
    render(<TaskForm askFor={() => null} {...common} yards={YARDS} assignedTo={null} onSubmit={async () => true} error="Say what needs doing in Job details." />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Service' }))
    const box = screen.getByLabelText(/^Job details/)
    expect(box.closest('label')?.textContent).toContain('Say what needs doing in Job details.')
    expect(screen.getAllByText('Say what needs doing in Job details.')).toHaveLength(1)
  })

  it('Move car sends the yard, or Another place with its words, and an optional car to bring back', async () => {
    const { onSubmit, user } = sendable()
    await user.click(job('Move car'))
    await user.type(screen.getByLabelText('Car'), 'GBA101')
    await user.selectOptions(screen.getByLabelText('To'), YARDS[0].id)
    await user.click(screen.getByRole('button', { name: 'Add a car to bring back' }))
    await user.type(screen.getAllByLabelText('Car')[1], 'gba202')
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Move car', rego: 'GBA101', moveToYard: YARDS[0].id, moveToPlace: null, backRego: 'GBA202' }), undefined)
  })

  it('Move car to Another place sends the words and no yard', async () => {
    const { onSubmit, user } = sendable()
    await user.click(job('Move car'))
    await user.type(screen.getByLabelText('Car'), 'GBA101')
    await user.selectOptions(screen.getByLabelText('To'), 'other')
    await user.type(screen.getByLabelText('Where'), 'the panel shop')
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ moveToYard: null, moveToPlace: 'the panel shop', backRego: null }), undefined)
  })

  it('shows the found car and what sending does to its status; Now saves no time', async () => {
    const { onSubmit, user } = sendable()
    await user.type(screen.getByLabelText('Car'), CARS[0].rego)
    expect(screen.getByText(/when this is sent|already, so its status stays/)).toBeTruthy()
    expect((screen.getByLabelText('Time') as HTMLInputElement).value).toBe('')
    expect(screen.getByText('Now')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Now' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Send to Any groomer' }))
    expect(onSubmit).toHaveBeenLastCalledWith(expect.objectContaining({ startBy: null, doneBy: null }), undefined)
  })

  it('shows Pick Half or Full beside the Half and Full buttons, and nowhere else', async () => {
    const user = userEvent.setup()
    render(<TaskForm askFor={() => null} {...common} onSubmit={async () => false} error="Pick Half or Full." />)
    await user.click(job('Fill tank'))
    const group = screen.getByRole('group', { name: 'How much fuel' })
    expect(group.parentElement?.textContent).toContain('Pick Half or Full.')
    expect(screen.getAllByRole('alert')).toHaveLength(1)
  })

  it('shows the form error the store gave, as it is', () => {
    render(<TaskForm askFor={() => null} {...common} onSubmit={async () => false} error="GBA101 already has a Groom job waiting." />)
    expect(screen.getByRole('alert').textContent).toBe('GBA101 already has a Groom job waiting.')
  })
})
