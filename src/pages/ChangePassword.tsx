import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Captcha } from '../components/Captcha.tsx'
import { NewPinFields } from '../components/NewPinFields.tsx'
import { PasswordField } from '../components/PasswordField.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { newPasswordProblem, newPinProblem } from '../domain/permissions.ts'
import { captchaOn } from '../lib/captcha.ts'
import { PIN_LENGTH } from '../lib/pinLength.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { PASSWORD_RULES } from '../../supabase/functions/_shared/password.ts'

/**
 * A Profile form's shared parts: the status line (read out, and focused after a refusal), the robot check, and one try at
 * a time. `run` gets the form's values; its words show on success. Every box is cleared after each try.
 */
function useProfileForm(run: (data: FormData, captchaToken: string | undefined) => Promise<string>, check: (data: FormData) => string | null) {
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const messageRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (message && !message.ok) messageRef.current?.focus()
  }, [message])

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const data = new FormData(form)
    const problem = check(data)
    if (problem) return setMessage({ ok: false, text: problem })
    setBusy(true)
    try {
      setMessage({ ok: true, text: await run(data, token ?? undefined) })
    } catch (err) {
      setMessage({ ok: false, text: words(err) })
    } finally {
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  const status = (
    <p ref={messageRef} role="status" tabIndex={-1} className={`font-semibold outline-none empty:hidden ${message?.ok ? 'text-free' : 'text-alert'}`}>
      {message?.text}
    </p>
  )
  const captcha = <Captcha onToken={setToken} resetKey={tries} />
  return { submit, status, captcha, disabled: busy || (captchaOn && !token) }
}

const field = (data: FormData, name: string) => String(data.get(name) ?? '')

/** Change password on Profile (Phase 27): the current password, then the new one twice. This session stays signed in. */
export default function ChangePassword({ email }: { email: string | null }) {
  const { changePassword } = useApp()
  const form = useProfileForm(
    async (data, captchaToken) => {
      await changePassword(field(data, 'current'), field(data, 'password'), captchaToken)
      return 'Your password is changed.'
    },
    (data) => newPasswordProblem(field(data, 'password'), field(data, 'password-again'), { email }),
  )
  return (
    <form onSubmit={form.submit} className="space-y-4">
      <PasswordField name="current" label="Your password now" autoComplete="current-password" />
      <p id="change-password-rules" className="text-sm text-ink-muted">
        {PASSWORD_RULES}
      </p>
      <PasswordField name="password" label="New password" autoComplete="new-password" describedBy="change-password-rules" />
      <PasswordField name="password-again" label="New password again" autoComplete="new-password" />
      {form.captcha}
      {form.status}
      <button type="submit" disabled={form.disabled} className={BTN_MAIN}>
        Change password
      </button>
    </form>
  )
}

/**
 * Set a PIN or Change PIN on Profile (Phase 27): the password proves who they are, then the new PIN twice. Every other
 * session they have ends; this one gets a fresh one. `onDone` refreshes the card's title.
 */
export function PinWithPassword({ hasPin, onDone }: { hasPin: boolean; onDone: () => void }) {
  const { setPinWithPassword } = useApp()
  const form = useProfileForm(
    async (data, captchaToken) => {
      await setPinWithPassword(field(data, 'password'), field(data, 'new'), captchaToken)
      onDone()
      return hasPin ? 'Your PIN is changed.' : 'Your PIN is set.'
    },
    (data) => newPinProblem(field(data, 'new'), field(data, 'again'), ''),
  )
  return (
    <form onSubmit={form.submit} className="space-y-4">
      {!hasPin && <p className="text-ink-muted">Add a PIN for quicker sign-in.</p>}
      <PasswordField name="password" label="Your password" autoComplete="current-password" />
      <NewPinFields />
      <p className="text-sm text-ink-muted">{PIN_LENGTH} numbers that nobody else uses.</p>
      {form.captcha}
      {form.status}
      <button type="submit" disabled={form.disabled} className={BTN_MAIN}>
        {hasPin ? 'Change PIN' : 'Set PIN'}
      </button>
    </form>
  )
}

/**
 * Remove my PIN on Profile (review fix B3): behind a button, then the password proves who they are. Every other session
 * they have ends; this one stays. `onDone` gets the words to show, since this form goes once the PIN has.
 */
export function RemoveMyPin({ onDone }: { onDone: (words: string) => void }) {
  const { removeMyPin } = useApp()
  const [open, setOpen] = useState(false)
  const form = useProfileForm(
    async (data, captchaToken) => {
      await removeMyPin(field(data, 'password'), captchaToken)
      onDone('Your PIN is removed. Sign in with your work email and password, or set a new PIN above.')
      return ''
    },
    () => null,
  )
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className={BTN}>
        Remove my PIN
      </button>
    )
  return (
    <form onSubmit={form.submit} aria-labelledby="remove-my-pin-title" className="space-y-4 border-t border-line pt-4">
      <h3 id="remove-my-pin-title" className="font-semibold">
        Remove your PIN?
      </h3>
      <p className="text-ink-muted">You'll sign in with your work email and password until you set a new PIN. Your other devices are signed out.</p>
      <PasswordField name="password" label="Your password" autoComplete="current-password" autoFocus />
      {form.captcha}
      {form.status}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={form.disabled} className={BTN_MAIN}>
          Remove PIN
        </button>
        <button type="button" onClick={() => setOpen(false)} className={BTN}>
          Keep my PIN
        </button>
      </div>
    </form>
  )
}
