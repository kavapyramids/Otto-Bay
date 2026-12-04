import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Captcha } from '../components/Captcha.tsx'
import { NewPinFields } from '../components/NewPinFields.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { BTN_MAIN } from '../components/TaskCard.tsx'
import { PasswordSavedPinNot, WRONG_PASSWORD_SIGN_IN } from '../data/backend.ts'
import { newPasswordProblem, newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH } from '../lib/pinLength.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { PASSWORD_MIN } from '../../supabase/functions/_shared/password.ts'
import { TEMP_USED_UP } from '../../supabase/functions/pin-sign-in/logic.ts'

/** Refusals that end the first-time step: the temporary password can't be used again, or the password is already saved. */
const BACK_TO_SIGN_IN = new Set([TEMP_USED_UP, WRONG_PASSWORD_SIGN_IN])

interface FirstTimeProps {
  /** The work email and temporary password that were just accepted. Memory only; gone when this view closes. */
  email: string
  temporary: string
  /** Back to the sign-in form, with a line to show there (or null). */
  onBack: (notice: string | null) => void
}

/**
 * The first-time step (Phase 27): after the right temporary password, the person chooses their own password and, if they
 * like, a PIN. On success they are signed in. Not a route: the sign-in screen shows it, so the temporary password never
 * leaves memory. Every refusal's words come from the server; the same rules are checked here first.
 */
export default function FirstTime({ email, temporary, onBack }: FirstTimeProps) {
  const { firstTimeStep } = useApp()
  const [skipPin, setSkipPin] = useState(false)
  // An object, so the same words twice in a row still count as a new problem: read out and focused again.
  const [problem, setProblem] = useState<{ text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [captcha, setCaptcha] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const problemRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (problem) problemRef.current?.focus()
  }, [problem])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const [password, again, newPin, pinAgain] = ['password', 'password-again', 'new', 'again'].map((n) => String(data.get(n) ?? ''))
    const rule = newPasswordProblem(password, again, { email, temporary }) ?? (skipPin ? null : newPinProblem(newPin, pinAgain, ''))
    setProblem(rule ? { text: rule } : null)
    if (rule) return
    setBusy(true)
    try {
      await firstTimeStep(email, temporary, password, skipPin ? null : newPin, captcha ?? undefined)
      // Signed in: the sign-in screen moves on by itself.
    } catch (err) {
      const text = words(err)
      if (err instanceof PasswordSavedPinNot || BACK_TO_SIGN_IN.has(text)) return onBack(text)
      setProblem({ text })
      form.reset()
      setTries((n) => n + 1)
    } finally {
      setBusy(false)
    }
  }

  const describedBy = problem ? 'first-time-problem' : undefined
  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={submit} aria-labelledby="first-time-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="first-time-title" className="font-display text-[28px] leading-8 font-bold">
          Welcome to Ottobay
        </h1>
        <p>Choose your own password. You can also pick a PIN for quicker sign-in, or set it up later in Profile.</p>
        <p id="password-rules" className="text-sm text-ink-muted">
          Your password needs at least {PASSWORD_MIN} characters. It can't be only numbers, your work email, or a fruit and numbers like your first-time password.
        </p>
        <PasswordField name="password" label="New password" autoComplete="new-password" autoFocus describedBy={`password-rules${describedBy ? ` ${describedBy}` : ''}`} />
        <PasswordField name="password-again" label="New password again" autoComplete="new-password" describedBy={describedBy} />
        <fieldset className="space-y-3">
          <legend className="font-semibold">PIN (optional)</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={skipPin} onChange={(e) => setSkipPin(e.target.checked)} className="size-5" />
            <span>Skip the PIN for now</span>
          </label>
          {!skipPin && (
            <>
              <NewPinFields describedBy={describedBy} />
              <p className="text-sm text-ink-muted">{PIN_LENGTH} numbers that nobody else uses.</p>
            </>
          )}
        </fieldset>
        <p className="text-sm text-ink-muted">Next time, sign in with your email and password, or with your PIN.</p>
        <Captcha onToken={setCaptcha} resetKey={tries} />
        <p id="first-time-problem" ref={problemRef} role="status" tabIndex={-1} className="font-semibold text-alert outline-none empty:hidden">
          {problem?.text}
        </p>
        <button type="submit" disabled={busy || (captchaOn && !captcha)} className={BTN_MAIN}>
          {busy ? 'Saving…' : 'Save and sign in'}
        </button>
      </form>
      <button
        type="button"
        onClick={() => onBack(null)}
        className="min-h-11 text-sm font-semibold text-ink-muted underline underline-offset-4 hover:text-ink"
      >
        Back to sign in
      </button>
    </section>
  )
}
