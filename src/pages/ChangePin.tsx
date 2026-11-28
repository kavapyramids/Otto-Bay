import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Captcha } from '../components/Captcha.tsx'
import { BTN_MAIN } from '../components/TaskCard.tsx'
import { newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH, SIGN_IN_PIN_MIN } from '../lib/pinLength.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'

const PIN_FIELDS = [
  { name: 'old', label: 'Your PIN now' },
  { name: 'new', label: 'New PIN' },
  { name: 'again', label: 'New PIN again' },
] as const

/** The Change PIN form on the Profile page. Anyone with a real login changes their own PIN (Phase 7): the old one first, then the new one twice. */
export default function ChangePin() {
  const { changePin } = useApp()
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const messageRef = useRef<HTMLParagraphElement>(null)
  // The status line is always on the page, so a screen reader hears what lands in it; a failed try also puts focus on it.
  useEffect(() => {
    if (message && !message.ok) messageRef.current?.focus()
  }, [message])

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
      setMessage({ ok: false, text: words(err) })
    } finally {
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} aria-labelledby="change-pin-title" className="space-y-4">
      {PIN_FIELDS.map((f) => {
        // The PIN they have now may still be an old 6-number one; a new PIN is always PIN_LENGTH numbers.
        const min = f.name === 'old' ? SIGN_IN_PIN_MIN : PIN_LENGTH
        return (
        <label key={f.name} className="grid gap-1">
          <span className="label">{f.label}</span>
          <input
            name={f.name}
            type="password"
            inputMode="numeric"
            autoComplete={f.name === 'old' ? 'current-password' : 'new-password'}
            pattern={`[0-9]{${min},${PIN_LENGTH}}`}
            minLength={min}
            maxLength={PIN_LENGTH}
            required
            className="w-full font-mono text-2xl tracking-[0.3em]"
          />
        </label>
        )
      })}
      <Captcha onToken={setToken} resetKey={tries} />
      <p ref={messageRef} role="status" tabIndex={-1} className={`font-semibold outline-none empty:hidden ${message?.ok ? 'text-free' : 'text-alert'}`}>
        {message?.text}
      </p>
      <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
        Change PIN
      </button>
    </form>
  )
}
