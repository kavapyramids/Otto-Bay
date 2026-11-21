import { useState, type FormEvent } from 'react'
import { Link, Navigate } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { useApp } from '../state.tsx'

const PIN_FIELDS = [
  { name: 'old', label: 'Your PIN now' },
  { name: 'new', label: 'New PIN' },
  { name: 'again', label: 'New PIN again' },
] as const

/** Anyone with a real login changes their own PIN (Phase 7): the old one first, then the new one twice. */
export default function ChangePin() {
  const { authKind, changePin } = useApp()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  // The demo has no PINs.
  if (authKind !== 'pin') return <Navigate to="/" replace />

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const [oldPin, newPin, again] = PIN_FIELDS.map((f) => String(data.get(f.name) ?? ''))
    const problem = newPinProblem(newPin, again, oldPin)
    if (problem) return setMessage({ ok: false, text: problem })
    setBusy(true)
    try {
      await changePin(oldPin, newPin, token ?? undefined)
      setMessage({ ok: true, text: 'Your PIN is changed.' })
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : String(err) })
    } finally {
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-sm space-y-6">
    <PageHead title="Change your PIN" note="Six digits. You use it each time you sign in." />
    <form onSubmit={submit} className="space-y-4 rounded-md border border-line bg-surface p-4">
      {PIN_FIELDS.map((f) => (
        <label key={f.name} className="grid gap-1">
          <span className="label">{f.label}</span>
          <input
            name={f.name}
            type="password"
            inputMode="numeric"
            autoComplete={f.name === 'old' ? 'current-password' : 'new-password'}
            pattern="[0-9]{6}"
            minLength={6}
            maxLength={6}
            required
            className="font-mono text-2xl tracking-[0.3em]"
          />
        </label>
      ))}
      <Captcha onToken={setToken} resetKey={tries} />
      {message && (
        <p role={message.ok ? 'status' : 'alert'} className={`font-semibold ${message.ok ? 'text-free' : 'text-red-text'}`}>
          {message.text}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          Change PIN
        </button>
        <Link to="/" className={`${BTN} inline-flex min-h-11 items-center`}>
          Back
        </Link>
      </div>
    </form>
    </div>
  )
}
