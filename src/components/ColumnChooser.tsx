import { useEffect, useRef, type KeyboardEvent } from 'react'
import { CAR_COLUMNS, COLUMN_LABEL, type CarColumn } from '../domain/carsTable.ts'
import { BTN_MAIN } from './buttons.ts'

interface Props {
  shown: CarColumn[]
  onToggle: (column: CarColumn) => void
  /** The refusal to show (the last column can't go; a save that failed); null when there is none. */
  problem: string | null
  /** The phone: a bottom sheet over a dimmed page, closed with Done. The laptop: a small panel under the Columns button. */
  sheet: boolean
  onClose: () => void
}

const FOCUSABLE = 'input, button'

/**
 * The column chooser on the Cars page (Phase 35): a tick box for each of the nine columns, and the note that the choice is
 * kept on the person's account. Focus moves to the first box when it opens; Escape or a tap outside closes it (the page
 * puts focus back where it came from).
 */
export default function ColumnChooser({ shown, onToggle, problem, sheet, onClose }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  }, [])
  // A tap outside closes the panel (the Columns button toggles it, so a press on it is left to that button).
  useEffect(() => {
    if (sheet) return
    const outside = (e: PointerEvent) => {
      const target = e.target as Element
      if (!box.current?.contains(target) && !target.closest('[data-columns-button]')) onClose()
    }
    document.addEventListener('pointerdown', outside)
    return () => document.removeEventListener('pointerdown', outside)
  }, [sheet, onClose])

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    // A sheet holds focus: Tab wraps from the last control to the first and back.
    if (!sheet || e.key !== 'Tab') return
    const all = [...(box.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    const first = all[0]
    const last = all[all.length - 1]
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault()
      last?.focus()
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault()
      first?.focus()
    }
  }

  const body = (
    <div
      ref={box}
      role="dialog"
      aria-modal={sheet}
      aria-label="Columns"
      onKeyDown={keys}
      className={
        sheet
          ? 'fixed inset-x-0 bottom-0 z-50 grid gap-1 rounded-t-md border border-b-0 border-line bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-lg'
          : 'absolute top-full right-0 z-30 mt-1 grid min-w-[230px] gap-0.5 rounded-sm border border-ink bg-surface p-2 shadow-lg'
      }
    >
      {sheet && <h2 className="font-display text-xl font-bold">Columns</h2>}
      <fieldset className="grid gap-0.5">
        <legend className="sr-only">Choose columns</legend>
        {CAR_COLUMNS.map((c) => (
          <label key={c} className="flex min-h-10 cursor-pointer items-center gap-2.5 rounded-xs px-2 font-semibold hover:bg-surface-alt">
            <input type="checkbox" className="size-5 accent-brand" checked={shown.includes(c)} onChange={() => onToggle(c)} />
            {COLUMN_LABEL[c]}
          </label>
        ))}
      </fieldset>
      <p className="max-w-[30ch] px-2 pt-1 text-sm text-ink-muted">Saved on your account, so it follows you to any device.</p>
      {problem && (
        <p role="alert" className="px-2 text-sm font-semibold text-alert">
          {problem}
        </p>
      )}
      {sheet && (
        <button type="button" className={`${BTN_MAIN} mt-2 w-full`} onClick={onClose}>
          Done
        </button>
      )}
    </div>
  )
  if (!sheet) return body
  return (
    <>
      <div aria-hidden className="fixed inset-0 z-40 bg-black/50" onClick={onClose} />
      {body}
    </>
  )
}
