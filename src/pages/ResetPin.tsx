import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import { BTN_MAIN } from '../components/TaskCard.tsx'
import { NOT_IN_DEMO } from '../data/backend.ts'
import { newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH } from '../lib/pinLength.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { LINK_DONE } from '../../supabase/functions/forgot-pin/logic.ts'

const TITLE = 'Choose a new PIN'
const SIGN_IN = 'font-semibold underline underline-offset-4'

/**
 * The Forgot PIN link (/reset-pin#<token>): the new PIN twice. The token comes from the fragment, which is cleared
 * from the address bar straight away. It does not sign the person in.
 */
export default function ResetPin() {
  const { authKind, resetPin } = useApp()
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [done, setDone] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const problemRef = useRef<HTMLParagraphElement>(null)
  // The problem line is always on the page, so a screen reader hears what lands in it; a failed try also puts focus on it.
  useEffect(() => {
    if (problem) problemRef.current?.focus()
  }, [problem])

  useEffect(() => {
    // Out of the address bar and this history entry, so the link isn't left on screen or in the back button.
    if (window.location.hash) navigate('/reset-pin', { replace: true })
  }, [navigate])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const [newPin, again] = ['new', 'again'].map((n) => String(data.get(n) ?? ''))
    // No PIN now to compare with: '' never matches an 8-number PIN.
    const shape = newPinProblem(newPin, again, '')
    setProblem(null)
    if (shape) return setProblem(shape)
    setBusy(true)
    try {
      await resetPin(token, newPin, captcha ?? undefined)
      setDone(true)
    } catch (err) {
      setProblem(words(err))
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  const page = (body: ReactNode) => (
    <section aria-labelledby="reset-title" className="mx-auto max-w-sm space-y-4 rounded-md border border-line bg-surface p-4">
      <h1 id="reset-title" className="font-display text-[28px] leading-8 font-bold">
        {TITLE}
      </h1>
      {body}
    </section>
  )

  if (authKind === 'pick') return page(<p>{NOT_IN_DEMO}</p>)
  if (done) {
    return page(
      <p role="status" className="font-semibold">
        Your PIN is changed.{' '}
        <Link to="/" className={SIGN_IN}>
          Sign in
        </Link>
      </p>,
    )
  }
  if (!token) {
    return page(
      <p>
        {LINK_DONE}{' '}
        <Link to="/" className={SIGN_IN}>
          Back to sign in
        </Link>
      </p>,
    )
  }
  return page(
    <form onSubmit={submit} className="space-y-4">
      {[
        { name: 'new', label: 'New PIN' },
        { name: 'again', label: 'New PIN again' },
      ].map((f) => (
        <label key={f.name} className="grid gap-1">
          <span className="label">{f.label}</span>
          <input
            name={f.name}
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            pattern={`[0-9]{${PIN_LENGTH}}`}
            minLength={PIN_LENGTH}
            maxLength={PIN_LENGTH}
            required
            autoFocus={f.name === 'new'}
            className="w-full font-mono text-2xl tracking-[0.3em]"
          />
        </label>
      ))}
      <p className="text-sm text-ink-muted">{PIN_LENGTH} numbers that nobody else uses.</p>
      <Captcha onToken={setCaptcha} resetKey={tries} />
      <p ref={problemRef} role="status" tabIndex={-1} className="font-semibold text-alert outline-none empty:hidden">
        {problem}
      </p>
      <button type="submit" disabled={busy || (captchaOn && !captcha)} className={BTN_MAIN}>
        Change PIN
      </button>
    </form>,
  )
}
