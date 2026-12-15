import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Captcha } from '../components/Captcha.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { BTN_MAIN, BTN_QUIET } from '../components/buttons.ts'
import { CODE_LENGTH, CODE_NOT_SET_UP, CODE_SENT } from '../data/backend.ts'
import { DEMO_EMAIL_CODE } from '../data/demoLogins.ts'
import { newPasswordProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { PASSWORD_RULES } from '../../supabase/functions/_shared/password.ts'

const LINK_BTN = `${BTN_QUIET} text-sm`

/** The line shown once at the top of the first screen after a reset signs the person in. */
export const PASSWORD_SAVED = "Password saved. You've been signed out everywhere else."

interface Props {
  /** The work email typed on the sign-in form, if any. */
  email: string
  onBack: () => void
  /** Called with the words to show on the first screen, just before the reset signs the person in; null if it didn't. */
  onSaved: (line: string | null) => void
}

/**
 * Forgot your password? (Phase 34). Step 1 asks for the work email and emails an 8-number code (the same answer for every
 * email); step 2 takes the code and a new password twice. Saving signs the person in, keeps their PIN and ends every other
 * device. The robot check and the code's words work as they do on "Email me a code instead".
 */
export default function ForgotPassword({ email: first, onBack, onSaved }: Props) {
  const { askResetCode, resetPassword, authKind } = useApp()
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
      const sent = (await askResetCode(email, token ?? undefined)) === 'sent'
      // The demo sends no email, so its screen says which code to type.
      setAnswer(sent ? (authKind === 'pick' ? `${CODE_SENT} This is the demo, so no email goes out. Your code is ${DEMO_EMAIL_CODE}.` : CODE_SENT) : CODE_NOT_SET_UP)
      setStep2(sent)
    } catch (err) {
      // Only the robot check or a failure: never anything about the email.
      setProblem(words(err))
    } finally {
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    const code = String(data.get('code') ?? '')
    const rule = newPasswordProblem(String(data.get('password') ?? ''), String(data.get('password-again') ?? ''), { email })
    if (rule) return setProblem(rule)
    setBusy(true)
    setProblem(null)
    // Signing in unmounts this screen before the call returns, so the line to show is handed up first.
    onSaved(PASSWORD_SAVED)
    try {
      await resetPassword(email, code, String(data.get('password') ?? ''), token ?? undefined)
    } catch (err) {
      onSaved(null)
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

  return (
    <section className="mx-auto max-w-sm space-y-2">
      <form onSubmit={step2 ? save : ask} aria-labelledby="forgot-title" className="space-y-4 rounded-md border border-line bg-surface p-4">
        <h1 id="forgot-title" className="font-display text-[28px] leading-8 font-bold">
          {step2 ? 'Check your email' : 'Reset your password'}
        </h1>
        <p ref={statusRef} role="status" tabIndex={-1} className="font-semibold outline-none empty:hidden">
          {answer}
        </p>
        {!step2 && <p className="text-ink-muted">We'll email a code to your work email. No work email? Sign in with your PIN and add it in Profile, or ask your manager.</p>}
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
          <>
            <label className="grid gap-1">
              <span className="label">Code</span>
              <input
                ref={codeRef}
                name="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder={`${CODE_LENGTH} numbers`}
                pattern={`[0-9]{${CODE_LENGTH}}`}
                maxLength={CODE_LENGTH}
                required
                aria-invalid={problem ? true : undefined}
                aria-describedby={problem ? 'forgot-problem' : undefined}
                className="w-full font-mono text-2xl tracking-[0.3em] placeholder:font-sans placeholder:text-base placeholder:tracking-normal"
              />
            </label>
            <p id="forgot-rules" className="text-sm text-ink-muted">
              {PASSWORD_RULES}
            </p>
            <PasswordField name="password" label="New password" autoComplete="new-password" describedBy="forgot-rules" />
            <PasswordField name="password-again" label="New password again" autoComplete="new-password" />
          </>
        )}
        <Captcha onToken={setToken} resetKey={tries} />
        {problem && (
          <p id="forgot-problem" role="alert" className="font-semibold text-alert">
            {problem}
          </p>
        )}
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          {step2 ? 'Save and sign in' : 'Email me a code'}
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
