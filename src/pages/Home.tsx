import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { CODE_LENGTH, CODE_NOT_SET_UP, CODE_SENT, LINK_SENT, RESET_NOT_SET_UP, USE_EMAIL, type SignInPerson } from '../data/backend.ts'
import type { Role } from '../domain/types.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../lib/pinLength.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { safeReturnPath } from '../lib/returnPath.ts'
import { words } from '../lib/words.ts'
import { SET_UP_DONE } from './SetUp.tsx'
import { useApp } from '../state.tsx'

/**
 * Sign-in. Real logins: no names before sign-in (Karlos, 22 Nov 2026), just the staff PIN, or a work email and PIN;
 * the pin-sign-in Edge Function finds the person. The demo has no PIN check, so it keeps its pick-a-person screen.
 * Both have a First time here? link to the setup screen (a person with a setup code chooses their PIN there).
 */
export default function Home() {
  const { me, authKind } = useApp()
  const { state } = useLocation() as { state: { from?: unknown; notice?: unknown } | null }
  // A signed-out link (like the ready email's) comes back here after sign-in, but only to a path inside the app.
  if (me) return <Navigate to={safeReturnPath(state?.from) ?? (me.role === 'groomer' ? '/yards' : '/office')} replace />
  // The setup screen sends a person back here with this one line; anything else in the state is ignored.
  const notice = state?.notice === SET_UP_DONE ? SET_UP_DONE : null
  return (
    <>
      {notice && (
        <p role="status" className="mx-auto mb-3 max-w-sm font-semibold">
          {notice}
        </p>
      )}
      {authKind === 'pin' ? <PinSignIn /> : <PickPerson />}
    </>
  )
}

/** The First time here? link. It carries where the person was going (state.from), so after setting up and signing in they land there. */
function SetUpLink() {
  const { state } = useLocation() as { state: { from?: unknown } | null }
  return (
    <Link to="/setup" state={{ from: state?.from }} className={LINK_A}>
      First time here?
    </Link>
  )
}

const LINK_BTN = 'min-h-11 text-sm font-semibold text-ink-muted underline underline-offset-4 hover:text-ink'
const LINK_A = `inline-flex items-center ${LINK_BTN}`

