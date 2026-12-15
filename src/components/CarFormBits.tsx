import { Plus } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { PICK_PAINT_WORDS, cleanColourName } from '../domain/carRules.ts'
import type { NewOrUsed } from '../domain/types.ts'
import { PAINT, paint } from '../lib/paint.ts'
import { useApp } from '../state.tsx'
import { BTN, BTN_MAIN, segment } from './buttons.ts'

/** A colour's small swatch: its paint, with an edge so White and Black both show on either theme. Decorative: the name is beside it. */
export const Swatch = ({ colour }: { colour: string }) => <i aria-hidden className="inline-block size-3.5 shrink-0 rounded-[3px] border border-field" style={{ background: paint(colour).fill }} />

/** An on/off switch with its label on the left: a checkbox with the switch role, so Space flips it and screen readers say On or Off. */
export function SwitchRow({ label, on, disabled, describedBy, onChange }: { label: string; on: boolean; disabled?: boolean; describedBy?: string; onChange: (on: boolean) => void }) {
  return (
    <label className={`flex min-h-11 items-center justify-between gap-4 ${disabled ? 'text-ink-muted' : ''}`}>
      <span className="font-semibold">{label}</span>
      <input
        type="checkbox"
        role="switch"
        checked={on}
        disabled={disabled}
        aria-describedby={describedBy}
        onChange={(e) => onChange(e.target.checked)}
        className="relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full border border-field bg-surface-alt before:absolute before:top-[3px] before:left-[3px] before:size-5 before:rounded-full before:bg-ink-muted before:content-[''] checked:border-brand checked:bg-brand checked:before:translate-x-5 checked:before:bg-on-brand disabled:cursor-not-allowed disabled:opacity-50"
      />
    </label>
  )
}

/** A label above a control, as every field on the form has it. */
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="grid gap-1">
      <span className="font-semibold text-sm">{label}</span>
      {children}
    </label>
  )
}

const AGES: { value: NewOrUsed; label: string }[] = [
  { value: 'new', label: 'New' },
  { value: 'used', label: 'Used' },
]

/** New or Used as two buttons (a radio group: arrow keys move and pick, Tab goes in on the picked one or the first). Nothing picked is allowed. */
export function NewOrUsedChoice({ value, onChange, autoFocus, invalid, describedBy }: { value: NewOrUsed | null; onChange: (v: NewOrUsed) => void; autoFocus?: boolean; invalid?: boolean; describedBy?: string }) {
  const labelId = useId()
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const key = (e: KeyboardEvent, i: number) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0
    if (!step) return
    e.preventDefault()
    const to = (i + step + AGES.length) % AGES.length
    onChange(AGES[to].value)
    refs.current[to]?.focus()
  }
  return (
    <div className="grid gap-1">
      <span id={labelId} className="font-semibold text-sm">
        New or used
      </span>
      <div role="radiogroup" aria-labelledby={labelId} aria-invalid={invalid || undefined} aria-describedby={describedBy} className="grid grid-cols-2 gap-2">
        {AGES.map((a, i) => (
          <button
            key={a.value}
            ref={(el) => void (refs.current[i] = el)}
            type="button"
            role="radio"
            aria-checked={value === a.value}
            tabIndex={value === a.value || (!value && i === 0) ? 0 : -1}
            data-autofocus={autoFocus && i === 0 ? '' : undefined}
            onClick={() => onChange(a.value)}
            onKeyDown={(e) => key(e, i)}
            className={`${segment(value === a.value, true)} px-3`}
          >
            {a.label}
          </button>
        ))}
      </div>
    </div>
  )
}

interface ColourFieldProps {
  /** The colour picked, or '' while what is typed is not one in the list. */
  onChange: (name: string) => void
  initial: string
  invalid?: boolean
  describedBy?: string
}

/**
 * Colour: type to filter the list (each with its swatch). A name that is not in the list offers "Add 'X'", which asks for the
 * closest of the 17 paints and adds the colour for everyone. A combobox: Up and Down move through the list, Enter picks, Escape
 * closes the list first (and the panel only on the next press).
 */
