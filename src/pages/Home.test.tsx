// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CODE_NOT_SET_UP, CODE_SENT, CODE_WRONG, PasswordSavedPinNot, USE_EMAIL, WRONG_PASSWORD_SIGN_IN, WRONG_PIN, type Auth, type Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { DataStore } from '../data/store.ts'
import { SIGN_IN_WAY_KEY } from '../lib/signInWay.ts'
import { AppProvider } from '../state.tsx'
import { PASSWORD_WORDS } from '../../supabase/functions/_shared/password.ts'
import { TEMP_USED_UP } from '../../supabase/functions/pin-sign-in/logic.ts'
import Home, { FORGOT_PIN } from './Home.tsx'

afterEach(() => {
  cleanup()
  localStorage.clear()
})

/** Real logins (authKind 'pin'), nobody signed in. */
function signedOut(
  over: Partial<Pick<Auth, 'signIn' | 'signInWithPassword' | 'firstTimeStep'>> & { code?: Pick<Auth, 'askCode' | 'codeSignIn'> } = {},
): Backend {
  const signInList = vi.fn(async () => STAFF.map(({ id, name, role }) => ({ id, name, role })))
  const auth: Auth = {
    kind: 'pin',
    watch: (cb) => (cb(null), () => {}),
    signIn: over.signIn ?? (async () => {}),
    signInList,
    signInWithPassword: over.signInWithPassword ?? (async () => 'signed_in'),
    firstTimeStep: over.firstTimeStep ?? (async () => {}),
    changePassword: async () => {},
    setPinWithPassword: async () => {}, removeMyPin: async () => {},
    changePin: async () => {},
    resetPin: async () => {},
    ...(over.code ?? { askCode: async () => 'sent', codeSignIn: async () => {} }),
    askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '',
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

const pinBox = () => screen.getByLabelText('Please enter your staff PIN', { selector: 'input' }) as HTMLInputElement
const passwordBox = () => screen.getByLabelText('Password', { selector: 'input' }) as HTMLInputElement

describe('email and password sign-in (Phase 27)', () => {
  it('is where everyone lands: a work email and a masked password, no names', () => {
    const backend = signedOut()
    renderHome(backend)
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
    const email = screen.getByLabelText('Work email') as HTMLInputElement
    expect(email.type).toBe('email')
    expect(email.getAttribute('autocomplete')).toBe('username')
    expect(passwordBox().type).toBe('password')
    expect(passwordBox().getAttribute('autocomplete')).toBe('current-password')
    for (const s of STAFF) expect(screen.queryByText(s.name)).toBeNull()
    expect(backend.auth.signInList).not.toHaveBeenCalled()
    expect(screen.queryByText('First time here?')).toBeNull()
  })

  it('Show and Hide flip the password between masked and plain', async () => {
    renderHome(signedOut())
    await userEvent.type(passwordBox(), 'kowhai-tide-41')
    await userEvent.click(screen.getByRole('button', { name: 'Show password' }))
    expect(passwordBox().type).toBe('text')
    await userEvent.click(screen.getByRole('button', { name: 'Hide password' }))
    expect(passwordBox().type).toBe('password')
  })

  it('sends the email and password; a refusal says the same words for any email and clears only the password', async () => {
    const signInWithPassword = vi.fn<Auth['signInWithPassword']>(async () => {
      throw new Error(WRONG_PASSWORD_SIGN_IN)
    })
    renderHome(signedOut({ signInWithPassword }))
    await userEvent.type(screen.getByLabelText('Work email'), 'jo@example.com')
    await userEvent.type(passwordBox(), 'kowhai-tide-41')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signInWithPassword).toHaveBeenCalledWith('jo@example.com', 'kowhai-tide-41', undefined)
    expect((await screen.findByRole('alert')).textContent).toBe(WRONG_PASSWORD_SIGN_IN)
    expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe('jo@example.com')
    expect(passwordBox().value).toBe('')
    expect(document.activeElement).toBe(passwordBox())
  })

  it('"Forgot your password?" opens the reset screen with the email typed so far, and sends nothing', async () => {
    const signInWithPassword = vi.fn<Auth['signInWithPassword']>()
    renderHome(signedOut({ signInWithPassword }))
    await userEvent.type(screen.getByLabelText('Work email'), 'jo@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Forgot your password?' }))
    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeTruthy()
    expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe('jo@example.com')
    expect(signInWithPassword).not.toHaveBeenCalled()
  })
})

