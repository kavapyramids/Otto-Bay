// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { BrowserRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NOT_IN_DEMO, type Auth, type Backend } from '../data/backend.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import ResetPin from './ResetPin.tsx'

afterEach(cleanup)

const TOKEN = 'aB3_-x'.repeat(7) + 'Z'

function open(url: string, resetPin: Auth['resetPin'], kind: Auth['kind'] = 'pin') {
  window.history.replaceState(null, '', url)
  const auth: Auth = {
    kind,
    watch: (cb) => (cb(null), () => {}),
    signIn: async () => {},
    signInList: async () => [],
    changePin: async () => {},
    signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {},
    resetPin,
    askCode: async () => 'sent',
    codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '',
    signOut: async () => {},
  }
  const backend: Backend = { source: kind === 'pin' ? 'supabase' : 'demo', store: {} as DataStore, auth }
  render(
    <AppProvider backend={backend}>
      <BrowserRouter>
        <ResetPin />
      </BrowserRouter>
    </AppProvider>,
  )
}

async function choose(pin: string, again = pin) {
  await userEvent.type(screen.getByLabelText('New PIN'), pin)
  await userEvent.type(screen.getByLabelText('New PIN again'), again)
  await userEvent.click(screen.getByRole('button', { name: 'Change PIN' }))
}

describe('/reset-pin: choosing a new PIN from the Forgot PIN link', () => {
  it('takes the token from the fragment and clears it from the address bar', async () => {
    const resetPin = vi.fn<Auth['resetPin']>(async () => {})
    open(`/reset-pin#${TOKEN}`, resetPin)
    expect(window.location.hash).toBe('')
    expect(window.location.pathname).toBe('/reset-pin')
    await choose('48261975')
    // No robot-check token in tests (no site key); the server refuses a reset without one.
    expect(resetPin).toHaveBeenCalledWith(TOKEN, '48261975', undefined)
    expect((await screen.findByRole('status')).textContent).toContain('Your PIN is changed.')
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/')
  })

  it('both fields are masked 8-number fields a password manager leaves alone, on the numeric keypad', () => {
    open(`/reset-pin#${TOKEN}`, async () => {})
    for (const label of ['New PIN', 'New PIN again']) {
      const field = screen.getByLabelText(label) as HTMLInputElement
      expect(field.type).toBe('password')
      expect(field.inputMode).toBe('numeric')
      expect(field.getAttribute('autocomplete')).toBe('off')
      expect(field.pattern).toBe('[0-9]{8}')
      expect(field.classList).toContain('w-full')
    }
  })

  it('Suggest a PIN fills both boxes, and that PIN is the one sent', async () => {
    const resetPin = vi.fn<Auth['resetPin']>(async () => {})
    open(`/reset-pin#${TOKEN}`, resetPin)
    await userEvent.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    const pin = (screen.getByLabelText('New PIN') as HTMLInputElement).value
    expect((screen.getByLabelText('New PIN again') as HTMLInputElement).value).toBe(pin)
    await userEvent.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(resetPin).toHaveBeenCalledWith(TOKEN, pin, undefined)
  })

  it('checks the two PINs match and are 8 numbers before asking the server', async () => {
    const resetPin = vi.fn<Auth['resetPin']>(async () => {})
    open(`/reset-pin#${TOKEN}`, resetPin)
    await choose('48261975', '48261976')
    expect((await screen.findByText("The new PINs don't match.")).getAttribute('role')).toBe('status')
    expect(resetPin).not.toHaveBeenCalled()
  })

  it("shows the server's words when it refuses (a taken PIN, a used link)", async () => {
    open(`/reset-pin#${TOKEN}`, async () => {
      throw new Error('Choose a different PIN.')
    })
    await choose('48261975')
    const line = await screen.findByText('Choose a different PIN.')
    // The line was on the page before the words arrived, and a failed try puts focus on it.
    expect(line.getAttribute('role')).toBe('status')
    expect(document.activeElement).toBe(line)
    expect((screen.getByLabelText('New PIN') as HTMLInputElement).value).toBe('')
  })

  it('with no token, says the link has expired or been used', () => {
    open('/reset-pin', async () => {})
    expect(screen.getByText(/That link has expired or been used\. Ask for a new one\./)).toBeTruthy()
    expect(screen.queryByLabelText('New PIN')).toBeNull()
  })

  it('in the demo, says it is not available', () => {
    open(`/reset-pin#${TOKEN}`, async () => {}, 'pick')
    expect(screen.getByText(NOT_IN_DEMO)).toBeTruthy()
    expect(screen.queryByLabelText('New PIN')).toBeNull()
  })
})
