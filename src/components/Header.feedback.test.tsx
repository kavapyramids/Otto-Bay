// @vitest-environment happy-dom
import { cleanup, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import type { DataStore } from '../data/store.ts'
import { never, renderAs, sharedStore } from '../pages/feedbackTestKit.tsx'
import Header from './Header.tsx'

afterEach(cleanup)

const NAMES: Record<string, string> = { rosie: 'Rosie', eyad: 'Eyad' }

async function openMenu(who: string, store: DataStore = sharedStore()) {
  renderAs(who, store, <Header />)
  const button = await screen.findByRole('button', { name: new RegExp(`^${NAMES[who]}`) })
  await userEvent.setup().click(button)
}

describe('the name menu and feedback', () => {
  it('everyone gets Send feedback; only readers get Feedback inbox', async () => {
    await openMenu('rosie')
    expect(screen.getByRole('link', { name: 'Send feedback' }).getAttribute('href')).toBe('/feedback')
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
    cleanup()
    await openMenu('eyad')
    expect(await screen.findByRole('link', { name: 'Feedback inbox' })).toBeTruthy()
  })

  it('shows a dot with screen-reader text only while there is an unseen reply', async () => {
    const store = sharedStore()
    await store.sendFeedback('rosie', { body: 'Slow', anonymous: false, kind: null })
    await openMenu('rosie', store)
    await screen.findByRole('link', { name: 'Send feedback' })
    expect(screen.queryByText('new reply to your feedback')).toBeNull()
    cleanup()
    const [{ id }] = await store.feedbackInbox('eyad')
    await store.replyFeedback('eyad', id, 'Looking')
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
    const real = sharedStore()
    const store: DataStore = { ...real, canReadFeedback: (who) => (who === 'eyad' ? real.canReadFeedback(who) : never()), myFeedback: (who) => (who === 'eyad' ? real.myFeedback(who) : never()) }
    const { switchTo } = renderAs('eyad', store, <Header />)
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /^Eyad/ }))
    expect(await screen.findByRole('link', { name: 'Feedback inbox' })).toBeTruthy()
    switchTo('rosie')
    const rosie = await screen.findByRole('button', { name: /^Rosie/ })
    if (!screen.queryByRole('link', { name: 'Send feedback' })) await user.click(rosie)
    expect(screen.getByRole('link', { name: 'Send feedback' })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })
})
