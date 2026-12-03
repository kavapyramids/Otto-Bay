// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CODE_NOT_SET_UP, CODE_SENT, CODE_WRONG, LINK_SENT, RESET_NOT_SET_UP, USE_EMAIL, WRONG_PIN, type Auth, type Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Home from './Home.tsx'

afterEach(cleanup)

/** Real logins (authKind 'pin'), nobody signed in. */
function signedOut(
  signIn: Auth['signIn'],
  forgotPin: Auth['forgotPin'] = async () => 'sent',
  code: Pick<Auth, 'askCode' | 'codeSignIn'> = { askCode: async () => 'sent', codeSignIn: async () => {} },
): Backend {
  const signInList = vi.fn(async () => STAFF.map(({ id, name, role }) => ({ id, name, role })))
  const auth: Auth = {
    kind: 'pin',
    watch: (cb) => (cb(null), () => {}),
    signIn,
    signInList,
    changePin: async () => {},
    forgotPin,
    resetPin: async () => {},
    ...code,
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
    // Exactly 8 numbers since Phase 24 (SIGN_IN_PIN_MIN is PIN_LENGTH).
    expect(pin.pattern).toBe('[0-9]{8,8}')
    // Fills its card: on its own the big mono text makes it wider than a phone's card.
    expect(pin.classList).toContain('w-full')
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
    await userEvent.type(screen.getByLabelText('PIN'), '58203917')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signIn).toHaveBeenCalledWith('Rosie@Example.co.nz', '58203917', undefined)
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

describe('Email me a code', () => {
  const OPTION = 'Email me a code instead'
  const open = async (code: Pick<Auth, 'askCode' | 'codeSignIn'>) => {
    renderHome(signedOut(async () => {}, undefined, code))
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with your work email instead' }))
    await userEvent.type(screen.getByLabelText('Work email'), 'rosie@example.test')
    await userEvent.click(screen.getByRole('button', { name: OPTION }))
  }
  const ok = { askCode: async () => 'sent' as const, codeSignIn: async () => {} }

  it('is offered on the work email form only', async () => {
    renderHome(signedOut(async () => {}))
    expect(screen.queryByRole('button', { name: OPTION })).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with your work email instead' }))
    expect(screen.getByRole('button', { name: OPTION })).toBeTruthy()
  })

  it('carries the email over, asks for a code, and shows the same status and code step for any email', async () => {
    for (const email of ['rosie@example.test', 'nobody@example.test']) {
      const askCode = vi.fn<Auth['askCode']>(async () => 'sent')
      renderHome(signedOut(async () => {}, undefined, { ...ok, askCode }))
      await userEvent.click(screen.getByRole('button', { name: 'Sign in with your work email instead' }))
      await userEvent.type(screen.getByLabelText('Work email'), email)
      await userEvent.click(screen.getByRole('button', { name: OPTION }))
      expect(screen.getByRole('heading', { name: 'Sign in with a code' })).toBeTruthy()
      expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe(email)
      await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
      expect(askCode).toHaveBeenCalledWith(email, undefined)
      expect((await screen.findByRole('status')).textContent).toBe(CODE_SENT)
      const code = screen.getByLabelText('Code') as HTMLInputElement
      expect(code.inputMode).toBe('numeric')
      expect(code.getAttribute('autocomplete')).toBe('one-time-code')
      expect(code.pattern).toBe('[0-9]{8}')
      expect(code.maxLength).toBe(8)
      cleanup()
    }
  })

  it('says so when codes are not set up, with no code step', async () => {
    await open({ ...ok, askCode: async () => 'not_set_up' })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect((await screen.findByRole('status')).textContent).toBe(CODE_NOT_SET_UP)
    expect(screen.queryByLabelText('Code')).toBeNull()
  })

  it('shows a failed request and stays on step 1, with the old status line cleared', async () => {
    const askCode = vi.fn<Auth['askCode']>().mockResolvedValueOnce('not_set_up').mockRejectedValueOnce(new Error("The robot check didn't work. Try again."))
    await open({ ...ok, askCode })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect((await screen.findByRole('status')).textContent).toBe(CODE_NOT_SET_UP)
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    expect((await screen.findByRole('alert')).textContent).toBe("The robot check didn't work. Try again.")
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.queryByLabelText('Code')).toBeNull()
    expect(screen.getByRole('button', { name: 'Email me a code' })).toBeTruthy()
  })

  it('tells them to use the newest email on the code step', async () => {
    await open(ok)
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    await screen.findByLabelText('Code')
    expect(screen.getByText('Use the code from the newest email.')).toBeTruthy()
  })

  it('announces a wrong code, clears the field and focuses it', async () => {
    await open({ ...ok, codeSignIn: async () => Promise.reject(new Error(CODE_WRONG)) })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    const code = (await screen.findByLabelText('Code')) as HTMLInputElement
    await userEvent.type(code, '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe(CODE_WRONG)
    expect(code.value).toBe('')
    expect(document.activeElement).toBe(code)
  })

  it('signs in with the email, the code and the token', async () => {
    const codeSignIn = vi.fn<Auth['codeSignIn']>(async () => {})
    await open({ ...ok, codeSignIn })
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    await userEvent.type(await screen.findByLabelText('Code'), '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(codeSignIn).toHaveBeenCalledWith('rosie@example.test', '12345678', undefined)
  })

  it('"Send a new code" goes back to step 1 with the email kept; "Back to sign in" leaves', async () => {
    await open(ok)
    await userEvent.click(screen.getByRole('button', { name: 'Email me a code' }))
    await screen.findByLabelText('Code')
    await userEvent.click(screen.getByRole('button', { name: 'Send a new code' }))
    expect(screen.queryByLabelText('Code')).toBeNull()
    const email = screen.getByLabelText('Work email') as HTMLInputElement
    expect(email.value).toBe('rosie@example.test')
    expect(document.activeElement).toBe(email)
    await userEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByRole('heading', { name: 'Please enter your staff PIN' })).toBeTruthy()
  })
})

describe('First time here? (Phase 24)', () => {
  it('links to the setup screen from the sign-in screen, beside Forgot your PIN?', () => {
    renderHome(signedOut(async () => {}))
    expect(screen.getByRole('link', { name: 'First time here?' }).getAttribute('href')).toBe('/setup')
    expect(screen.getByRole('button', { name: 'Forgot your PIN?' })).toBeTruthy()
  })

  it('is on the demo list too', async () => {
    const backend = signedOut(async () => {})
    backend.auth.kind = 'pick'
    renderHome(backend)
    expect((await screen.findByRole('link', { name: 'First time here?' })).getAttribute('href')).toBe('/setup')
  })

  const withNotice = (notice: unknown) =>
    render(
      <AppProvider backend={signedOut(async () => {})}>
        <MemoryRouter initialEntries={[{ pathname: '/', state: { notice } }]}>
          <Home />
        </MemoryRouter>
      </AppProvider>,
    )

  it('shows the PIN-set line after setup, and nothing else the state carries', () => {
    withNotice('PIN set. Sign in with it now.')
    expect(screen.getByRole('status').textContent).toBe('PIN set. Sign in with it now.')
    cleanup()
    withNotice('Something I made up')
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('shows no notice on a plain visit', () => {
    renderHome(signedOut(async () => {}))
    expect(screen.queryByRole('status')).toBeNull()
  })
})