export function ColourField({ initial, onChange, invalid, describedBy }: ColourFieldProps) {
  const { state, me, act, busy } = useApp()
  const listId = useId()
  const [text, setText] = useState(initial)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(0)
  const [adding, setAdding] = useState<string | null>(null)
  const [paintPick, setPaintPick] = useState('')
  const firstPaint = useRef<HTMLButtonElement>(null)
  useEffect(() => void (adding && firstPaint.current?.focus()), [adding])

  const names = state.colours.length ? state.colours.map((c) => c.name) : Object.keys(PAINT)
  const typed = text.trim().toLowerCase()
  const exact = names.find((n) => n.toLowerCase() === typed)
  const matches = names.filter((n) => n.toLowerCase().includes(typed))
  const candidate = typed && !exact ? cleanColourName(text) : null
  const options = [...matches.map((n) => ({ name: n, add: false })), ...(candidate ? [{ name: candidate, add: true }] : [])]
  const optionId = (i: number) => `${listId}-${i}`

  const type = (v: string) => {
    setText(v)
    setOpen(true)
    setActive(0)
    onChange(names.find((n) => n.toLowerCase() === v.trim().toLowerCase()) ?? '')
  }
  const choose = (o: { name: string; add: boolean }) => {
    setOpen(false)
    if (o.add) return (setAdding(o.name), setPaintPick(''))
    setText(o.name)
    onChange(o.name)
  }
  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      setOpen(true)
      setActive((a) => (options.length ? (a + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length : 0))
    } else if (e.key === 'Enter' && open && options[active]) {
      e.preventDefault()
      choose(options[active])
    } else if (e.key === 'Escape' && open) {
      // The first Escape closes the list; the panel stays.
      e.preventDefault()
      setOpen(false)
    }
  }
  async function addColour() {
    if (!adding || !paintPick || !me) return
    let stored = adding
    const done = await act(async (store) => {
      const r = await store.addColour(me.id, adding, paintPick)
      stored = r.name
      return r.state
    })
    if (!done) return
    setText(stored)
    onChange(stored)
    setAdding(null)
  }

  return (
    <div className="grid gap-2">
      <div className="relative grid gap-1">
        <label htmlFor={`${listId}-in`} className="font-semibold text-sm">
          Colour
        </label>
        <input
          id={`${listId}-in`}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${listId}-list`}
          aria-autocomplete="list"
          aria-activedescendant={open && options[active] ? optionId(active) : undefined}
          aria-invalid={invalid || undefined}
          aria-describedby={describedBy}
          value={text}
          placeholder="Type a colour"
          autoComplete="off"
          onChange={(e) => type(e.target.value)}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onKeyDown={keys}
        />
        {open && (
          <ul id={`${listId}-list`} role="listbox" aria-label="Colours" className="max-h-52 overflow-y-auto rounded-sm border border-field bg-surface p-1">
            {options.map((o, i) => (
              <li
                key={`${o.add}${o.name}`}
                id={optionId(i)}
                role="option"
                aria-selected={i === active}
                // mousedown, not click: the input's blur would close the list before a click lands.
                onMouseDown={(e) => (e.preventDefault(), choose(o))}
                className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-sm px-2.5 ${i === active ? 'bg-brand-tint' : ''} ${o.add ? 'font-semibold text-brand-text' : ''}`}
              >
                {o.add ? <Plus className="size-4 shrink-0" aria-hidden /> : <Swatch colour={o.name} />}
                {o.add ? `Add "${o.name}"` : o.name}
              </li>
            ))}
            {!options.length && <li className="min-h-10 px-2.5 py-2 text-ink-muted">No colour called &ldquo;{text.trim()}&rdquo;. Colour names use letters, spaces and hyphens.</li>}
          </ul>
        )}
      </div>
      {adding && (
        <div role="group" aria-label={`Add ${adding}`} className="grid gap-2.5 rounded-md border border-line bg-surface-alt p-3">
          <p>
            <b>Add &ldquo;{adding}&rdquo; for everyone.</b> {PICK_PAINT_WORDS}
          </p>
          <div role="group" aria-label="Closest paint" className="flex flex-wrap gap-1.5">
            {Object.keys(PAINT).map((p, i) => (
              <button
                key={p}
                ref={i === 0 ? firstPaint : undefined}
                type="button"
                aria-pressed={paintPick === p}
                onClick={() => setPaintPick(p)}
                className={`${segment(paintPick === p, true)} inline-flex items-center gap-2 px-2.5 text-sm`}
              >
                <Swatch colour={p} />
                {p}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={BTN_MAIN} disabled={!paintPick || busy} onClick={() => void addColour()}>
              {busy ? 'Saving…' : 'Add colour'}
            </button>
            <button type="button" className={BTN} disabled={busy} onClick={() => setAdding(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
