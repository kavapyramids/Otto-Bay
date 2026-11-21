// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { USE_EMAIL, WRONG_PIN, type Auth, type Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Home from './Home.tsx'

afterEach(cleanup)

/** Real logins (authKind 'pin'), nobody signed in. */
function signedOut(signIn: Auth['signIn']): Backend {
  const signInList = vi.fn(async () => STAFF.map(({ id, name, role }) => ({ id, name, role })))
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(null), () => {}), signIn, signInList, changePin: async () => {}, signOut: async () => {} }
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