describe('PIN instead, remembered on this device', () => {
  it('switches to the PIN form and back, and remembers the last choice', async () => {
    renderHome(signedOut())
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with PIN instead' }))
    expect(pinBox()).toBeTruthy()
    expect(localStorage.getItem(SIGN_IN_WAY_KEY)).toBe('pin')
    cleanup()
    renderHome(signedOut())
    expect(pinBox()).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with email and password instead' }))
    expect(passwordBox()).toBeTruthy()
    expect(localStorage.getItem(SIGN_IN_WAY_KEY)).toBe('password')
  })

  it('asks for the staff PIN only: one masked numeric field', () => {
    localStorage.setItem(SIGN_IN_WAY_KEY, 'pin')
    renderHome(signedOut())
    expect(pinBox().type).toBe('password')
    expect(pinBox().inputMode).toBe('numeric')
    expect(pinBox().getAttribute('autocomplete')).toBe('off')
    // Exactly 8 numbers since Phase 24 (SIGN_IN_PIN_MIN is PIN_LENGTH).
    expect(pinBox().pattern).toBe('[0-9]{8,8}')
    expect(pinBox().classList).toContain('w-full')
    expect(screen.queryByLabelText('Work email')).toBeNull()
  })

  it('sends the PIN alone, and announces a wrong one', async () => {
    localStorage.setItem(SIGN_IN_WAY_KEY, 'pin')
    const signIn = vi.fn<Auth['signIn']>(async () => {
      throw new Error(WRONG_PIN)
    })
    renderHome(signedOut({ signIn }))
    await userEvent.type(pinBox(), '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(signIn).toHaveBeenCalledWith(null, '12345678', undefined)
    expect((await screen.findByRole('alert')).textContent).toBe(WRONG_PIN)
    expect(pinBox().value).toBe('')
  })

  it('when PIN-only sign-in is closed, says so on the email and password form', async () => {
    localStorage.setItem(SIGN_IN_WAY_KEY, 'pin')
    renderHome(
      signedOut({
        signIn: async () => {
          throw new Error(USE_EMAIL)
        },
      }),
    )
    await userEvent.type(pinBox(), '12345678')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByText(USE_EMAIL)).getAttribute('role')).toBe('status')
    expect(USE_EMAIL).toBe('Sign in with your work email and password for now.')
    expect(passwordBox()).toBeTruthy()
  })

  it('"Forgot your PIN?" goes to email and password and says to set a new PIN on Profile', async () => {
    localStorage.setItem(SIGN_IN_WAY_KEY, 'pin')
    renderHome(signedOut())
    await userEvent.click(screen.getByRole('button', { name: 'Forgot your PIN?' }))
    expect(screen.getByText(FORGOT_PIN)).toBeTruthy()
    expect(passwordBox()).toBeTruthy()
  })
})

