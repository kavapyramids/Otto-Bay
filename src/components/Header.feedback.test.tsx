// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { DataStore } from '../data/store.ts'
import { renderAs, sharedStore } from '../pages/feedbackTestKit.tsx'
import Header from './Header.tsx'

afterEach(cleanup)

const NAMES: Record<string, string> = { rosie: 'Rosie', eyad: 'Eyad', karlos: 'Karlos' }

async function openMenu(who: string, store: DataStore = sharedStore(undefined, { admin: true })) {
  renderAs(who, store, <Header />)
  const button = await screen.findByRole('button', { name: new RegExp(`^${NAMES[who]}`) })
  await userEvent.setup().click(button)
}

describe('the name menu and feedback', () => {
  it('everyone gets Profile, Settings and Sign out and nobody gets Send feedback or Feedback inbox (the inbox is on Profile)', async () => {
    await openMenu('rosie')
    expect(screen.getByRole('link', { name: 'Profile' }).getAttribute('href')).toBe('/profile')
    expect(screen.getByRole('link', { name: 'Settings' }).getAttribute('href')).toBe('/profile/settings')
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.getByRole('separator')).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Send feedback' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
    cleanup()
    await openMenu('karlos')
    await screen.findByRole('link', { name: 'Settings' })
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })

  it('Eyad, as a groomer, gets his status buttons and Settings but no Feedback inbox', async () => {
    await openMenu('eyad')
    expect(screen.getByRole('group', { name: 'Your status' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Settings' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })

  it('shows a dot with screen-reader text only while there is an unseen reply', async () => {
    const store = sharedStore(undefined, { admin: true })
    await store.sendFeedback('rosie', { body: 'Slow', anonymous: false, kind: null })
    await openMenu('rosie', store)
    await screen.findByRole('link', { name: 'Settings' })
    expect(screen.queryByText('new reply to your feedback')).toBeNull()
    cleanup()
    const [{ id }] = await store.feedbackInbox('karlos')
    await store.replyFeedback('karlos', id, 'Looking')
    await openMenu('rosie', store)
    expect((await screen.findAllByText('new reply to your feedback')).length).toBe(2)
    cleanup()
    await store.markFeedbackSeen('rosie')
    await openMenu('rosie', store)
    await screen.findByRole('link', { name: 'Settings' })
    expect(screen.queryByText('new reply to your feedback')).toBeNull()
  })
})
