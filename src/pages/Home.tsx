import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import PageHead from '../components/PageHead.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { BTN, BTN_MAIN, BTN_QUIET } from '../components/buttons.ts'
import { CODE_LENGTH, CODE_NOT_SET_UP, CODE_SENT, USE_EMAIL, type SignInPerson } from '../data/backend.ts'
import { isWorker } from '../domain/permissions.ts'
import type { Role } from '../domain/types.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../lib/pinLength.ts'
import { readSignInWay, saveSignInWay, type SignInWay } from '../lib/signInWay.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { safeReturnPath } from '../lib/returnPath.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import FirstTime from './FirstTime.tsx'
import ForgotPassword from './ForgotPassword.tsx'

/** What "Forgot your PIN?" says, on the email and password view it switches to. */
export const FORGOT_PIN = 'Sign in with your work email and password, then set a new PIN on Profile.'

/**
 * Sign-in (Phase 27). Real logins: a work email and password first, or a staff PIN (the device remembers which); a right
 * temporary password opens the first-time step. No names before sign-in (Karlos, 22 Nov 2026). The demo keeps its
 * pick-a-person screen, with a link to the same sign-in screen against its made-up passwords and PINs.
 */
export default function Home() {
  const { me, authKind } = useApp()
  const { state } = useLocation() as { state: { from?: unknown } | null }
  const [demoSignIn, setDemoSignIn] = useState(false)
  // Forgot your password? saves the new password and signs in; its line shows once on the first screen (App shows it).
  const [notice, setNotice] = useState<string | null>(null)
  // A signed-out link (like the ready email's) comes back here after sign-in, but only to a path inside the app.
  if (me) return <Navigate to={safeReturnPath(state?.from) ?? (isWorker(me) ? '/groomer' : '/office')} replace state={notice ? { notice } : null} />
  if (authKind === 'pin') return <SignIn onSaved={setNotice} />
  return demoSignIn ? <SignIn onNames={() => setDemoSignIn(false)} onSaved={setNotice} /> : <PickPerson onSignIn={() => setDemoSignIn(true)} />
}

const LINK_BTN = `${BTN_QUIET} text-sm`

type View = SignInWay | 'code' | 'forgot' | 'first-time'

/** The sign-in screen's views. `onNames`: the demo's way back to its pick-a-person list. */
function SignIn({ onNames, onSaved }: { onNames?: () => void; onSaved: (line: string | null) => void }) {
  const [view, setView] = useState<View>(() => readSignInWay(localStorage))
  // A line carried into the next view (Forgot your PIN?, PIN-only closed, a first-time step that ended).
  const [notice, setNotice] = useState<string | null>(null)
  // The work email typed on the password form, carried into the code screen.
  const [email, setEmail] = useState('')
  // The accepted temporary password, held only while the first-time view is open.
  const [firstTime, setFirstTime] = useState<{ email: string; temporary: string } | null>(null)

  /** Switches between password and PIN, and remembers it on this device. */
  const switchTo = (way: SignInWay, line: string | null = null) => {
    saveSignInWay(localStorage, way)
    setNotice(line)
    setView(way)
  }

  if (view === 'first-time' && firstTime) {
    const back = (line: string | null) => {
      setFirstTime(null)
      setNotice(line)
      setView('password')
    }
    return <FirstTime email={firstTime.email} temporary={firstTime.temporary} onBack={back} />
  }
  if (view === 'code') return <EmailCode email={email} onBack={() => setView('password')} />
  if (view === 'forgot') return <ForgotPassword email={email} onBack={() => setView('password')} onSaved={onSaved} />
  const toNames = onNames && (
    <button type="button" onClick={onNames} className={LINK_BTN}>
      Back to the names
    </button>
  )
  if (view === 'pin')
    return <PinForm notice={notice} onPassword={(line) => switchTo('password', line)} onClosed={() => switchTo('password', USE_EMAIL)} extra={toNames} />
  return (
    <PasswordForm
      notice={notice}
      onPin={() => switchTo('pin')}
      onCode={(typed) => {
        setEmail(typed)
        setView('code')
      }}
      onForgot={(typed) => {
        setEmail(typed)
        setView('forgot')
      }}
      onFirstTime={(typedEmail, temporary) => {
        setFirstTime({ email: typedEmail, temporary })
        setView('first-time')
      }}
      extra={toNames}
    />
  )
}

/** The one-line notice above a sign-in form: read out when it appears. */
function Notice({ text }: { text: string | null }) {
  // The form mounts with its notice already chosen, and a live region that mounts full isn't read out: it mounts empty
  // and the words are put in straight after (review fix C5). React leaves the paragraph's text to this effect.
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.textContent = text ?? ''
  }, [text])
  return <p ref={ref} role="status" className="font-semibold empty:hidden" />
}

