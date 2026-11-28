// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { DataStore } from '../data/store.ts'
import { never, renderAs, sharedStore } from '../pages/feedbackTestKit.tsx'
import Header from './Header.tsx'

afterEach(cleanup)

const NAMES: Record<string, string> = { rosie: 'Rosie', eyad: 'Eyad', karlos: 'Karlos' }

async function openMenu(who: string, store: DataStore = sharedStore(undefined, { admin: true })) {
  renderAs(who, store, <Header />)
  const button = await screen.findByRole('button', { name: new RegExp(`^${NAMES[who]}`) })
  await userEvent.setup().click(button)
}

describe('the name menu and feedback', () => {
  it('everyone gets Send feedback; only the admin gets Feedback inbox', async () => {
    await openMenu('rosie')
    expect(screen.getByRole('link', { name: 'Send feedback' }).getAttribute('href')).toBe('/feedback')
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
    cleanup()
    await openMenu('karlos')
    expect(await screen.findByRole('link', { name: 'Feedback inbox' })).toBeTruthy()
  })

  it('Eyad, as a groomer, gets Send feedback but no Feedback inbox', async () => {
    await openMenu('eyad')
    expect(screen.getByRole('link', { name: 'Send feedback' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })

  it('shows a dot with screen-reader text only while there is an unseen reply', async () => {
    const store = sharedStore(undefined, { admin: true })
    await store.sendFeedback('rosie', { body: 'Slow', anonymous: false, kind: null })
    await openMenu('rosie', store)
    await screen.findByRole('link', { name: 'Send feedback' })
    expect(screen.queryByText('new reply to your feedback')).toBeNull()
    cleanup()
    const [{ id }] = await store.feedbackInbox('karlos')
    await store.replyFeedback('karlos', id, 'Looking')
    await openMenu('rosie', store)
    expect((await screen.findAllByText('new reply to your feedback')).length).toBe(2)
    cleanup()
    await store.markFeedbackSeen('rosie')
    await openMenu('rosie', store)
    await screen.findByRole('link', { name: 'Send feedback' })
    expect(screen.queryByText('new reply to your feedback')).toBeNull()
  })
})

describe('the name menu after someone else signs in', () => {
  it("drops the last person's inbox link straight away, before the new person's facts load", async () => {
    const real = sharedStore(undefined, { admin: true })
    const store: DataStore = { ...real, canReadFeedback: (who) => (who === 'karlos' ? real.canReadFeedback(who) : never()), myFeedback: (who) => (who === 'karlos' ? real.myFeedback(who) : never()) }
    const { switchTo } = renderAs('karlos', store, <Header />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Karlos/ }))
    expect(await screen.findByRole('link', { name: 'Feedback inbox' })).toBeTruthy()
    switchTo('rosie')
    const rosie = await screen.findByRole('button', { name: /^Rosie/ })
    if (!screen.queryByRole('link', { name: 'Send feedback' })) await user.click(rosie)
    expect(screen.getByRole('link', { name: 'Send feedback' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })
})
