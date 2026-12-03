// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SETUP_WRONG } from '../../supabase/functions/forgot-pin/logic.ts'
import type { Auth, Backend } from '../data/backend.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import SetUp, { SET_UP_DONE } from './SetUp.tsx'

/** No pause between keystrokes: a real timer hop per key made these slow, and over 5 s under a loaded machine. */
const instant = () => userEvent.setup({ delay: null })

afterEach(cleanup)

const auth = (kind: Auth['kind']): Auth => ({
  kind,
  watch: (cb) => (cb(null), () => {}),
  signIn: async () => {},
  signInList: async () => [],
  changePin: async () => {},
  forgotPin: async () => 'sent',
  resetPin: async () => {},
  askCode: async () => 'sent',
  codeSignIn: async () => {},
  signOut: async () => {},
})

/** The sign-in screen's address stands in as a page that shows the notice it was sent with. */
function Landing() {
  const { state } = useLocation() as { state: { notice?: string; from?: string } | null }
  return (
    <>
      <p>Signed-out start. {state?.notice}</p>
      {state?.from && <p>Then on to {state.from}</p>}
    </>
  )
}

function open(setUp: DataStore['setUp'], kind: Auth['kind'] = 'pin', from?: string) {
  const backend: Backend = { source: kind === 'pin' ? 'supabase' : 'demo', store: { setUp } as unknown as DataStore, auth: auth(kind) }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[{ pathname: '/setup', state: from ? { from } : null }]}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/setup" element={<SetUp />} />
        </Routes>
      </MemoryRouter>
    </AppProvider>,
  )
}

async function fill(code: string, pin: string, again = pin) {
  const box = screen.getByLabelText('Setup code')
  await instant().clear(box)
  await instant().type(box, code)
  for (const [label, value] of [['New PIN', pin], ['New PIN again', again]] as const) {
    const field = screen.getByLabelText(label, { exact: true })
    await instant().clear(field)
    await instant().type(field, value)
  }
  await instant().click(screen.getByRole('button', { name: 'Set my PIN' }))
}

