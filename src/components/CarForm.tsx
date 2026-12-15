import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { draftOf, type CarDraft } from '../data/store.ts'
import { BODY_TYPES, BODY_TYPE_LABEL, isBodyType } from '../domain/bodyType.ts'
import { carLabel } from '../domain/cars.ts'
import { CAR_NOTE_MAX } from '../domain/carNotes.ts'
import { can, canSetCarFlag } from '../domain/permissions.ts'
import type { Car, CarStatus, NewOrUsed } from '../domain/types.ts'
import { useApp } from '../state.tsx'
import BayField from './BayField.tsx'
import { Field, ColourField, NewOrUsedChoice, SwitchRow } from './CarFormBits.tsx'
import { StatusTag } from './CarStatus.tsx'
import { BTN, BTN_MAIN } from './buttons.ts'

export interface CarFormProps {
  /** `add`: a new car (Needs groom or Ready, and a first note). `edit`: a car on the board (`car`); never changes its status. */
  mode: 'add' | 'edit'
  /** Edit: the car as the board has it now. */
  car?: Car
  /** Add: values the form starts with (usually the bay it was opened from: `{ yardId, slot }`). */
  start?: Partial<CarDraft>
  /** The car was saved. For an add or an edit this is the car as saved (a stock car that was registered has its rego as its key now). */
  onDone: (car: Car) => void
  /** Cancel was pressed; the host closes the panel. */
  onCancel: () => void
  /** Show the refusal inside the form (default). A host that shows `useApp().error` itself passes false. */
  showError?: boolean
}

const STATUSES: { value: CarStatus; label: string }[] = [
  { value: 'needs_groom', label: 'Needs groom' },
  { value: 'ready', label: 'Ready' },
]

/**
 * The car form (Phase 35), used by the Map pop-up and the Cars page. Add: New or Used, Registered (off swaps Rego for Stock number),
 * make, body type, colour, where, Set status, Notes. Edit: the same without the status picker, which is a read-only chip with
 * Send a job; Sold and Unavailable switches (sales and managers) apply when flipped, a stock car is registered by switching
 * Registered on and typing the rego, and a registered car's rego stays as it is.
 * Inputs the form can check itself fail with the database's words; everything else goes to the store and shows what it refuses with.
 */
