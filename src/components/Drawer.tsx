import { X } from 'lucide-react'
import { useEffect, useRef, type ReactNode } from 'react'
import { BTN_ICON } from './buttons.ts'

interface DrawerProps {
  /** The id of the heading inside `children` that names this panel. */
  labelledBy: string
  /** `car`: the side panel on a laptop, a centred panel between the header and the tab bar on a phone (the car pop-up and the car form). `side` (default): from the right or the bottom. `popup`: centred over a dimmed, blurred page, near the top on a phone. `picker`: a popup that is wider and taller (the Bay picker, which opens over another panel). */
  look?: 'side' | 'popup' | 'picker' | 'car'
  /** Called once the panel has closed (Escape, the close button, a tap outside, or the page asking). */
  onClose: () => void
  children: ReactNode
}

/**
 * A modal panel: slides in from the right on a laptop and up from the bottom on a phone (index.css, `.drawer`).
 * The native <dialog> does the hard parts: focus moves in and stays in, Escape closes, the page behind is inert.
 * Mount it to open it. The page that mounted it puts focus back on the button that opened it.
 */
export default function Drawer({ labelledBy, look = 'side', onClose, children }: DrawerProps) {
  const ref = useRef<HTMLDialogElement>(null)
  // Whether the press that ended in a click started on the dimmed page too (a drag that began inside the panel doesn't close it).
  const pressedBackdrop = useRef(false)
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
    // Focus goes to whatever inside is marked data-autofocus (the Rego box, or a heading so no keyboard opens), else the first control.
    ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      // React lets a nested dialog's close reach this one, so only this dialog's own close counts (the Bay picker opens over a car's pop-up).
      onClose={(e) => e.target === e.currentTarget && onClose()}
      // A tap on the dimmed page behind (the dialog's own box, outside the panel's content) closes it.
      onMouseDown={(e) => (pressedBackdrop.current = e.target === e.currentTarget)}
      onClick={(e) => e.target === e.currentTarget && pressedBackdrop.current && ref.current?.close()}
      className={look === 'car' ? 'drawer car' : look === 'side' ? 'drawer' : look === 'picker' ? 'popup picker' : 'popup'}
    >
      {/* The picker on a phone is a near full-height sheet whose content is a column, so its map can take the height left over. */}
      <div className={`relative p-4 sm:p-5 ${look === 'side' || look === 'car' ? 'pr-16 sm:pr-16' : look === 'picker' ? 'max-sm:flex max-sm:h-full max-sm:flex-col' : ''}`}>
        <button type="button" onClick={() => ref.current?.close()} aria-label="Close" className={`${BTN_ICON} absolute top-3 right-3`}>
          <X aria-hidden className="size-5" />
        </button>
        {children}
      </div>
    </dialog>
  )
}
