// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { DataStore } from '../data/store.ts'
import FeedbackInbox from './FeedbackInbox.tsx'
import { never, renderAs, sharedStore } from './feedbackTestKit.tsx'

afterEach(cleanup)

const show = (who: string, store: DataStore) =>
  renderAs(who, store, <Routes><Route path="/feedback/inbox" element={<FeedbackInbox />} /><Route path="/" element={<p>Home page</p>} /></Routes>, '/feedback/inbox')

let clock = new Date('2026-11-24T10:00:00+13:00')

/** Rosie's named note and Martin's anonymous one, sent on the 24th; the clock is then the 25th, so both show. */
async function seeded(options: { admin?: boolean } = {}) {
  clock = new Date('2026-11-24T10:00:00+13:00')
  const store = sharedStore(() => clock, options)
  await store.sendFeedback('rosie', { body: 'The map is slow', anonymous: false, kind: 'bug' })
  await store.sendFeedback('martin', { body: 'Nobody tells us anything', anonymous: true, kind: null })
  clock = new Date('2026-11-25T08:00:00+13:00')
  return store
}

describe('the feedback inbox', () => {
  it('a reader sees each item with who, the type, the text and the status', async () => {
    const store = await seeded()
    show('eyad', store)
    const named = (await screen.findByRole('heading', { name: 'Rosie' })).closest('li')!
    expect(within(named).getByText('The map is slow')).toBeTruthy()
    expect(within(named).getByText('Bug')).toBeTruthy()
    expect(within(named).getAllByText('Received').length).toBeGreaterThan(0)
    expect(screen.getByRole('heading', { name: 'Anonymous' })).toBeTruthy()
  })

  it('has a reply box on named feedback only, and a reply shows under the item', async () => {
    const store = await seeded()
    show('eyad', store)
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Rosie' })
    expect(screen.getAllByRole('form')).toHaveLength(1)
    const anon = screen.getByRole('heading', { name: 'Anonymous' }).closest('li')!
    expect(within(anon).queryByRole('button', { name: 'Send reply' })).toBeNull()
    await user.type(screen.getByLabelText('Reply to Rosie'), 'Fixed, thanks')
    await user.click(screen.getByRole('button', { name: 'Send reply' }))
    expect(await screen.findByText('Fixed, thanks')).toBeTruthy()
    expect((await store.myFeedback('rosie'))[0].replies[0].body).toBe('Fixed, thanks')
  })

  it('sets the status, on named and anonymous feedback', async () => {
    const store = await seeded()
    show('eyad', store)
    const user = userEvent.setup()
    const anon = (await screen.findByRole('heading', { name: 'Anonymous' })).closest('li')!
    await user.click(within(anon).getByRole('button', { name: 'Working on it' }))
    await waitFor(async () => expect((await store.feedbackInbox('eyad')).find((i) => i.anonymous)!.status).toBe('working'))
    expect(within(anon).getByRole('button', { name: 'Working on it' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('filters by status and has an empty state in the yard voice', async () => {
    const store = await seeded()
    show('eyad', store)
    const user = userEvent.setup()
    await screen.findByRole('heading', { name: 'Rosie' })
    await user.click(within(screen.getByRole('group', { name: 'Show' })).getByRole('button', { name: 'Fixed' }))
    expect(screen.queryByRole('heading', { name: 'Rosie' })).toBeNull()
    expect(screen.getByText('Nothing with that status.')).toBeTruthy()
    cleanup()
    show('eyad', sharedStore())
    expect(await screen.findByText('Nothing yet. When someone sends feedback, it lands here.')).toBeTruthy()
  })

  it('turns away someone who is not a reader', async () => {
    show('rosie', await seeded())
    expect(await screen.findByText('Home page')).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Feedback inbox' })).toBeNull()
  })
})

describe('the inbox and anonymous timing', () => {
  it('shows anonymous feedback only from the next yard day, and says so', async () => {
    const store = await seeded()
    clock = new Date('2026-11-24T23:59:00+13:00')
    show('eyad', store)
    await screen.findByRole('heading', { name: 'Rosie' })
    expect(screen.queryByRole('heading', { name: 'Anonymous' })).toBeNull()
    expect(screen.getByText("Anonymous feedback shows here the day after it's sent.")).toBeTruthy()
    cleanup()
    clock = new Date('2026-11-25T00:00:00+13:00')
    show('eyad', store)
    expect(await screen.findByRole('heading', { name: 'Anonymous' })).toBeTruthy()
  })
})

describe('the inbox when something goes wrong or someone else signs in', () => {
  it('a failed reader check shows the problem and does not send a reader away', async () => {
    const store = await seeded()
    show('eyad', { ...store, canReadFeedback: () => Promise.reject(new Error('The board is busy. Try again.')) })
    expect((await screen.findByRole('alert')).textContent).toBe('The board is busy. Try again.')
    expect(screen.queryByText('Home page')).toBeNull()
  })

  it("forgets the last person's inbox as soon as someone else signs in", async () => {
    const store = await seeded({ admin: true })
    const { switchTo } = show('eyad', { ...store, feedbackInbox: (id) => (id === 'eyad' ? store.feedbackInbox(id) : never()) })
    await screen.findByText('The map is slow')
    switchTo('karlos')
    // Karlos's page is up (his reader check passed) while his inbox is still loading: Eyad's items must be gone.
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Feedback inbox' })).toBeTruthy())
    await new Promise((r) => setTimeout(r, 30))
    expect(screen.queryByText('The map is slow')).toBeNull()
  })
})
