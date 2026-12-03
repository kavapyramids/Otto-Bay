import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Captcha } from '../components/Captcha.tsx'
import { BTN_MAIN } from '../components/TaskCard.tsx'
import { newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH } from '../lib/pinLength.ts'
import { formatSetupCode } from '../lib/setupCode.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { readSetupCode } from '../../supabase/functions/_shared/guard.ts'
import { SETUP_WRONG } from '../../supabase/functions/forgot-pin/logic.ts'

/** What the sign-in screen says once a PIN is set (the person signs in by hand: that proves the PIN). */
export const SET_UP_DONE = 'PIN set. Sign in with it now.'

/**
 * "First time here?" (/setup): the setup code Tracy or RJ gave, then the person's own PIN twice. Works signed out, like the
 * Forgot PIN page, and doesn't sign anyone in. Every refusal's words come from the server; the code's shape is checked
 * here only so a typo doesn't use up a robot check, with the same words.
 */
export default function SetUp() {
  const { store } = useApp()
  const navigate = useNavigate()
  const [code, setCode] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const problemRef = useRef<HTMLParagraphElement>(null)
  // The problem line is always on the page, so a screen reader hears what lands in it; a failed try also puts focus on it.
  useEffect(() => {
    if (problem) problemRef.current?.focus()
  }, [problem])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const [newPin, again] = ['new', 'again'].map((n) => String(data.get(n) ?? ''))
    // No PIN now to compare with: '' never matches an 8-number PIN.
    const rule = readSetupCode(code) ? newPinProblem(newPin, again, '') : SETUP_WRONG
    setProblem(rule)
    if (rule) return
    setBusy(true)
    try {
      await store.setUp(code, newPin, captcha ?? undefined)
      navigate('/', { replace: true, state: { notice: SET_UP_DONE } })
    } catch (err) {
      setProblem(words(err))
      // The code stays for another try (a taken or weak PIN); the PINs go.
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={submit} aria-labelledby="set-up-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="set-up-title" className="font-display text-[28px] leading-8 font-bold">
          First time here?
        </h1>
        <p className="text-ink-muted">Type the setup code Tracy or RJ gave you, then choose your own PIN.</p>
        <label className="grid gap-1">
          <span className="label">Setup code</span>
          <input
            name="code"
            type="text"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            maxLength={12}
            required
            autoFocus
            value={code}
            onChange={(e) => setCode(formatSetupCode(e.target.value))}
            aria-describedby={problem ? 'set-up-problem' : undefined}
            className="w-full font-mono text-2xl tracking-[0.15em]"
          />
        </label>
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
              aria-describedby={problem ? 'set-up-problem' : undefined}
              className="w-full font-mono text-2xl tracking-[0.3em]"
            />
          </label>
        ))}
        <p className="text-sm text-ink-muted">{PIN_LENGTH} numbers that nobody else uses.</p>
        <Captcha onToken={setCaptcha} resetKey={tries} />
        <p id="set-up-problem" ref={problemRef} role="status" tabIndex={-1} className="font-semibold text-alert outline-none empty:hidden">
          {problem}
        </p>
        <button type="submit" disabled={busy || (captchaOn && !captcha)} className={BTN_MAIN}>
          Set my PIN
        </button>
      </form>
      <Link to="/" className="inline-flex min-h-11 items-center text-sm font-semibold text-ink-muted underline underline-offset-4 hover:text-ink">
        Back to sign in
      </Link>
    </section>
  )
}
