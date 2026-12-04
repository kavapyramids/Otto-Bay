import { useEffect, useId, useRef, useState, type RefObject } from 'react'
import { BTN } from './TaskCard.tsx'

interface PasswordFieldProps {
  name: string
  label: string
  /** current-password to sign in or to prove who you are; new-password for one being chosen. */
  autoComplete: 'current-password' | 'new-password'
  describedBy?: string
  invalid?: boolean
  autoFocus?: boolean
  inputRef?: RefObject<HTMLInputElement | null>
}

/**
 * A labelled password box with a Show / Hide button, so a long password can be checked before it is sent. It goes back
 * to hidden when its form is reset (after each try), so a shown password isn't left on screen.
 */
export function PasswordField({ name, label, autoComplete, describedBy, invalid, autoFocus = false, inputRef }: PasswordFieldProps) {
  const id = useId()
  const [shown, setShown] = useState(false)
  const own = useRef<HTMLInputElement>(null)
  const box = inputRef ?? own

  useEffect(() => {
    const form = box.current?.form
    const hide = () => setShown(false)
    form?.addEventListener('reset', hide)
    return () => form?.removeEventListener('reset', hide)
  }, [box])

  return (
    <div className="grid gap-1">
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          ref={box}
          id={id}
          name={name}
          type={shown ? 'text' : 'password'}
          autoComplete={autoComplete}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={256}
          required
          autoFocus={autoFocus}
          aria-invalid={invalid ? true : undefined}
          aria-describedby={describedBy}
          className="min-w-0 flex-1"
        />
        <button
          type="button"
          onClick={() => setShown((s) => !s)}
          aria-controls={id}
          aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
          className={`${BTN} min-h-11 shrink-0 text-sm`}
        >
          {shown ? 'Hide' : 'Show'}
        </button>
      </div>
    </div>
  )
}
