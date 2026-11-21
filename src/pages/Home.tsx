import { useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { TOO_MANY_TRIES, WRONG_PIN, type SignInPerson } from '../data/backend.ts'
import type { Role } from '../domain/types.ts'
import { captchaOn } from '../lib/captcha.ts'
import { addFail, readFails, waitLeft, writeFails } from '../lib/pinTries.ts'
import { useApp } from '../state.tsx'

/**
 * Sign-in: tap your name, then (with real logins) enter your 6-digit PIN. The names are the active staff,
 * read before anyone signs in (sign_in_list: first names and roles only).
 */
const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomer', roles: ['groomer'] },
  { title: 'Office', roles: ['sales'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
]

const ROLE_NAME: Record<Role, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Branch manager', gm: 'General manager' }

export default function Home() {
  const { me, authKind, signIn, signInList } = useApp()
  const [person, setPerson] = useState<SignInPerson | null>(null)
  const [people, setPeople] = useState<SignInPerson[] | null>(null)
  const [listError, setListError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (me) return
    let gone = false
    signInList().then(
      (list) => !gone && setPeople(list),
      (e: unknown) => !gone && setListError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      gone = true
    }
  }, [me, signInList, attempt])

  if (me) return <Navigate to={me.role === 'groomer' ? '/groomer' : '/office'} replace />
  if (person) return <PinForm person={person} onBack={() => setPerson(null)} />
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

  function pick(p: SignInPerson) {
    if (authKind === 'pin') setPerson(p)
    else void signIn(p.id)
  }

  return (
    <section className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="font-display text-[28px] leading-8 font-bold">Who's using Groomers Bay?</h1>
        <p className="mt-1 text-ink-muted">
          {authKind === 'pin' ? 'Tap your name, then enter your PIN.' : 'Pick yourself. You can switch person from the header at any time.'}
        </p>
      </div>
      {GROUPS.map((group) => (
        <div key={group.title} className="space-y-2">
          <h2 className="label">{group.title}</h2>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {people.filter((s) => group.roles.includes(s.role)).map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => pick(p)}
                  className="w-full rounded-md border border-line bg-surface p-4 text-left hover:border-ink focus-visible:outline-2 focus-visible:outline-red"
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

function PinForm({ person, onBack }: { person: SignInPerson; onBack: () => void }) {
  const { signIn } = useApp()
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const [waiting, setWaiting] = useState(() => waitLeft(readFails(person.id), Date.now()) > 0)

  // After 5 wrong PINs the form waits a minute (lib/pinTries.ts), then opens again by itself.
  useEffect(() => {
    if (!waiting) return
    const left = waitLeft(readFails(person.id), Date.now())
    const timer = setTimeout(() => setWaiting(false), left)
    return () => clearTimeout(timer)
  }, [waiting, person.id])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const pin = String(new FormData(form).get('pin') ?? '')
    setBusy(true)
    try {
      await signIn(person.id, pin, token ?? undefined)
      writeFails(person.id, [])
    } catch (err) {
      const text = err instanceof Error ? err.message : String(err)
      if (text === WRONG_PIN) {
        const fails = addFail(readFails(person.id), Date.now())
        writeFails(person.id, fails)
        if (waitLeft(fails, Date.now()) > 0) setWaiting(true)
      }
      if (text === TOO_MANY_TRIES) setWaiting(true)
      setWrong(text)
      form.reset()
      form.querySelector('input')?.focus()
    } finally {
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  const message = waiting ? TOO_MANY_TRIES : wrong

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 rounded-md border border-line bg-surface p-4">
      <label className="grid gap-2">
        <span className="font-display text-[28px] leading-8 font-bold">Hi {person.name}. Enter your PIN.</span>
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={message ? true : undefined}
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          required
          autoFocus
          aria-describedby={message ? 'pin-wrong' : undefined}
          className="font-mono text-2xl tracking-[0.3em]"
        />
      </label>
      <Captcha onToken={setToken} resetKey={tries} />
      {message && (
        <p id="pin-wrong" role="alert" className="font-semibold text-red-text">
          {message}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || waiting || (captchaOn && !token)} className={BTN_MAIN}>
          Sign in
        </button>
        <button type="button" onClick={onBack} className={BTN}>
          Not {person.name}?
        </button>
      </div>
    </form>
  )
}
