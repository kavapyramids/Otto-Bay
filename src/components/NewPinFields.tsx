import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { BTN } from './TaskCard.tsx'
import { PIN_LENGTH } from '../lib/pinLength.ts'
import { suggestPin } from '../lib/suggestPin.ts'

/**
 * "New PIN" and "New PIN again", read by the form as `new` and `again`, with a Suggest a PIN button that fills both with a
 * random PIN and shows it once in plain numbers so the person can learn it. The suggestion lives only in this screen's
 * memory: never logged or stored, and gone when the form is reset or either box is changed.
 * Used by the first-time step, Set a PIN / Change PIN on Profile, and the Forgot PIN page.
 */
export function NewPinFields({ describedBy, autoFocus = false }: { describedBy?: string; autoFocus?: boolean }) {
  const [suggested, setSuggested] = useState<string | null>(null)
  const firstBox = useRef<HTMLInputElement>(null)

  // The pages reset the form after a failed try, which empties the boxes: the suggestion goes with them.
  useEffect(() => {
    const form = firstBox.current?.form
    const clear = () => setSuggested(null)
    form?.addEventListener('reset', clear)
    return () => form?.removeEventListener('reset', clear)
  }, [])

  function suggest(e: MouseEvent<HTMLButtonElement>) {
    const pin = suggestPin()
    for (const name of ['new', 'again']) {
      const box = e.currentTarget.form?.elements.namedItem(name)
      if (box instanceof HTMLInputElement) box.value = pin
    }
    setSuggested(pin)
  }

  return (
    <>
      {[
        { name: 'new', label: 'New PIN' },
        { name: 'again', label: 'New PIN again' },
      ].map((f, i) => (
        <label key={f.name} className="grid gap-1">
          <span className="label">{f.label}</span>
          <input
            ref={i === 0 ? firstBox : undefined}
            name={f.name}
            type="password"
            inputMode="numeric"
            autoComplete="new-password"
            pattern={`[0-9]{${PIN_LENGTH}}`}
            minLength={PIN_LENGTH}
            maxLength={PIN_LENGTH}
            required
            autoFocus={autoFocus && i === 0}
            onChange={() => setSuggested(null)}
            aria-describedby={describedBy}
            className="w-full font-mono text-2xl tracking-[0.3em]"
          />
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" onClick={suggest} className={`${BTN} min-h-11 text-sm`}>
          Suggest a PIN
        </button>
        <p aria-live="polite" className="text-sm">
          {suggested && (
            <>
              Suggested PIN filled in:{' '}
              <span translate="no" className="font-mono text-lg font-semibold tracking-[0.15em]">
                {suggested.slice(0, 4)} {suggested.slice(4)}
              </span>
              . Learn it before you go on.
            </>
          )}
        </p>
      </div>
    </>
  )
}
