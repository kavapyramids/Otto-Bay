// @vitest-environment happy-dom
import { cleanup, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { unseenCount } from '../../domain/feedback.ts'
import { renderAs, sharedStore } from '../feedbackTestKit.tsx'
import FeedbackPage from './FeedbackPage.tsx'

afterEach(cleanup)
beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

describe('Feedback page: My feedback', () => {
  it('has the send form, and says so when nothing has been sent', async () => {
    renderAs('rosie', sharedStore(), <FeedbackPage />)
    const section = (await screen.findByRole('heading', { name: 'My feedback' })).closest('section')!
    expect(await within(section).findByText("Nothing sent yet. Anonymous feedback isn't listed here.")).toBeTruthy()
    expect(screen.getByRole('form', { name: 'Send feedback' })).toBeTruthy()
  })

  it('lists my named feedback with its status and replies by name, marks new ones, then marks them seen', async () => {
    const store = sharedStore(undefined, { admin: true })
    await store.sendFeedback('rosie', { body: 'The map is slow', anonymous: false, kind: 'idea' })
    await store.sendFeedback('rosie', { body: 'Hidden one', anonymous: true, kind: null })
    const [{ id }] = (await store.feedbackInbox('karlos')).filter((i) => !i.anonymous)
    await store.setFeedbackStatus('karlos', id, 'working')
    await store.replyFeedback('karlos', id, 'On it')
    renderAs('rosie', store, <FeedbackPage />)
    const section = (await screen.findByRole('heading', { name: 'My feedback' })).closest('section')!
    expect(await within(section).findByText('The map is slow')).toBeTruthy()
    expect(within(section).getByText('Working on it')).toBeTruthy()
    expect(within(section).getByText('Idea')).toBeTruthy()
    expect(within(section).getByText('On it')).toBeTruthy()
    expect(within(section).getByText(/^Karlos \(KP\),/)).toBeTruthy()
    expect(within(section).getByText('New')).toBeTruthy()
    expect(within(section).queryByText('Hidden one')).toBeNull()
    await new Promise((r) => setTimeout(r, 30))
    expect(unseenCount(await store.myFeedback('rosie'))).toBe(0)
  })
})

describe('Feedback page: reply dates', () => {
  it('a reply shows the yard day it was written, not the UTC date', async () => {
    // 12:30 UTC on the 24th is 01:30 on the 25th at the yard.
    const store = sharedStore(() => new Date('2026-11-24T12:30:00Z'), { admin: true })
    await store.sendFeedback('rosie', { body: 'Late one', anonymous: false, kind: null })
    const [{ id }] = await store.myFeedback('rosie')
    await store.replyFeedback('karlos', id, 'Seen it')
    renderAs('rosie', store, <FeedbackPage />)
    expect(await screen.findByText('Karlos (KP), Wed 25 Nov')).toBeTruthy()
  })
})