interface PasswordFormProps {
  notice: string | null
  onPin: () => void
  onCode: (email: string) => void
  onForgot: (email: string) => void
  onFirstTime: (email: string, temporary: string) => void
  extra?: ReactNode
}

function PasswordForm({ notice, onPin, onCode, onForgot, onFirstTime, extra }: PasswordFormProps) {
  const { signInWithPassword } = useApp()
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)
  const passwordRef = useRef<HTMLInputElement>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    setBusy(true)
    setMessage(null)
    try {
      if ((await signInWithPassword(email, password, token ?? undefined)) === 'first_time') onFirstTime(email, password)
    } catch (err) {
      setMessage(words(err))
      // Keep the email; clear the password for the next try.
      if (passwordRef.current) passwordRef.current.value = ''
      passwordRef.current?.focus()
    } finally {
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form ref={formRef} onSubmit={submit} aria-labelledby="sign-in-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="sign-in-title" className="font-display text-[28px] leading-8 font-bold">
          Sign in
        </h1>
        <Notice text={notice} />
        <label className="grid gap-1">
          <span className="label">Work email</span>
          <input name="email" type="email" inputMode="email" autoComplete="username" maxLength={254} required autoFocus />
        </label>
        <PasswordField
          name="password"
          label="Password"
          autoComplete="current-password"
          inputRef={passwordRef}
          invalid={!!message}
          describedBy={message ? 'sign-in-problem' : undefined}
        />
        <Captcha onToken={setToken} resetKey={tries} />
        {message && (
          <p id="sign-in-problem" role="alert" className="font-semibold text-alert">
            {message}
          </p>
        )}
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          Sign in
        </button>
      </form>
      <div className="flex flex-wrap gap-x-6">
        <button type="button" onClick={onPin} className={LINK_BTN}>
          Sign in with PIN instead
        </button>
        <button type="button" onClick={() => onCode(String(new FormData(formRef.current ?? undefined).get('email') ?? ''))} className={LINK_BTN}>
          Email me a code instead
        </button>
        <button type="button" onClick={() => onForgot(String(new FormData(formRef.current ?? undefined).get('email') ?? ''))} className={LINK_BTN}>
          Forgot your password?
        </button>
        {extra}
      </div>
    </section>
  )
}

interface PinFormProps {
  notice: string | null
  /** Back to email and password, with a line to show there (Forgot your PIN?) or none. */
  onPassword: (line: string | null) => void
  /** PIN-only sign-in is closed for now. */
  onClosed: () => void
  extra?: ReactNode
}

function PinForm({ notice, onPassword, onClosed, extra }: PinFormProps) {
  const { signIn } = useApp()
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const pin = String(new FormData(form).get('pin') ?? '')
    setBusy(true)
    setMessage(null)
    try {
      await signIn(null, pin, token ?? undefined)
    } catch (err) {
      const text = words(err)
      // PIN-only sign-in is closed for now: switch to work email and password, which stays open.
      if (text === USE_EMAIL) return onClosed()
      setMessage(text)
      const pinField = form.elements.namedItem('pin') as HTMLInputElement
      pinField.value = ''
      pinField.focus()
    } finally {
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={submit} aria-labelledby="sign-in-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="sign-in-title" className="font-display text-[28px] leading-8 font-bold">
          Please enter your staff PIN
        </h1>
        <Notice text={notice} />
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          // Not saved by a password manager: it would offer the PIN as the password on the email form (review fix C1).
          autoComplete="off"
          pattern={`[0-9]{${SIGN_IN_PIN_MIN},${PIN_LENGTH}}`}
          minLength={SIGN_IN_PIN_MIN}
          maxLength={PIN_LENGTH}
          required
          autoFocus
          aria-labelledby="sign-in-title"
          aria-invalid={message ? true : undefined}
          aria-describedby={message ? 'sign-in-problem' : undefined}
          className="w-full font-mono text-2xl tracking-[0.3em]"
        />
        <Captcha onToken={setToken} resetKey={tries} />
        {message && (
          <p id="sign-in-problem" role="alert" className="font-semibold text-alert">
            {message}
          </p>
        )}
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          Sign in
        </button>
      </form>
      <div className="flex flex-wrap gap-x-6">
        <button type="button" onClick={() => onPassword(null)} className={LINK_BTN}>
          Sign in with email and password instead
        </button>
        <button type="button" onClick={() => onPassword(FORGOT_PIN)} className={LINK_BTN}>
          Forgot your PIN?
        </button>
        {extra}
      </div>
    </section>
  )
}