describe('the first-time step', () => {
  async function reachFirstTime(firstTimeStep: Auth['firstTimeStep']) {
    const signInWithPassword = vi.fn<Auth['signInWithPassword']>(async () => 'first_time')
    renderHome(signedOut({ signInWithPassword, firstTimeStep }))
    await userEvent.type(screen.getByLabelText('Work email'), 'jo@example.com')
    await userEvent.type(passwordBox(), 'feijoa0427')
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByRole('heading', { name: 'Welcome to Ottobay' })
  }
  async function newPassword(a: string, b = a) {
    await userEvent.type(screen.getByLabelText('New password', { selector: 'input' }), a)
    await userEvent.type(screen.getByLabelText('New password again', { selector: 'input' }), b)
  }
  const save = () => userEvent.click(screen.getByRole('button', { name: 'Save and sign in' }))

  it('opens after the right temporary password, with the rules up front and the PIN optional', async () => {
    await reachFirstTime(async () => {})
    expect(screen.getByText(/at least 8 characters/i)).toBeTruthy()
    expect(screen.getByText(/set it up later in Profile/)).toBeTruthy()
    expect(screen.getByText('Next time, sign in with your email and password, or with your PIN.')).toBeTruthy()
    for (const name of ['New password', 'New password again'])
      expect(screen.getByLabelText(name, { selector: 'input' }).getAttribute('autocomplete')).toBe('new-password')
    expect(screen.getByRole('button', { name: 'Suggest a PIN' })).toBeTruthy()
  })

  it('sends their own password and a PIN', async () => {
    const firstTimeStep = vi.fn<Auth['firstTimeStep']>(async () => {})
    await reachFirstTime(firstTimeStep)
    await newPassword('kowhai-tide-41')
    await userEvent.type(screen.getByLabelText('New PIN'), '58203917')
    await userEvent.type(screen.getByLabelText('New PIN again'), '58203917')
    await save()
    expect(firstTimeStep).toHaveBeenCalledWith('jo@example.com', 'feijoa0427', 'kowhai-tide-41', '58203917', undefined)
  })

  it('sends no PIN when they skip it', async () => {
    const firstTimeStep = vi.fn<Auth['firstTimeStep']>(async () => {})
    await reachFirstTime(firstTimeStep)
    await userEvent.click(screen.getByLabelText('Skip the PIN for now'))
    expect(screen.queryByLabelText('New PIN')).toBeNull()
    await newPassword('kowhai-tide-41')
    await save()
    expect(firstTimeStep).toHaveBeenCalledWith('jo@example.com', 'feijoa0427', 'kowhai-tide-41', null, undefined)
  })

  it("checks the rules before sending: boxes that don't match, a weak password", async () => {
    const firstTimeStep = vi.fn<Auth['firstTimeStep']>(async () => {})
    await reachFirstTime(firstTimeStep)
    await userEvent.click(screen.getByLabelText('Skip the PIN for now'))
    await newPassword('kowhai-tide-41', 'kowhai-tide-42')
    await save()
    expect(screen.getByText("The new passwords don't match.")).toBeTruthy()
    await userEvent.clear(screen.getByLabelText('New password', { selector: 'input' }))
    await userEvent.clear(screen.getByLabelText('New password again', { selector: 'input' }))
    await newPassword('12345678901')
    await save()
    expect(screen.getByText(PASSWORD_WORDS.digits)).toBeTruthy()
    expect(firstTimeStep).not.toHaveBeenCalled()
  })

  it("shows the server's words inline for a taken PIN, and stays", async () => {
    await reachFirstTime(async () => {
      throw new Error('Choose a different PIN.')
    })
    await newPassword('kowhai-tide-41')
    await userEvent.type(screen.getByLabelText('New PIN'), '58203917')
    await userEvent.type(screen.getByLabelText('New PIN again'), '58203917')
    await save()
    expect((await screen.findByText('Choose a different PIN.')).id).toBe('first-time-problem')
    expect(screen.getByRole('heading', { name: 'Welcome to Ottobay' })).toBeTruthy()
  })

  it('goes back to sign-in with the words when the password saved but the PIN did not, or the temporary password is used up', async () => {
    for (const refusal of [new PasswordSavedPinNot('Your password is set, but your PIN was not saved.'), new Error(TEMP_USED_UP)]) {
      await reachFirstTime(async () => {
        throw refusal
      })
      await userEvent.click(screen.getByLabelText('Skip the PIN for now'))
      await newPassword('kowhai-tide-41')
      await save()
      expect(await screen.findByText(refusal.message)).toBeTruthy()
      expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
      cleanup()
    }
  })

  it('Back to sign in leaves the step', async () => {
    await reachFirstTime(async () => {})
    await userEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
  })
})

describe('Email me a code', () => {
  const OPTION = 'Email me a code instead'
  const open = async (code: Pick<Auth, 'askCode' | 'codeSignIn'>) => {
    renderHome(signedOut({ code }))
    await userEvent.type(screen.getByLabelText('Work email'), 'rosie@example.test')
    await userEvent.click(screen.getByRole('button', { name: OPTION }))
  }
  const ok = { askCode: async () => 'sent' as const, codeSignIn: async () => {} }

  it('is offered on the email and password form only', async () => {
    renderHome(signedOut())
    expect(screen.getByRole('button', { name: OPTION })).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Sign in with PIN instead' }))
    expect(screen.queryByRole('button', { name: OPTION })).toBeNull()
  })

  it('carries the email over, asks for a code, and shows the same status and code step for any email', async () => {
    for (const email of ['rosie@example.test', 'nobody@example.test']) {
      const askCode = vi.fn<Auth['askCode']>(async () => 'sent')
      renderHome(signedOut({ code: { ...ok, askCode } }))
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
    expect(screen.getByRole('heading', { name: 'Sign in' })).toBeTruthy()
  })
})

describe('the demo', () => {
  const demo = () => {
    const backend = signedOut()
    backend.auth.kind = 'pick'
    return backend
  }

  it('lists the names, with a link to the real sign-in screen and back', async () => {
    renderHome(demo())
    await userEvent.click(await screen.findByRole('button', { name: 'Sign in with email and password, or a PIN' }))
    expect(passwordBox()).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Back to the names' }))
    expect(await screen.findByRole('heading', { name: "Who's using Ottobay?" })).toBeTruthy()
  })
})
