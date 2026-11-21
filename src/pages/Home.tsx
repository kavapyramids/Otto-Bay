import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { USE_EMAIL, type SignInPerson } from '../data/backend.ts'
import type { Role } from '../domain/types.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../lib/pinLength.ts'
import { ROLE_NAME } from '../lib/status.ts'
import { useApp } from '../state.tsx'

/**
 * Sign-in. Real logins: no names before sign-in (Karlos, 22 Nov 2026), just the staff PIN, or a work email and PIN;
 * the pin-sign-in Edge Function finds the person. The demo has no PINs, so it keeps its pick-a-person screen.
 */
export default function Home() {
  const { me, authKind } = useApp()
  if (me) return <Navigate to={me.role === 'groomer' ? '/groomer' : '/office'} replace />
  return authKind === 'pin' ? <PinSignIn /> : <PickPerson />
}

const LINK_BTN = 'min-h-11 text-sm font-semibold text-ink-muted underline underline-offset-4 hover:text-ink'

function PinSignIn() {
  const { signIn } = useApp()
  // Not remembered between visits: PIN only is where everyone starts.
  const [withEmail, setWithEmail] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const pin = String(data.get('pin') ?? '')
    const email = withEmail ? String(data.get('email') ?? '') : null
    setBusy(true)
    try {
      await signIn(email, pin, token ?? undefined)
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err)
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
      className="font-mono text-2xl tracking-[0.3em]"
    />
  )

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={submit} aria-labelledby="sign-in-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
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
          <p id="sign-in-problem" role="alert" className="font-semibold text-red-text">
            {message}
          </p>
        )}
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          Sign in
        </button>
      </form>
      <button type="button" onClick={switchWay} className={LINK_BTN}>
        {withEmail ? 'Sign in with just your PIN' : 'Sign in with your work email instead'}
      </button>
    </section>
  )
}

const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomer', roles: ['groomer'] },
  { title: 'Office', roles: ['sales'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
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
      (e: unknown) => !gone && setListError(e instanceof Error ? e.message : String(e)),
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
  if (!people) return <p className="text-ink-muted">Loading names…</p>

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <PageHead title="Who's using Groomers Bay?" note="Pick yourself. You can switch person from your name menu at any time." />
      {GROUPS.map((group) => (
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
    </section>
  )
}
