import { MapPin } from 'lucide-react'
import { useId, useMemo, useRef, useState } from 'react'
import { bayLabel, carPlace } from '../lib/slots.ts'
import { useApp } from '../state.tsx'
import BayMap from './BayMap.tsx'
import Drawer from './Drawer.tsx'
import { BTN, tab } from './buttons.ts'

/** A yard and a bay in it. */
export interface Place {
  yardId: string
  slot: string
}

const encode = (p: Place | null) => (p ? `${p.yardId}|${p.slot}` : '')

/**
 * The Bay control on a car's form (Edit details and Add a car): the choice in plain words, and a button that opens a small map of
 * the yard to choose on (BayPicker). The form reads the choice from a hidden `place` field, so nothing is saved until its own Save.
 * `own` is the car's rego: its own bay stays choosable, every other taken bay does not (the rule the old drop-down had).
 */
interface BayFieldProps {
  value: Place | null
  own: string
  label?: string
  /** Tells the page the choice (Finish asks for it; a car's form reads the hidden `place` field instead). */
  onChange?: (p: Place | null) => void
  /** Only this yard is offered, and a bay must be picked (no "Not in a yard"): Finish on a Move car. */
  onlyYard?: string
  buttonText?: string
  /** What the words say while nothing is picked and a bay is required. */
  emptyWords?: string
}

export default function BayField({ value, own, label = 'Bay', onChange, onlyYard, buttonText = 'Choose on a map', emptyWords = 'No bay picked yet' }: BayFieldProps) {
  const { state } = useApp()
  const [place, setPlace] = useState(value)
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  const labelId = useId()
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  return (
    <div role="group" aria-labelledby={labelId} className="grid gap-1 sm:col-span-2">
      <span id={labelId} className="label">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span data-bay-words className="min-w-0 flex-1">
          {place || !onlyYard ? carPlace(place ? { yardId: place.yardId, slot: place.slot } : { yardId: null, slot: null }, state.yards, state.slots) : emptyWords}
        </span>
        <button ref={button} type="button" aria-haspopup="dialog" className={`${BTN} inline-flex items-center gap-2`} onClick={() => setOpen(true)}>
          <MapPin className="size-4" aria-hidden />
          {buttonText}
        </button>
      </div>
      <input type="hidden" name="place" value={encode(place)} />
      {open && (
        <BayPicker
          place={place}
          own={own}
          onlyYard={onlyYard}
          onChoose={(p) => {
            setPlace(p)
            onChange?.(p)
            close()
          }}
          onClose={close}
        />
      )}
    </div>
  )
}

/**
 * The picker: the yard drawn as on the Map page (BayMap, in choose mode), the yard tabs when the site has more than one, "Not in a
 * yard", and the same choice as a plain list for anyone who would rather not use the drawing. A tap on a free bay chooses it.
 */
function BayPicker({ place, own, onlyYard, onChoose, onClose }: { place: Place | null; own: string; onlyYard?: string; onChoose: (p: Place | null) => void; onClose: () => void }) {
  const { state } = useApp()
  const titleId = useId()
  const yards = onlyYard ? state.yards.filter((y) => y.id === onlyYard) : state.yards
  const [yardId, setYardId] = useState(onlyYard ?? place?.yardId ?? state.yards[0]?.id ?? '')
  const yard = state.yards.find((y) => y.id === yardId)
  const slots = useMemo(() => state.slots.filter((s) => s.yardId === yardId), [state.slots, yardId])
  const sections = useMemo(() => state.sections.filter((s) => s.yardId === yardId), [state.sections, yardId])
  const blocks = useMemo(() => state.blocks.filter((b) => b.yardId === yardId), [state.blocks, yardId])
  const choose = useMemo(() => ({ yard: yard?.name ?? yardId, own }), [yard, yardId, own])
  const freeFor = (yId: string) => state.slots.filter((s) => s.yardId === yId && !state.cars.some((c) => c.rego !== own && c.yardId === yId && c.slot === s.code))

  return (
    <Drawer labelledBy={titleId} look="picker" onClose={onClose}>
      {/* On a phone: a column, the map taking the height the heading, tabs and controls leave. */}
      <div className="space-y-3 max-sm:flex max-sm:min-h-0 max-sm:flex-1 max-sm:flex-col max-sm:gap-3 max-sm:space-y-0">
        <h3 id={titleId} data-autofocus tabIndex={-1} className="pr-12 font-display text-lg font-semibold outline-none">
          {onlyYard ? `Pick a bay in ${yard?.name ?? yardId}` : 'Choose a bay'}
        </h3>
        {yards.length > 1 && (
          <div role="group" aria-label="Yard to choose a bay in" className="flex gap-1 border-b border-line">
            {yards.map((y) => (
              <button key={y.id} type="button" aria-pressed={y.id === yardId} onClick={() => setYardId(y.id)} className={`${tab(y.id === yardId)} -mb-px py-2 max-sm:px-2.5`}>
                {y.name}
              </button>
            ))}
          </div>
        )}
        {slots.length === 0 ? (
          <p className="rounded-md border border-line bg-surface-alt p-4 text-ink-muted">No bays in this yard yet.</p>
        ) : (
          <BayMap
            key={yardId}
            slots={slots}
            sections={sections}
            blocks={blocks}
            cars={state.cars}
            tasks={state.tasks}
            label={`${choose.yard} yard map, choose a bay`}
            picked={place?.yardId === yardId ? place.slot : null}
            onPick={(s) => onChoose({ yardId: s.yardId, slot: s.code })}
            choose={choose}
            tall
          />
        )}
        <p className="text-sm text-ink-muted">Tap a free bay to choose it. Bays with another car in them can't be chosen.</p>
        <div className="flex flex-wrap items-end gap-3 max-sm:flex-col max-sm:items-stretch">
          <label className="grid min-w-48 flex-1 gap-1 max-sm:flex-none">
            <span className="label">Choose from a list</span>
            <select
              value={encode(place)}
              onChange={(e) => {
                const [y, slot] = e.target.value.split('|')
                onChoose(y && slot ? { yardId: y, slot } : null)
              }}
            >
              {!onlyYard && <option value="">Not in a yard</option>}
              {onlyYard && !place && <option value="">Pick a bay</option>}
              {yards.map((y) => (
                <optgroup key={y.id} label={y.name}>
                  {freeFor(y.id).map((s) => (
                    <option key={s.code} value={`${y.id}|${s.code}`}>
                      {y.name}, {bayLabel(s, true)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          {!onlyYard && (
            <button type="button" className={BTN} onClick={() => onChoose(null)} aria-pressed={place === null}>
              Not in a yard
            </button>
          )}
        </div>
      </div>
    </Drawer>
  )
}
