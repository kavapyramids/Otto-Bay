import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Captcha } from '../../components/Captcha.tsx'
import Drawer from '../../components/Drawer.tsx'
import { PasswordField } from '../../components/PasswordField.tsx'
import { BTN, BTN_MAIN } from '../../components/buttons.ts'
import { CODE_LENGTH, CODE_MINUTES } from '../../data/backend.ts'
import { captchaOn } from '../../lib/captcha.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'
import Section from './Section.tsx'

const HELP = "Use a mailbox only you read. For 24 hours a new email can't be used to reset your password."

interface Props {
  /** The work email now, or null for none. Undefined while it loads. */
  email: string | null | undefined
  /** Whether they have a password of their own: undefined while that loads. Changing the email needs it. */
  hasPassword: boolean | undefined
  /** The new work email once the code was right. */
  onSaved: (email: string) => void
}

/**
 * The Your email card on Profile (Phase 34): the work email, with Change email (or Add email). The sheet asks for the new
 * address and their password, then an 8-number code sent to the new address. The admin has no work email and no card.
 */
export default function YourEmail({ email, hasPassword, onSaved }: Props) {
  const [open, setOpen] = useState(false)
  const [saved, setSaved] = useState(false)
  const opener = useRef<HTMLButtonElement>(null)
  const mono = 'font-mono font-semibold break-all'
  return (
    <Section id="your-email" title="Your email">
      <p role="status" className="font-semibold text-free empty:hidden">
        {saved ? 'Email saved. Other devices are signed out.' : null}
      </p>
      {email === undefined || hasPassword === undefined ? (
        <p className="text-ink-muted">…</p>
      ) : (
        <>
          {email ? <p className={mono}>{email}</p> : <p className="text-ink-muted">No work email yet</p>}
          {hasPassword ? (
            <div>
              <button ref={opener} type="button" onClick={() => setOpen(true)} className={email ? BTN : BTN_MAIN}>
                {email ? 'Change email' : 'Add email'}
              </button>
            </div>
          ) : (
            <p className="text-ink-muted">
              To change your email, <a href="#change-password" className="font-semibold text-brand-text underline underline-offset-3">Set a password first</a>. It sits under Change password.
            </p>
          )}
          <p className="text-sm text-ink-muted">{HELP}</p>
        </>
      )}
      {open && (
        <Drawer
          labelledBy="your-email-sheet-title"
          onClose={() => {
            setOpen(false)
            opener.current?.focus()
          }}
        >
          <EmailSheet
            adding={!email}
            onSaved={(next) => {
              setSaved(true)
              onSaved(next)
              setOpen(false)
            }}
          />
        </Drawer>
      )}
    </Section>
  )
}

/** The sheet's two steps: the new address with their password, then the code that was sent to it. */
function EmailSheet({ adding, onSaved }: { adding: boolean; onSaved: (email: string) => void }) {
  const { emailChangeSend, emailChangeConfirm } = useApp()
  const [sent, setSent] = useState<string | null>(null)
  const [address, setAddress] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [token, setToken] = useState<string | null>(null)
  const [tries, setTries] = useState(0)
  const codeRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (sent) codeRef.current?.focus()
  }, [sent])

  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = e.currentTarget
    const password = String(new FormData(form).get('password') ?? '')
    setBusy(true)
    setProblem(null)
    try {
      setSent(await emailChangeSend(address, password, token ?? undefined))
    } catch (err) {
      setProblem(words(err))
    } finally {
      form.reset()
      // A robot-check token works once: each try gets a fresh check.
      setTries((n) => n + 1)
      setBusy(false)
    }
  }

  async function confirm(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const code = String(new FormData(e.currentTarget).get('code') ?? '')
    setBusy(true)
    setProblem(null)
    try {
      onSaved(await emailChangeConfirm(code))
    } catch (err) {
      setProblem(words(err))
      if (codeRef.current) codeRef.current.value = ''
      codeRef.current?.focus()
      setBusy(false)
    }
  }

  const title = (
    <h2 id="your-email-sheet-title" data-autofocus tabIndex={-1} className="font-display text-[28px] leading-8 font-bold outline-none">
      {adding ? 'Add email' : 'Change email'}
    </h2>
  )
  const problemLine = problem && (
    <p id="your-email-problem" role="alert" className="font-semibold text-alert">
      {problem}
    </p>
  )

  if (sent)
    return (
      <form onSubmit={confirm} aria-labelledby="your-email-sheet-title" className="space-y-4">
        {title}
        <p role="status" className="font-semibold">
          {sent} It lasts {CODE_MINUTES} minutes.
        </p>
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
            aria-describedby={problem ? 'your-email-problem' : undefined}
            className="w-full font-mono text-2xl tracking-[0.3em] placeholder:font-sans placeholder:text-base placeholder:tracking-normal"
          />
        </label>
        {problemLine}
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy} className={BTN_MAIN}>
            Confirm
          </button>
          <button
            type="button"
            className={BTN}
            onClick={() => {
              setSent(null)
              setProblem(null)
            }}
          >
            Send a new code
          </button>
        </div>
      </form>
    )

  return (
    <form onSubmit={send} aria-labelledby="your-email-sheet-title" className="space-y-4">
      {title}
      <label className="grid gap-1">
        <span className="label">New work email</span>
        <input name="email" type="email" inputMode="email" autoComplete="off" maxLength={254} required value={address} onChange={(e) => setAddress(e.target.value)} />
      </label>
      <PasswordField name="password" label="Your password" autoComplete="current-password" invalid={!!problem} describedBy={problem ? 'your-email-problem' : undefined} />
      <p className="text-sm text-ink-muted">We'll send an {CODE_LENGTH}-number code to the new address.</p>
      <Captcha onToken={setToken} resetKey={tries} />
      {problemLine}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || (captchaOn && !token)} className={BTN_MAIN}>
          Send code
        </button>
        <button type="button" className={BTN} onClick={(e) => e.currentTarget.closest('dialog')?.close()}>
          Cancel
        </button>
      </div>
    </form>
  )
}
