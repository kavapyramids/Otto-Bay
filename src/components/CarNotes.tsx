import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { Camera, Images, Plus, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { canDeleteCarNote, CAR_NOTE_MAX, carNoteProblem, MAX_CAR_NOTE_PHOTOS, NOTE_HINT, type CarNote } from '../domain/carNotes.ts'
import { YARD_TZ } from '../lib/time.ts'
import { shrinkPhoto } from '../lib/photos.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { PhotoStrip } from './PhotoThumbs.tsx'
import { BTN, BTN_MAIN } from './TaskCard.tsx'

const when = (iso: string) => format(new TZDate(iso, YARD_TZ), 'EEE d MMM, h:mm aaa')
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const LABEL_BTN =
  'inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-sm border border-line bg-surface px-3 py-2 text-sm font-semibold hover:border-ink has-focus-visible:outline-2 has-focus-visible:outline-brand-text has-disabled:cursor-default has-disabled:opacity-50'

interface Props {
  rego: string
  /** The car is in the yard now: only then can a note be added (the notes of a car that left are still listed). */
  inYard: boolean
  /** Show nothing at all when the car has no notes (History, for a car that has left the yard). */
  hideWhenEmpty?: boolean
}

/** Photos that didn't go up after the note was saved: the person retries just those, or skips them. */
interface Pending {
  noteId: string
  files: Blob[]
  error: string | null
}

/**
 * Damage notes on a car (Phase 16), for the mechanic: what and where, with up to 3 photos. Shown on the Map's car panel
 * and in the car's history. Loaded when the car is opened and after each change (no Realtime). Draws nothing at all
 * while car notes are switched off (car_notes_enabled), and nothing on a load that failed before it knew.
 */
export default function CarNotes({ rego, inYard, hideWhenEmpty = false }: Props) {
  const { me, store, authKind } = useApp()
  const meId = me?.id
  const [enabled, setEnabled] = useState(false)
  const [notes, setNotes] = useState<CarNote[] | null>(null)
  const [loadFailed, setLoadFailed] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)

  const load = useCallback(async () => {
    if (!meId) return
    try {
      const on = await store.carNotesEnabled(meId)
      setEnabled(on)
      if (!on) return
      setNotes(await store.carNotesFor(meId, rego))
      setLoadFailed(null)
    } catch (e) {
      // Not knowing whether the feature is on means showing nothing; a failed list says so.
      setLoadFailed(words(e))
    }
  }, [store, meId, rego])

  useEffect(() => {
    // Promise.resolve().then so a store without these methods fails quietly instead of throwing here.
    void Promise.resolve().then(load)
  }, [load])

  if (!me || !enabled) return null
  if (hideWhenEmpty && notes?.length === 0 && !adding && !pending) return null

  async function uploadPhotos(noteId: string, files: Blob[]) {
    const result = await store.addCarNotePhotos(me!.id, noteId, files)
    setPending(result.failed.length ? { noteId, files: result.failed, error: result.error } : null)
    return result
  }

  async function save(e: FormEvent<HTMLFormElement>, photos: File[]) {
    e.preventDefault()
    const body = String(new FormData(e.currentTarget).get('body') ?? '')
    const refused = carNoteProblem(body)
    if (refused) return setProblem(refused)
    setBusy(true)
    setProblem(null)
    try {
      // Shrunk first, so a photo that can't be read stops here and nothing is saved half done.
      const shrunk = await Promise.all(photos.map(shrinkPhoto))
      const id = await store.addCarNote(me!.id, rego, body)
      setAdding(false)
      const result = shrunk.length ? await uploadPhotos(id, shrunk) : { failed: [] }
      setStatus(result.failed.length ? 'Note saved.' : `Note saved${shrunk.length ? ` with ${count(shrunk.length, 'photo', 'photos')}` : ''}.`)
      await load()
      if (!result.failed.length) addButton.current?.focus()
    } catch (err) {
      setProblem(words(err))
    } finally {
      setBusy(false)
    }
  }

  async function retry() {
    if (!pending) return
    setBusy(true)
    try {
      const result = await uploadPhotos(pending.noteId, pending.files)
      if (!result.failed.length) setStatus('Photos added.')
      await load()
    } finally {
      setBusy(false)
    }
  }

  function skip() {
    setStatus(`${pending && pending.files.length === 1 ? 'A photo was' : `${pending?.files.length} photos were`} not added.`)
    setPending(null)
    addButton.current?.focus()
  }

  async function remove(note: CarNote) {
    setBusy(true)
    try {
      const { filesNotRemoved } = await store.deleteCarNote(me!.id, note.id)
      setStatus(filesNotRemoved ? `Note deleted. ${count(filesNotRemoved, 'photo', 'photos')} couldn't be removed from storage.` : 'Note deleted.')
      setProblem(null)
      setConfirming(null)
      await load()
      heading.current?.focus()
    } catch (err) {
      setProblem(words(err))
    } finally {
      setBusy(false)
    }
  }

  const headingId = `car-notes-${rego}`
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} ref={heading} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
          Damage notes
        </h3>
        {inYard && !adding && (
          <button ref={addButton} type="button" className={`${BTN} inline-flex min-h-11 items-center gap-1`} onClick={() => (setAdding(true), setStatus(''), setProblem(null))}>
            <Plus className="size-4" aria-hidden />
            Add a note
          </button>
        )}
      </div>

      <p role="status" className="text-sm text-ink-muted empty:hidden">
        {status}
      </p>
      {loadFailed && (
        <p role="alert" className="text-sm text-alert">
          Damage notes couldn't load. {loadFailed}
        </p>
      )}
      {!adding && problem && (
        <p role="alert" className="text-sm text-alert">
          {problem}
        </p>
      )}

      {pending && !adding && (
        <div className="space-y-2 rounded-sm border border-line bg-surface-alt p-3">
          <p role="status">
            {busy ? `Saving ${count(pending.files.length, 'photo', 'photos')}…` : `The note is saved, but ${count(pending.files.length, 'photo', 'photos')} didn't upload.`}
          </p>
          {pending.error && !busy && (
            <p role="alert" className="text-sm text-alert">
              {pending.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${BTN} min-h-11`} onClick={skip} disabled={busy}>
              Skip photos
            </button>
            <button type="button" className={`${BTN_MAIN} min-h-11`} onClick={() => void retry()} disabled={busy}>
              {busy ? 'Saving…' : 'Retry photos'}
            </button>
          </div>
        </div>
      )}

      {adding && <NoteForm rego={rego} busy={busy} problem={problem} demo={authKind === 'pick'} onSave={save} onBack={() => (setAdding(false), setProblem(null), addButton.current?.focus())} />}

      {notes?.length === 0 && !adding && <p className="text-ink-muted">No damage notes for this car.</p>}
      {notes && notes.length > 0 && (
        <ul className="space-y-3">
          {notes.map((n) => (
            <li key={n.id} className="min-w-0 space-y-1 border-l-2 border-line pl-3">
              <p className="break-words whitespace-pre-wrap">{n.body}</p>
              <p className="text-sm text-ink-muted">
                {n.authorName}, {when(n.createdAt)}
              </p>
              {n.photoPaths.length > 0 && <PhotoStrip paths={n.photoPaths} what={`damage note on ${rego}`} sign={store.carNotePhotoUrls} />}
              {canDeleteCarNote(me) &&
                (confirming === n.id ? (
                  <div role="group" aria-label="Delete this note?" className="flex flex-wrap items-center gap-2 pt-1">
                    <span className="text-sm">Delete this note{n.photoPaths.length ? ' and its photos' : ''}?</span>
                    <button type="button" className={`${BTN} min-h-11`} onClick={() => setConfirming(null)} disabled={busy}>
                      Keep it
                    </button>
                    <button type="button" className={`${BTN_MAIN} min-h-11`} onClick={() => void remove(n)} disabled={busy}>
                      {busy ? 'Deleting…' : 'Delete note'}
                    </button>
                  </div>
                ) : (
                  <button type="button" className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline hover:text-brand-text" aria-label={`Delete note: ${n.body.slice(0, 40)}`} onClick={() => (setConfirming(n.id), setStatus(''))}>
                    <Trash2 className="size-4" aria-hidden />
                    Delete
                  </button>
                ))}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

interface FormProps {
  rego: string
  busy: boolean
  problem: string | null
  demo: boolean
  onSave: (e: FormEvent<HTMLFormElement>, photos: File[]) => void
  onBack: () => void
}

/** The add form: the text with its count, up to 3 photos with previews, Save. Mount it to open it. */
function NoteForm({ rego, busy, problem, demo, onSave, onBack }: FormProps) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<{ file: File; url: string }[]>([])
  const [photoNote, setPhotoNote] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const photos = picked.map((p) => p.file)
  const latest = useRef(picked)
  useEffect(() => void (latest.current = picked))

  useEffect(() => field.current?.focus(), [])
  // The preview links are released when the form closes.
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const room = MAX_CAR_NOTE_PHOTOS - picked.length
    const fresh = Array.from(e.target.files ?? [])
    e.target.value = ''
    const kept = [...picked, ...fresh.slice(0, room).map((file) => ({ file, url: URL.createObjectURL(file) }))]
    const all = { length: picked.length + fresh.length }
    setPicked(kept)
    const added = count(kept.length, 'photo', 'photos')
    setPhotoNote(all.length > kept.length ? `${added} added. Up to ${MAX_CAR_NOTE_PHOTOS} photos a note.` : `${added} added.`)
  }

  function removePhoto(i: number) {
    URL.revokeObjectURL(picked[i].url)
    const rest = picked.filter((_, j) => j !== i)
    setPicked(rest)
    setPhotoNote(`Photo removed. ${count(rest.length, 'photo', 'photos')} left.`)
  }

  return (
    <form aria-label={`Add a damage note to ${rego}`} onSubmit={(e) => onSave(e, photos)} className="space-y-3">
      <label className="grid gap-1">
        <span className="label">Damage note</span>
        <textarea ref={field} name="body" rows={3} maxLength={CAR_NOTE_MAX} value={text} onChange={(e) => setText(e.target.value)} aria-describedby="car-note-hint car-note-count" />
      </label>
      <p id="car-note-hint" className="text-sm text-ink-muted">
        {NOTE_HINT}
      </p>
      <p id="car-note-count" className="text-sm text-ink-muted">
        {text.length} of {CAR_NOTE_MAX}
      </p>
      <fieldset className="space-y-2">
        <legend>Photos (optional, up to {MAX_CAR_NOTE_PHOTOS})</legend>
        <div className="flex flex-wrap gap-2">
          <label className={LABEL_BTN}>
            <Camera className="size-5" aria-hidden />
            <span>Take a photo</span>
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={addPhotos} disabled={picked.length >= MAX_CAR_NOTE_PHOTOS} />
          </label>
          <label className={LABEL_BTN}>
            <Images className="size-5" aria-hidden />
            <span>Choose from gallery</span>
            <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} disabled={picked.length >= MAX_CAR_NOTE_PHOTOS} />
          </label>
        </div>
        {picked.length > 0 && (
          <ul aria-label="Photos to add" className="flex flex-wrap gap-2">
            {picked.map((p, i) => (
              <li key={p.url} className="relative">
                <img src={p.url} alt="" width={64} height={64} className="size-16 rounded-sm border border-line object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => removePhoto(i)} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border border-line bg-surface hover:border-ink">
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <p role="status" className="text-sm empty:hidden">
          {photoNote}
        </p>
        {demo && <p className="text-sm text-ink-muted">Photos aren't saved in demo mode.</p>}
      </fieldset>
      {problem && (
        <p role="alert" className="text-sm text-alert">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={`${BTN} min-h-11`} onClick={onBack} disabled={busy}>
          Back
        </button>
        <button type="submit" className={`${BTN_MAIN} min-h-11`} disabled={busy}>
          {busy ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </form>
  )
}
