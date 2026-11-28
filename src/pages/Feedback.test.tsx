// @vitest-environment happy-dom
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import Feedback from './Feedback.tsx'
import { renderAs, sharedStore } from './feedbackTestKit.tsx'

afterEach(cleanup)

async function open(who = 'rosie') {
  const store = sharedStore()
  renderAs(who, store, <Feedback />)
  await screen.findByRole('heading', { name: 'Send feedback', level: 1 })
  return { store, user: userEvent.setup() }
}

describe('the feedback form', () => {
  it('sends named feedback with a type, says where the reply will be, and clears the form', async () => {
    const { store, user } = await open()
    await user.click(screen.getByRole('radio', { name: 'Bug' }))
    await user.type(screen.getByLabelText('Your feedback'), 'The map is slow')
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect((await screen.findByRole('status')).textContent).toBe("Thanks. We'll reply under My feedback on your Profile.")
    expect(document.activeElement).toBe(screen.getByRole('status'))
    expect((screen.getByLabelText('Your feedback') as HTMLTextAreaElement).value).toBe('')
    expect((screen.getByRole('radio', { name: 'Bug' }) as HTMLInputElement).checked).toBe(false)
    const [item] = await store.myFeedback('rosie')
    expect(item).toMatchObject({ body: 'The map is slow', kind: 'bug', anonymous: false })
  })

  it('the type can be left unpicked or cleared', async () => {
    const { store, user } = await open()
    await user.click(screen.getByRole('radio', { name: 'Idea' }))
    await user.click(screen.getByRole('button', { name: 'Clear type' }))
    await user.type(screen.getByLabelText('Your feedback'), 'Hello')
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    await screen.findByRole('status')
    expect((await store.myFeedback('rosie'))[0].kind).toBeNull()
  })

  it('ticking Keep it anonymous shows the notice; the send is anonymous and says so', async () => {
    const { store, user } = await open()
    expect(screen.queryByText(/We can't reply to anonymous feedback/)).toBeNull()
    await user.click(screen.getByRole('checkbox', { name: 'Keep it anonymous' }))
    expect(screen.getByText("We can't reply to anonymous feedback, but we'll still read it and fix it.")).toBeTruthy()
    await user.type(screen.getByLabelText('Your feedback'), 'Quietly')
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    await waitFor(() => expect(screen.getByRole('status').textContent).toBe("Thanks. We've got it."))
    expect(await store.myFeedback('rosie')).toEqual([])
    expect(await store.feedbackInbox('eyad')).toHaveLength(1)
  })

  it('shows a live count against 1000 and the customer-details reminder', async () => {
    const { user } = await open()
    expect(screen.getByText('No customer names or phone numbers.')).toBeTruthy()
    expect(screen.getByText('0 / 1000')).toBeTruthy()
    await user.type(screen.getByLabelText('Your feedback'), '  abc  ')
    expect(screen.getByText('3 / 1000')).toBeTruthy()
  })

  it('refuses blank text and text over 1000 in the database words, and sends nothing', async () => {
    const { store, user } = await open()
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Write something first.')
    const box = screen.getByLabelText('Your feedback')
    await user.click(box)
    await user.paste('a'.repeat(1001))
    expect(screen.getByText('1001 / 1000')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Keep it to 1000 characters or fewer.')
    expect(await store.myFeedback('rosie')).toEqual([])
  })

  it('shows what the store refuses with, such as the daily limit, and keeps the text', async () => {
    const { store, user } = await open()
    for (let i = 0; i < 10; i++) await store.sendFeedback('rosie', { body: `n${i}`, anonymous: false, kind: null })
    await user.type(screen.getByLabelText('Your feedback'), 'One more')
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect((await screen.findByRole('alert')).textContent).toBe("That's 10 for today. You can send more tomorrow.")
    expect((screen.getByLabelText('Your feedback') as HTMLTextAreaElement).value).toBe('One more')
  })
})
