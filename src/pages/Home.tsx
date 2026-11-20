import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { STAFF } from '../data/seed.ts'
import type { Role, Staff } from '../domain/types.ts'
import { useApp } from '../state.tsx'

/** Sign-in: tap your name, then (with real logins) enter your 6-digit PIN. The names come from the seed, so they show before anyone signs in. */
const GROUPS: { title: string; roles: Role[] }[] = [
  { title: 'Groomer', roles: ['groomer'] },
  { title: 'Office', roles: ['sales'] },
  { title: 'Managers', roles: ['gm', 'manager'] },
]

const ROLE_NAME: Record<Role, string> = { groomer: 'Groomer', sales: 'Sales', manager: 'Branch manager', gm: 'General manager' }

export default function Home() {
  const { me, authKind, signIn } = useApp()
  const [person, setPerson] = useState<Staff | null>(null)

  if (me) return <Navigate to={me.role === 'groomer' ? '/groomer' : '/office'} replace />
  if (person) return <PinForm person={person} onBack={() => setPerson(null)} />

  function pick(p: Staff) {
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
            {STAFF.filter((s) => group.roles.includes(s.role)).map((p) => (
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

function PinForm({ person, onBack }: { person: Staff; onBack: () => void }) {
  const { signIn } = useApp()
  const [wrong, setWrong] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const pin = String(new FormData(form).get('pin') ?? '')
    setBusy(true)
    try {
      await signIn(person.id, pin)
    } catch (err) {
      setWrong(err instanceof Error ? err.message : String(err))
      form.reset()
      form.querySelector('input')?.focus()
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} className="mx-auto max-w-sm space-y-4 rounded-md border border-line bg-surface p-4">
      <label className="grid gap-2">
        <span className="font-display text-[28px] leading-8 font-bold">Hi {person.name}. Enter your PIN.</span>
        <input
          name="pin"
          type="password"
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={wrong ? true : undefined}
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          required
          autoFocus
          aria-describedby={wrong ? 'pin-wrong' : undefined}
          className="font-mono text-2xl tracking-[0.3em]"
        />
      </label>
      {wrong && (
        <p id="pin-wrong" role="alert" className="font-semibold text-red-text">
          {wrong}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={BTN_MAIN}>
          Sign in
        </button>
        <button type="button" onClick={onBack} className={BTN}>
          Not {person.name}?
        </button>
      </div>
    </form>
  )
}
