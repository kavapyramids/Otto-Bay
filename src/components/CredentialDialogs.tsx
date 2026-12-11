import { useEffect, useRef, useState } from 'react'
import type { TempPassword } from '../data/store.ts'
import { expiryWords } from '../lib/time.ts'
import { BTN, BTN_DANGER_FINAL, BTN_MAIN } from './buttons.ts'

/** Opens a native <dialog> as a modal when it mounts (like the bay pop-up): focus is trapped and Esc closes it. */
function useModal() {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (dialog && !dialog.open) dialog.showModal()
  }, [])
  return ref
}

/** Reset PIN's question. Mount it to open it; onClose runs however it closes (Cancel, Esc, or after onConfirm). */
export function RemovePinDialog({ name, busy, onConfirm, onClose }: { name: string; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useModal()
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => busy && e.preventDefault()} aria-labelledby="remove-pin-title" aria-describedby="remove-pin-words">
      <div className="max-w-sm space-y-4">
        <h2 id="remove-pin-title" className="font-display text-xl font-semibold">
          Reset {name}'s PIN?
        </h2>
        <p id="remove-pin-words">
          This removes {name}'s PIN. {name} will need to set a new one in Profile after signing in with their work email and password.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={BTN} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={BTN_DANGER_FINAL} disabled={busy}>
            {busy ? 'Saving…' : 'Remove PIN'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

/**
 * Reset password's question (a forgotten password). Mount it to open it; onClose runs however it closes. On Yes the
 * caller makes the temporary password and shows it in TempPasswordDialog.
 */
export function ResetPasswordDialog({ name, busy, onConfirm, onClose }: { name: string; busy: boolean; onConfirm: () => void; onClose: () => void }) {
  const ref = useModal()
  return (
    <dialog ref={ref} onClose={onClose} onCancel={(e) => busy && e.preventDefault()} aria-labelledby="reset-password-title" aria-describedby="reset-password-words">
      <div className="max-w-sm space-y-4">
        <h2 id="reset-password-title" className="font-display text-xl font-semibold">
          Reset {name}'s password?
        </h2>
        <p id="reset-password-words">
          This removes {name}'s password and PIN and signs them out everywhere. You get a temporary password to pass on: {name}{' '}
          signs in with it and chooses a new password, then picks a new PIN there or later in Profile.
        </p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={() => ref.current?.close()} className={BTN} disabled={busy} autoFocus>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={BTN_DANGER_FINAL} disabled={busy}>
            {busy ? 'Saving…' : 'Reset password'}
          </button>
        </div>
      </div>
    </dialog>
  )
}

/**
 * A temporary password, shown once (Make temporary password): large enough to read out, with a Copy button. Nothing
 * keeps it: when this closes, the caller drops it. `translate="no"` stops a browser translating the fruit's name.
 */
export function TempPasswordDialog({ name, made, onClose }: { name: string; made: TempPassword; onClose: () => void }) {
  const ref = useModal()
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle')
  // No clipboard (an old browser, or an insecure page): no button at all.
  const canCopy = typeof navigator !== 'undefined' && !!navigator.clipboard?.writeText
  async function copyIt() {
    try {
      await navigator.clipboard.writeText(made.temporaryPassword)
      setCopy('done')
    } catch {
      setCopy('failed')
    }
  }
  /** However it closes (Done or Esc): if it was copied, best-effort clear the clipboard too, so it isn't left there to paste later. */
  function closed() {
    if (copy === 'done') navigator.clipboard.writeText('').catch(() => {})
    onClose()
  }
  return (
    <dialog ref={ref} onClose={closed} aria-labelledby="temp-password-title">
      <div className="max-w-sm space-y-4">
        <h2 id="temp-password-title" className="font-display text-xl font-semibold">
          Temporary password for {name}
        </h2>
        <p translate="no" className="font-mono text-3xl font-bold tracking-wide break-all select-all sm:text-4xl">
          {made.temporaryPassword}
        </p>
        {canCopy && (
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => void copyIt()} className={`${BTN} min-h-11`}>
              Copy
            </button>
            <span aria-live="polite" className={copy === 'failed' ? 'text-sm font-semibold text-alert' : 'text-sm text-ink-muted'}>
              {copy === 'done' ? 'Copied' : copy === 'failed' ? "Copy didn't work. Read it out instead." : ''}
            </span>
          </div>
        )}
        <p>
          It lasts 48 hours, until {expiryWords(made.expiresAt)}. {name} signs in with their work email and this password, then chooses their own.
        </p>
        <p>Read it out to {name} or show them this screen, rather than sending it in a message.</p>
        <p className="font-semibold">It won't be shown again.</p>
        <div className="flex justify-end">
          <button type="button" onClick={() => ref.current?.close()} className={BTN_MAIN} autoFocus>
            Done
          </button>
        </div>
      </div>
    </dialog>
  )
}