/** Sign in with a code: step 1 asks for the work email, step 2 takes the 8-number code the email carries. */
function EmailCode({ email: first, onBack }: { email: string; onBack: () => void }) {
  const { askCode, codeSignIn } = useApp()
  const [email, setEmail] = useState(first)
  const [answer, setAnswer] = useState<string | null>(null)
  const [step2, setStep2] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const statusRef = useRef<HTMLParagraphElement>(null)
  const codeRef = useRef<HTMLInputElement>(null)
  const emailRef = useRef<HTMLInputElement>(null)
  // The status line is read out, and focus goes to the code field once it shows (or to the status when there is none).
  useEffect(() => {
    if (step2) codeRef.current?.focus()
    else if (answer) statusRef.current?.focus()
  }, [step2, answer])

  async function ask(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setProblem(null)
    setAnswer(null)
    try {
      const sent = (await askCode(email, token ?? undefined)) === 'sent'
      setAnswer(sent ? CODE_SENT : CODE_NOT_SET_UP)
      setStep2(sent)
    } catch (err) {
      // Only the robot check or a failure: never anything about the email.
      setProblem(words(err))
    } finally {
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  async function enter(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('code') ?? '')
    setBusy(true)
    setProblem(null)
    try {
      await codeSignIn(email, code, token ?? undefined)
    } catch (err) {
      setProblem(words(err))
      if (codeRef.current) codeRef.current.value = ''
      codeRef.current?.focus()
    } finally {
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  function newCode() {
    setStep2(false)
    setAnswer(null)
    setProblem(null)
    emailRef.current?.focus()
  }

  const problemLine = problem && (
    <p id="code-problem" role="alert" className="font-semibold text-alert">
      {problem}
    </p>
  )

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={step2 ? enter : ask} aria-labelledby="code-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="code-title" className="font-display text-[28px] leading-8 font-bold">
          Sign in with a code
        </h1>
        <p ref={statusRef} role="status" tabIndex={-1} className="font-semibold outline-none empty:hidden">
          {answer}
        </p>
        <p className="text-ink-muted">{step2 ? 'Use the code from the newest email.' : "We'll email a code to your work email."}</p>
        <label className="grid gap-1">
          <span className="label">Work email</span>
          <input
            ref={emailRef}
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            maxLength={254}
            required
            autoFocus={!step2}
            readOnly={step2}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        {step2 && (
          <label className="grid gap-1">
            <span className="label">Code</span>
            <input
              ref={codeRef}
              name="code"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern={`[0-9]{${CODE_LENGTH}}`}
              maxLength={CODE_LENGTH}
              required
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? 'code-problem' : undefined}
              className="w-full font-mono text-2xl tracking-[0.3em]"
            />
          </label>
        )}
        <Captcha onToken={setToken} resetKey={tries} />
        {problemLine}
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          {step2 ? 'Sign in' : 'Email me a code'}
        </button>
      </form>
      <div className="flex flex-wrap gap-x-6">
        {step2 && (
          <button type="button" onClick={newCode} className={LINK_BTN}>
            Send a new code
          </button>
        )}
        <button type="button" onClick={onBack} className={LINK_BTN}>
          Back to sign in
        </button>
      </div>
    </section>
  )
}

const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomers', roles: ['groomer'] },
  { title: 'Mechanics', roles: ['mechanic'] },
  { title: 'Office', roles: ['sales', 'team_manager'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
  // Only there when the demo was opened with ?admin (see defaultBackend); a real or default demo list has no admin.
  { title: 'KP', roles: ['admin'] },
]

/** The demo's sign-in: tap your name (active staff from the demo store), or use the sign-in screen. */
function PickPerson({ onSignIn }: { onSignIn: () => void }) {
  const { signIn, signInList } = useApp()
  const [people, setPeople] = useState<SignInPerson[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let gone = false
    signInList().then(
      (list) => !gone && setPeople(list),
      (e: unknown) => !gone && setListError(words(e)),
    )
    return () => {
      gone = true
    }
  }, [signInList, attempt])

  if (listError) {
    return (
      <div role="alert" className="mx-auto max-w-sm space-y-3">
        <p className="font-semibold">Couldn't load the names. {listError}</p>
        <button
          type="button"
          className={BTN}
          onClick={() => {
            setListError(null)
            setAttempt((a) => a + 1)
          }}
        >
          Try again
        </button>
      </div>
    )
  }
  if (!people) return <p role="status" className="text-ink-muted">Loading names…</p>

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <PageHead title="Who's using Ottobay?" note="Pick yourself. You can switch person from your name menu at any time." />
      {GROUPS.filter((group) => people.some((s) => group.roles.includes(s.role))).map((group) => (
        <div key={group.title} className="space-y-2">
          <h2 className="label">{group.title}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {people.filter((s) => group.roles.includes(s.role)).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => void signIn(p.id)}
                  className="w-full rounded-md border border-line bg-surface p-4 text-left hover:border-ink"
                >
                  <span className="block font-display text-xl font-semibold">{p.name}</span>
                  <span className="text-sm text-ink-muted">{ROLE_NAME[p.role]}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <button type="button" onClick={onSignIn} className={LINK_BTN}>
        Sign in with email and password, or a PIN
      </button>
    </section>
  )
}
