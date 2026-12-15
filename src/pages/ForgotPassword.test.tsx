// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CODE_NOT_SET_UP, CODE_SENT, CODE_WRONG, type Auth, type Backend } from '../data/backend.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import ForgotPassword, { PASSWORD_SAVED } from './ForgotPassword.tsx'

afterEach(cleanup)

type Over = Partial<Pick<Auth, 'askResetCode' | 'resetPassword'>> & { kind?: Auth['kind'] }

/** The reset screen on its own, with the two calls it makes replaced. */
function show(over: Over = {}, onSaved = vi.fn(), onBack = vi.fn()) {
  const auth = {
    kind: over.kind ?? 'pin',
    watch: (cb: (id: string | null) => void) => (cb(null), () => {}),
    signInList: async () => [],
    askResetCode: over.askResetCode ?? (async () => 'sent'),
    resetPassword: over.resetPassword ?? (async () => {}),
  } as unknown as Auth
  const backend: Backend = { source: 'supabase', store: {} as DataStore, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <ForgotPassword email="jo@example.com" onBack={onBack} onSaved={onSaved} />
      </MemoryRouter>
    </AppProvider>,
  )
  return { onSaved, onBack }
}

const fill = async () => {
  const u = userEvent.setup()
  await u.type(screen.getByLabelText('Code'), '12345678')
  await u.type(screen.getByLabelText('New password'), 'tui-and-kiwi-77')
  await u.type(screen.getByLabelText('New password again'), 'tui-and-kiwi-77')
  await u.click(screen.getByRole('button', { name: 'Save and sign in' }))
}

describe('Forgot your password? screen', () => {
  it('step 1 asks for the work email and sends the code request', async () => {
    const askResetCode = vi.fn<Auth['askResetCode']>(async () => 'sent')
    show({ askResetCode })
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect(askResetCode).toHaveBeenCalledWith('jo@example.com', undefined)
    expect(await screen.findByRole('heading', { name: 'Check your email' })).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(CODE_SENT)
    expect((screen.getByLabelText('Work email') as HTMLInputElement).readOnly).toBe(true)
  })

  it('says email is not set up yet and stays on step 1', async () => {
    show({ askResetCode: async () => 'not_set_up' })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect((await screen.findByRole('status')).textContent).toBe(CODE_NOT_SET_UP)
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeTruthy()
  })

  it('in the demo the screen shows the code to type', async () => {
    show({ kind: 'pick' })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect((await screen.findByRole('status')).textContent).toContain('Your code is 24681357.')
  })

  it('step 2 refuses a password that breaks a rule or does not match, before sending', async () => {
    const resetPassword = vi.fn<Auth['resetPassword']>()
    show({ resetPassword })
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Email me a code' }))
    await u.type(await screen.findByLabelText('Code'), '12345678')
    await u.type(screen.getByLabelText('New password'), 'tui-and-kiwi-77')
    await u.type(screen.getByLabelText('New password again'), 'something-else-1')
    await u.click(screen.getByRole('button', { name: 'Save and sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe("The new passwords don't match.")
    expect(resetPassword).not.toHaveBeenCalled()
  })

  it('a wrong code shows its words, clears the code box and keeps the line for Password saved off', async () => {
    const resetPassword = vi.fn<Auth['resetPassword']>(async () => {
      throw new Error(CODE_WRONG)
    })
    const { onSaved } = show({ resetPassword })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    await screen.findByLabelText('Code')
    await fill()
    expect((await screen.findByRole('alert')).textContent).toBe(CODE_WRONG)
    expect((screen.getByLabelText('Code') as HTMLInputElement).value).toBe('')
    expect(onSaved).toHaveBeenLastCalledWith(null)
  })

  it('a right code sends the email, code and password, and hands up the Password saved line', async () => {
    const resetPassword = vi.fn<Auth['resetPassword']>(async () => {})
    const { onSaved } = show({ resetPassword })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    await screen.findByLabelText('Code')
    await fill()
    expect(resetPassword).toHaveBeenCalledWith('jo@example.com', '12345678', 'tui-and-kiwi-77', undefined)
    expect(onSaved).toHaveBeenCalledWith(PASSWORD_SAVED)
    expect(PASSWORD_SAVED).toBe("Password saved. You've been signed out everywhere else.")
  })

  it('Send a new code goes back to step 1, and Back to sign in calls onBack', async () => {
    const { onBack } = show()
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Email me a code' }))
    await u.click(await screen.findByRole('button', { name: 'Send a new code' }))
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeTruthy()
    await u.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(onBack).toHaveBeenCalled()
  })
})
