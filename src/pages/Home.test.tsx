// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LINK_SENT, RESET_NOT_SET_UP, USE_EMAIL, WRONG_PIN, type Auth, type Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Home from './Home.tsx'

afterEach(cleanup)

/** Real logins (authKind 'pin'), nobody signed in. */
function signedOut(signIn: Auth['signIn'], forgotPin: Auth['forgotPin'] = async () => 'sent'): Backend {
  const signInList = vi.fn(async () => STAFF.map(({ id, name, role }) => ({ id, name, role })))
  const auth: Auth = {
    kind: 'pin',
    watch: (cb) => (cb(null), () => {}),
    signIn,
    signInList,
    changePin: async () => {},
    forgotPin,
    resetPin: async () => {},
    signOut: async () => {},
  }
  return { source: 'supabase', store: {} as DataStore, auth }
}

const renderHome = (backend: Backend) =>
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <Home />
      </MemoryRouter>
    </AppProvider>,
  )

describe('PIN sign-in screen', () => {
  it('asks for the staff PIN only: one masked numeric field, no names', async () => {
    const backend = signedOut(async () => {})
    renderHome(backend)
    const pin = screen.getByLabelText('Please enter your staff PIN', { selector: 'input' }) as HTMLInputElement
    expect(pin.type).toBe('password')
    expect(pin.inputMode).toBe('numeric')
    expect(pin.getAttribute('autocomplete')).toBe('current-password')
    expect(pin.pattern).toBe('[0-9]{6,8}')
    expect(screen.queryByLabelText('Work email')).toBeNull()
    for (const s of STAFF) expect(screen.queryByText(s.name)).toBeNull()
    expect(backend.auth.signInList).not.toHaveBeenCalled()
  })

  it('sends the PIN alone, and announces a wrong one', async () => {
    const signIn = vi.fn<Auth['signIn']>(async () => {
      throw new Error(WRONG_PIN)
    })
    renderHome(signedOut(signIn))
    await userEvent.type(screen.getByLabelText('Please enter your staff PIN', { selector: 'input' }), '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signIn).toHaveBeenCalledWith(null, '12345678', undefined)
    expect((await screen.findByRole('alert')).textContent).toBe(WRONG_PIN)
  })

  it('when PIN-only sign-in is closed, says so and switches to the work email form', async () => {
    const signIn = vi.fn<Auth['signIn']>(async () => {
      throw new Error(USE_EMAIL)
    })
    renderHome(signedOut(signIn))
    await userEvent.type(screen.getByLabelText('Please enter your staff PIN', { selector: 'input' }), '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Sign in with your work email and PIN for now.')
    expect(screen.getByLabelText('Work email')).toBeTruthy()
    expect(screen.getByLabelText('PIN')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign in with just your PIN' })).toBeTruthy()
  })

  it('switches to a work email and PIN, and back, with the same button and words', async () => {
    const signIn = vi.fn<Auth['signIn']>(async () => {
      throw new Error(WRONG_PIN)
    })
    renderHome(signedOut(signIn))
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with your work email instead' }))
    const email = screen.getByLabelText('Work email') as HTMLInputElement
    expect(email.type).toBe('email')
    await userEvent.type(email, 'Rosie@Example.co.nz')
    await userEvent.type(screen.getByLabelText('PIN'), '123456')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signIn).toHaveBeenCalledWith('Rosie@Example.co.nz', '123456', undefined)
    expect((await screen.findByRole('alert')).textContent).toBe(WRONG_PIN)
    // The email stays for the next try; the PIN is cleared.
    expect(email.value).toBe('Rosie@Example.co.nz')
    expect((screen.getByLabelText('PIN') as HTMLInputElement).value).toBe('')

    await userEvent.click(screen.getByRole('button', { name: 'Sign in with just your PIN' }))
    expect(screen.queryByLabelText('Work email')).toBeNull()
    expect(screen.getByLabelText('Please enter your staff PIN', { selector: 'input' })).toBeTruthy()
  })
})

describe('Forgot your PIN?', () => {
  async function askFor(email: string, forgotPin: Auth['forgotPin']) {
    renderHome(signedOut(async () => {}, forgotPin))
    await userEvent.click(screen.getByRole('button', { name: 'Forgot your PIN?' }))
    await userEvent.type(screen.getByLabelText('Work email'), email)
    await userEvent.click(screen.getByRole('button', { name: 'Send' }))
  }

  it('always gives the same answer, whatever the email (known, unknown or rate limited all come back as "sent")', async () => {
    const answers: string[] = []
    for (const email of ['rosie@example.co.nz', 'nobody@example.co.nz']) {
      const forgotPin = vi.fn<Auth['forgotPin']>(async () => 'sent')
      await askFor(email, forgotPin)
      expect(forgotPin).toHaveBeenCalledWith(email, undefined)
      answers.push((await screen.findByRole('status')).textContent ?? '')
      expect(screen.queryByLabelText('Work email')).toBeNull()
      cleanup()
    }
    expect(answers).toEqual([LINK_SENT, LINK_SENT])
    expect(LINK_SENT).toBe("If that work email is set up, we've sent a link. It lasts 30 minutes.")
  })

  it('says to ask Tracy or RJ while email is not set up', async () => {
    await askFor('rosie@example.co.nz', async () => 'not_set_up')
    expect((await screen.findByRole('status')).textContent).toBe("PIN reset by email isn't set up yet. Ask Tracy or RJ to reset your PIN.")
    expect(RESET_NOT_SET_UP).not.toMatch(/rosie/i)
  })

  it('shows a robot-check failure and lets them try again; Back returns to the PIN screen', async () => {
    await askFor('rosie@example.co.nz', async () => {
      throw new Error("The robot check didn't work. Try again.")
    })
    expect((await screen.findByRole('alert')).textContent).toBe("The robot check didn't work. Try again.")
    expect(screen.getByRole('button', { name: 'Send' })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByLabelText('Please enter your staff PIN', { selector: 'input' })).toBeTruthy()
  })
})