function PinSignIn() {
  const [view, setView] = useState<'sign-in' | 'forgot' | 'code'>('sign-in')
  // The work email typed on the sign-in form, carried into the code screen.
  const [email, setEmail] = useState('')
  const back = () => setView('sign-in')
  if (view === 'forgot') return <ForgotPin onBack={back} />
  if (view === 'code') return <EmailCode email={email} onBack={back} />
  const toCode = (typed: string) => {
    setEmail(typed)
    setView('code')
  }
  return <SignInForm onForgot={() => setView('forgot')} onCode={toCode} />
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

/** Forgot PIN: a work email and the robot check. The forgot-pin Edge Function emails a link if the email is known. */
function ForgotPin({ onBack }: { onBack: () => void }) {
  const { forgotPin } = useApp()
  const [answer, setAnswer] = useState<string | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const statusRef = useRef<HTMLParagraphElement>(null)
  // The result is read out by the always-there status line, and focus goes to it so it isn't lost when the form goes.
  useEffect(() => {
    if (answer) statusRef.current?.focus()
  }, [answer])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const email = String(new FormData(e.currentTarget).get('email') ?? '')
    setBusy(true)
    setProblem(null)
    try {
      setAnswer((await forgotPin(email, token ?? undefined)) === 'not_set_up' ? RESET_NOT_SET_UP : LINK_SENT)
    } catch (err) {
      // Only the robot check or a failure: never anything about the email.
      setProblem(words(err))
    } finally {
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={submit} aria-labelledby="forgot-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="forgot-title" className="font-display text-[28px] leading-8 font-bold">
          Forgot your PIN?
        </h1>
        <p ref={statusRef} role="status" tabIndex={-1} className="font-semibold outline-none empty:hidden">
          {answer}
        </p>
        {!answer && (
          <>
            <p className="text-ink-muted">We'll email a link to choose a new PIN.</p>
            <label className="grid gap-1">
              <span className="label">Work email</span>
              <input name="email" type="email" inputMode="email" autoComplete="username" maxLength={254} required autoFocus />
            </label>
            <Captcha onToken={setToken} resetKey={tries} />
            {problem && (
              <p role="alert" className="font-semibold text-alert">
                {problem}
              </p>
            )}
            <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
              Send
            </button>
          </>
        )}
      </form>
      <button type="button" onClick={onBack} className={LINK_BTN}>
        Back to sign in
      </button>
    </section>
  )
}

function SignInForm({ onForgot, onCode }: { onForgot: () => void; onCode: (email: string) => void }) {
  const { signIn } = useApp()
  // Not remembered between visits: PIN only is where everyone starts.
  const [withEmail, setWithEmail] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const formRef = useRef<HTMLFormElement>(null)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const pin = String(data.get('pin') ?? '')
    const email = withEmail ? String(data.get('email') ?? '') : null
    setBusy(true)
    setMessage(null)
    try {
      await signIn(email, pin, token ?? undefined)
    } catch (err) {
      const text = words(err)
      setMessage(text)
      // PIN-only sign-in is closed for now: switch to work email and PIN, which stays open.
      if (text === USE_EMAIL) return setWithEmail(true)
      // Keep the email; clear the PIN for the next try.
      const pinField = form.elements.namedItem('pin') as HTMLInputElement
      pinField.value = ''
      pinField.focus()
    } finally {
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  function switchWay() {
    setWithEmail((w) => !w)
    setMessage(null)
  }

  const pinField = (
    <input
      id="pin"
      name="pin"
      type="password"
      inputMode="numeric"
      autoComplete="current-password"
      pattern={`[0-9]{${SIGN_IN_PIN_MIN},${PIN_LENGTH}}`}
      minLength={SIGN_IN_PIN_MIN}
      maxLength={PIN_LENGTH}
      required
      autoFocus={!withEmail}
      aria-labelledby={withEmail ? 'pin-label' : 'sign-in-title'}
      aria-invalid={message ? true : undefined}
      aria-describedby={message ? 'sign-in-problem' : undefined}
      className="w-full font-mono text-2xl tracking-[0.3em]"
    />
  )

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form ref={formRef} onSubmit={submit} aria-labelledby="sign-in-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="sign-in-title" className="font-display text-[28px] leading-8 font-bold">
          {withEmail ? 'Sign in with your work email' : 'Please enter your staff PIN'}
        </h1>
        {withEmail ? (
          <>
            <label className="grid gap-1">
              <span className="label">Work email</span>
              <input name="email" type="email" inputMode="email" autoComplete="username" maxLength={254} required autoFocus />
            </label>
            <div className="grid gap-1">
              <label id="pin-label" htmlFor="pin" className="label">
                PIN
              </label>
              {pinField}
            </div>
          </>
        ) : (
          pinField
        )}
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
        <button type="button" onClick={switchWay} className={LINK_BTN}>
          {withEmail ? 'Sign in with just your PIN' : 'Sign in with your work email instead'}
        </button>
        {withEmail && (
          <button
            type="button"
            onClick={() => onCode(String(new FormData(formRef.current ?? undefined).get('email') ?? ''))}
            className={LINK_BTN}
          >
            Email me a code instead
          </button>
        )}
        <button type="button" onClick={onForgot} className={LINK_BTN}>
          Forgot your PIN?
        </button>
        <SetUpLink />
      </div>
    </section>
  )
}

const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomer', roles: ['groomer'] },
  { title: 'Office', roles: ['sales'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
  // Only there when the demo was opened with ?admin (see defaultBackend); a real or default demo list has no admin.
  { title: 'KP', roles: ['admin'] },
]

/** The demo's sign-in: tap your name (active staff from the demo store). */
function PickPerson() {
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
      <SetUpLink />
    </section>
  )
}