export default function CarForm({ mode, car, start, onDone, onCancel, showError = true }: CarFormProps) {
  const { me, act, busy, error } = useApp()
  const isAdd = mode === 'add'
  const base: CarDraft = isAdd
    ? { registered: true, rego: '', stockNo: '', newOrUsed: null, make: '', colour: '', bodyType: null, yardId: null, slot: null, status: 'needs_groom', ...start }
    : draftOf(car!)
  const wasStock = !isAdd && car!.registered === false
  const [age, setAge] = useState<NewOrUsed | null>(base.newOrUsed)
  const [registered, setRegistered] = useState(base.registered)
  const [colour, setColour] = useState(base.colour)
  const [problem, setProblem] = useState<{ words: string; on: 'age' | 'colour' | null } | null>(null)
  const alertId = useId()
  const flagNoteId = useId()
  const mayFlag = !!me && canSetCarFlag(me)

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!me) return
    const f = new FormData(e.currentTarget)
    const text = (name: string) => String(f.get(name) ?? '').trim()
    if (isAdd && !age) return setProblem({ words: 'Pick New or Used.', on: 'age' })
    if (!colour) return setProblem({ words: 'Pick a colour from the list.', on: 'colour' })
    setProblem(null)
    const [yardId, slot] = text('place').split('|')
    const bodyType = f.get('bodyType')
    const status = f.get('status') as CarStatus | null
    const draft: CarDraft = {
      ...base,
      registered,
      rego: registered ? text('rego').toUpperCase() : '',
      stockNo: f.has('stockNo') ? text('stockNo').toUpperCase() : base.stockNo,
      newOrUsed: age,
      make: text('make'),
      colour,
      yardId: yardId || null,
      slot: slot || null,
      // Auto (empty) saves null: the icon goes back to the guess.
      bodyType: isBodyType(bodyType) ? bodyType : null,
      status: isAdd ? (status ?? 'needs_groom') : undefined,
    }
    const key = registered ? draft.rego : draft.stockNo
    const note = text('note')
    // ponytail: the first note goes in the same write as the car, so a refused note (too long, the daily limit) leaves the form open with the car already
    // added; the note box is capped at the note length, so only the daily limit can do it, and the next try says the car exists.
    const saved = isAdd
      ? await act(async (store) => {
          const next = await store.addCar(me.id, draft)
          if (note) await store.addCarNote(me.id, key, note)
          return next
        })
      : await act((store) => store.editCar(me.id, car!.rego, draft))
    if (!saved) return
    const prev = isAdd ? ({ status: draft.status ?? 'needs_groom' } as Car) : car!
    onDone({
      ...prev,
      rego: key,
      registered,
      stockNo: draft.stockNo || null,
      newOrUsed: age ?? prev.newOrUsed ?? null,
      make: draft.make,
      colour,
      yardId: draft.yardId,
      slot: draft.slot,
      bodyType: draft.bodyType,
    })
  }

  const setFlag = (flag: 'sold' | 'unavailable', on: boolean) => void act((store) => store.setCarFlag(me!.id, car!.rego, flag, on))
  const words = problem?.words ?? (showError ? error : null)

  return (
    <form onSubmit={submit} className="space-y-3" aria-label={isAdd ? 'Add a car' : `Edit ${carLabel(car!)}`}>
      <NewOrUsedChoice value={age} onChange={(v) => (setAge(v), setProblem(null))} autoFocus={isAdd} invalid={problem?.on === 'age'} describedBy={problem?.on === 'age' ? alertId : undefined} />
      <SwitchRow label="Registered" on={registered} disabled={!isAdd && !wasStock} onChange={setRegistered} />
      {registered ? (
        <Field key="rego" label="Rego">
          <input name="rego" defaultValue={base.rego} readOnly={!isAdd && !wasStock} required pattern="[A-Za-z0-9]{1,8}" autoComplete="off" className="font-mono uppercase" />
        </Field>
      ) : (
        <Field key="stock" label="Stock number">
          <input name="stockNo" defaultValue={base.stockNo} readOnly={wasStock} required pattern="[A-Za-z0-9]{1,8}" autoComplete="off" className="font-mono uppercase" />
        </Field>
      )}
      {/* A stock car being registered keeps its stock number in view, read-only. */}
      {wasStock && registered && (
        <Field key="stock-kept" label="Stock number">
          <input name="stockNo" defaultValue={base.stockNo} readOnly className="font-mono uppercase" />
        </Field>
      )}
      <Field label="Make and model">
        <input name="make" defaultValue={base.make} required placeholder="Make and model" autoComplete="off" />
      </Field>
      <Field label="Body type">
        <select name="bodyType" defaultValue={base.bodyType ?? ''}>
          <option value="">Auto</option>
          {BODY_TYPES.map((t) => (
            <option key={t} value={t}>
              {BODY_TYPE_LABEL[t]}
            </option>
          ))}
        </select>
      </Field>
      <ColourField initial={base.colour} onChange={(v) => (setColour(v), setProblem(null))} invalid={problem?.on === 'colour'} describedBy={problem?.on === 'colour' ? alertId : undefined} />
      <BayField label="Where" value={base.yardId && base.slot ? { yardId: base.yardId, slot: base.slot } : null} own={isAdd ? '' : car!.rego} />
      {isAdd ? (
        <Field label="Set status">
          <select name="status" defaultValue={base.status ?? 'needs_groom'}>
            {STATUSES.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <>
          <div className="grid gap-1">
            <span className="font-semibold text-sm">Status</span>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-line bg-surface-alt py-1 pr-1 pl-3">
              <StatusTag status={car!.status} />
              {me && can(me, 'createTask') && (
                <Link to={`/office?rego=${encodeURIComponent(car!.rego)}`} className={`${BTN} inline-flex items-center`}>
                  Send a job
                </Link>
              )}
            </div>
          </div>
          <div>
            <SwitchRow label="Sold" on={!!car!.soldAt} disabled={!mayFlag || busy} describedBy={mayFlag ? undefined : flagNoteId} onChange={(on) => setFlag('sold', on)} />
            <SwitchRow label="Unavailable" on={!!car!.unavailable} disabled={!mayFlag || busy} describedBy={mayFlag ? undefined : flagNoteId} onChange={(on) => setFlag('unavailable', on)} />
            {!mayFlag && (
              <p id={flagNoteId} className="text-sm text-ink-muted">
                Only sales and managers can change Sold or Unavailable.
              </p>
            )}
          </div>
        </>
      )}
      {isAdd && (
        <Field label="Notes">
          <textarea name="note" maxLength={CAR_NOTE_MAX} rows={3} placeholder="e.g. small chip on the windscreen" className="min-h-19" />
        </Field>
      )}
      {words && (
        <p id={alertId} role="alert" className="font-semibold text-alert">
          {words}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={BTN_MAIN} disabled={busy}>
          {busy ? 'Saving…' : isAdd ? 'Add car' : 'Save'}
        </button>
        <button type="button" className={BTN} disabled={busy} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  )
}