describe('/setup: First time here?', () => {
  it('has a labelled setup code box, two masked 8-number PIN boxes, and a way back', () => {
    open(async () => {})
    expect(screen.getByRole('heading', { name: 'First time here?', level: 1 })).toBeTruthy()
    const code = screen.getByLabelText('Setup code') as HTMLInputElement
    expect(code.type).toBe('text')
    expect(code.getAttribute('autocomplete')).toBe('one-time-code')
    expect(code.getAttribute('autocapitalize')).toBe('characters')
    expect(code.getAttribute('spellcheck')).toBe('false')
    expect(code.required).toBe(true)
    expect(document.activeElement).toBe(code)
    for (const label of ['New PIN', 'New PIN again']) {
      const field = screen.getByLabelText(label, { exact: true }) as HTMLInputElement
      expect(field.type).toBe('password')
      expect(field.inputMode).toBe('numeric')
      expect(field.getAttribute('autocomplete')).toBe('new-password')
      expect(field.pattern).toBe('[0-9]{8}')
      expect(field.classList).toContain('w-full')
    }
    expect(screen.getByRole('link', { name: 'Back to sign in' }).getAttribute('href')).toBe('/')
  })

  it('shows the code as XXXX-XXXX however it is typed', async () => {
    open(async () => {})
    const code = screen.getByLabelText('Setup code') as HTMLInputElement
    await instant().type(code, ' k7qm 3xw')
    expect(code.value).toBe('K7QM-3XW')
  })

  it('sends the code, PIN and robot check, then goes to sign-in saying the PIN is set', async () => {
    const setUp = vi.fn<DataStore['setUp']>(async () => {})
    open(setUp)
    await fill('k7qm3xwp', '58203917')
    // No robot-check token in tests (no site key); the server refuses a setup without one.
    expect(setUp).toHaveBeenCalledWith('K7QM-3XWP', '58203917', undefined)
    expect(await screen.findByText(`Signed-out start. ${SET_UP_DONE}`)).toBeTruthy()
    expect(SET_UP_DONE).toBe('PIN set. Sign in with it now.')
  })

  it('checks the code looks like a code, and the PINs, before asking the server', async () => {
    const setUp = vi.fn<DataStore['setUp']>(async () => {})
    open(setUp)
    await fill('K7QM', '58203917')
    const line = await screen.findByText(SETUP_WRONG)
    expect(line.getAttribute('role')).toBe('status')
    expect(document.activeElement).toBe(line)
    await fill('K7QM3XWP', '58203917', '58203918')
    expect((await screen.findByText("The new PINs don't match.")).getAttribute('role')).toBe('status')
    await fill('K7QM3XWP', '12345678')
    expect(await screen.findByText(/^Pick a random 8-number PIN/)).toBeTruthy()
    expect(setUp).not.toHaveBeenCalled()
  })

  it("shows the server's words, keeps the code for another try, clears the PINs and puts focus on the words", async () => {
    open(async () => {
      throw new Error('Choose a different PIN.')
    })
    await fill('K7QM3XWP', '58203917')
    const line = await screen.findByText('Choose a different PIN.')
    expect(line.getAttribute('role')).toBe('status')
    expect(document.activeElement).toBe(line)
    expect((screen.getByLabelText('Setup code') as HTMLInputElement).value).toBe('K7QM-3XWP')
    expect((screen.getByLabelText('New PIN', { exact: true }) as HTMLInputElement).value).toBe('')
    expect((screen.getByLabelText('New PIN again') as HTMLInputElement).value).toBe('')
  })

  it('says the one line for a code that did not work, from the server', async () => {
    open(async () => {
      throw new Error(SETUP_WRONG)
    })
    await fill('K7QM3XWP', '58203917')
    expect(await screen.findByText(SETUP_WRONG)).toBeTruthy()
  })

  it('shows the generic words for anything it does not know', async () => {
    open(() => Promise.reject('boom'))
    await fill('K7QM3XWP', '58203917')
    expect(await screen.findByText('Something went wrong. Try again.')).toBeTruthy()
  })

  it('the same refusal twice is said, and focused, again', async () => {
    open(async () => {
      throw new Error('Choose a different PIN.')
    })
    await fill('K7QM3XWP', '58203917')
    const line = await screen.findByText('Choose a different PIN.')
    expect(document.activeElement).toBe(line)
    screen.getByLabelText('Setup code').focus()
    await fill('K7QM3XWP', '58203917')
    expect(await screen.findByText('Choose a different PIN.')).toBe(line)
    await waitFor(() => expect(document.activeElement).toBe(line))
  })

  it('passes on where the person was going, so sign-in can take them there', async () => {
    open(async () => {}, 'pin', '/yards?car=GBA101')
    await fill('K7QM3XWP', '58203917')
    expect(await screen.findByText('Then on to /yards?car=GBA101')).toBeTruthy()
  })

  it('Suggest a PIN fills both boxes with one good PIN, shows it once, and that is the PIN sent', async () => {
    const setUp = vi.fn<DataStore['setUp']>(async () => {})
    open(setUp)
    const user = instant()
    await user.type(screen.getByLabelText('Setup code'), 'K7QM3XWP')
    await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    const [pin, again] = ['New PIN', 'New PIN again'].map((l) => (screen.getByLabelText(l, { exact: true }) as HTMLInputElement).value)
    expect(pin).toMatch(/^[0-9]{8}$/)
    expect(again).toBe(pin)
    expect(screen.getByText(`${pin.slice(0, 4)} ${pin.slice(4)}`)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Set my PIN' }))
    expect(setUp).toHaveBeenCalledWith('K7QM-3XWP', pin, undefined)
  })

  it('works in the demo too (its codes are real, its sign-in is a name)', async () => {
    const setUp = vi.fn<DataStore['setUp']>(async () => {})
    open(setUp, 'pick')
    await fill('K7QM3XWP', '58203917')
    expect(setUp).toHaveBeenCalledOnce()
  })
})
