// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { DataStore } from '../data/store.ts'
import FeedbackInbox from './FeedbackInbox.tsx'
import { renderAs, sharedStore } from './feedbackTestKit.tsx'

afterEach(cleanup)

const show = (who: string, store: DataStore) =>
  renderAs(who, store, <Routes><Route path="/feedback/inbox" element={<FeedbackInbox />} /><Route path="/" element={<p>Home page</p>} /></Routes>, '/feedback/inbox')

async function seeded() {
  const store = sharedStore()
  await store.sendFeedback('rosie', { body: 'The map is slow', anonymous: false, kind: 'bug' })
  await store.sendFeedback('martin', { body: 'Nobody tells us anything', anonymous: true, kind: null })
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
