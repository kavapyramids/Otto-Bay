import { ChevronDown } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { Yard } from '../domain/types.ts'

interface Props {
  yards: Yard[]
  yardId: string
  /** The draft's name for the open yard (it may be edited and not saved yet). */
  name: string
  onRename: (name: string) => void
  onSwitch: (yardId: string) => void
}

/**
 * The layout editor's yard chip: "Edit layout" and the yard's name, opening a small menu to switch yard or rename this one.
 * Escape closes it and puts focus back on the chip; a press anywhere outside closes it too.
 */
export default function YardMenu({ yards, yardId, name, onRename, onSwitch }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const chip = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  return (
    <div
      ref={root}
      className="relative min-w-0 flex-1"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !open) return
        setOpen(false)
        chip.current?.focus()
      }}
    >
      <button
        ref={chip}
        type="button"
        aria-expanded={open}
        aria-controls="yard-menu"
        aria-label={`Edit layout ${name || 'Unnamed yard'}, change yard`}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 max-w-full items-center gap-2 rounded-sm text-left"
      >
        <span className="grid min-w-0 lg:flex lg:items-baseline lg:gap-3" aria-hidden>
          <span className="font-display text-base leading-5 font-semibold lg:text-lg">Edit layout</span>
          <span className="truncate text-sm leading-4 text-ink-muted lg:text-base">{name || 'Unnamed yard'}</span>
        </span>
        <ChevronDown className="size-4 shrink-0 text-ink-muted" aria-hidden />
      </button>
      {open && (
        <div id="yard-menu" className="absolute top-full left-0 z-30 grid w-[min(20rem,calc(100vw-1.5rem))] gap-3 rounded-md border border-line bg-surface p-3 shadow-lg">
          <div role="group" aria-label="Yards" className="grid gap-1">
            {yards.map((y) => (
              <button
                key={y.id}
                type="button"
                aria-pressed={y.id === yardId}
                onClick={() => {
                  setOpen(false)
                  if (y.id !== yardId) onSwitch(y.id)
                }}
                className={`min-h-11 rounded-sm border px-3 text-left font-semibold ${y.id === yardId ? 'border-brand-text bg-surface-alt' : 'border-line hover:border-ink'}`}
              >
                {y.id === yardId ? name || 'Unnamed yard' : y.name}
              </button>
            ))}
          </div>
          <label className="grid gap-1">
            <span className="label">Yard name</span>
            <input value={name} maxLength={30} onChange={(e) => onRename(e.target.value)} />
          </label>
        </div>
      )}
    </div>
  )
}
