import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { Camera, Images, Plus, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { canDeleteCarNote, CAR_NOTE_MAX, carNoteProblem, MAX_CAR_NOTE_PHOTOS, NOTE_FULL_WORDS, NOTE_HINT, notePhotoRoom, panelSourceWords, type CarPanelNote } from '../domain/carNotes.ts'
import { YARD_TZ } from '../lib/time.ts'
import { shrinkPhoto } from '../lib/photos.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { PhotoStrip, useTaskPhotoRemoval } from './PhotoThumbs.tsx'
import { BTN, BTN_DANGER_FINAL, BTN_MAIN, BTN_QUIET_DANGER } from './buttons.ts'

const when = (iso: string) => format(new TZDate(iso, YARD_TZ), 'EEE d MMM, h:mm aaa')
const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

const KEEP_OPEN_WORDS = 'Keep this open until the photos finish.'
const pendingWords = (n: number, newNote: boolean) => `${newNote ? 'The note is saved, but ' : ''}${count(n, 'photo', 'photos')} didn't upload.`
/** The names of who added a note's photos, each once, in photo order. */
const addedByWords = (names: string[]) => `Photos by ${[...new Set(names)].join(', ')}`

/**
 * Shrinks picked photos one after another (memory on older phones), up to `room`, so one that can't be read is refused
 * when it is picked. Shared by the add form and Add photo on a saved note.
 */
async function shrinkPicked(files: File[], room: number) {
  const added: Blob[] = []
  const refused: string[] = []
  for (const file of files.slice(0, room)) {
    try {
      added.push(await shrinkPhoto(file))
    } catch {
      refused.push(file.name || 'A photo')
    }
  }
  const extra = [files.length > room ? `Up to ${MAX_CAR_NOTE_PHOTOS} photos a note.` : '', ...refused.map((name) => `${name} couldn't be read. Try another.`)]
  return { added, extra: extra.filter(Boolean) }
}

/** A file picker drawn as a secondary button (the label is what is tapped, so it takes the has-* forms of focus and off). */
const LABEL_BTN = `${BTN} inline-flex cursor-pointer items-center gap-2 has-focus-visible:outline-2 has-focus-visible:outline-brand-text has-disabled:cursor-default has-disabled:opacity-50`

interface Props {
  rego: string
  /** The car is in the yard now: only then can a note be added (the notes of a car that left are still listed). */
  inYard: boolean
  /** Show nothing at all when the car has no notes (History, for a car that has left the yard). */
  hideWhenEmpty?: boolean
  /** Folded under a line that says how many there are ("Notes and photos, 4"): the Office's job pop-up. */
  folded?: boolean
}

/** Photos that didn't go up after the note was saved: the person retries just those, or skips them. */
interface Pending {
  noteId: string
  files: Blob[]
  error: string | null
  /** Photos of a note just written (the note is saved, but...), not ones added to a saved note later. */
  newNote: boolean
}

/**
 * A car's Notes and photos (Phase 16; Phase 38 made it everything written about the car): car notes (damage, where it has been,
 * anything people need to know, up to 3 photos), a job's finish note and photos, and handover notes, newest first, each saying where it
 * came from. Shown in the car's panel, in the Office's job pop-up (folded) and in the car's history. Only car notes are added to or deleted here;
 * a job's photos are deleted by the same people as on the job, and a handover note is never deleted. Loaded when the car is opened and
 * after each change (no Realtime); a load that fails says so.
 */
export default function CarNotes({ rego, inYard, hideWhenEmpty = false, folded = false }: Props) {
  const { me, store, authKind } = useApp()
  const taskPhotoRemoval = useTaskPhotoRemoval()
  const meId = me?.id
  const [notes, setNotes] = useState<CarPanelNote[] | null>(null)
  const [loadFailed, setLoadFailed] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  /** Photo files a delete left in storage, kept so "Try removing the photos again" can send just those. */
  const [leftover, setLeftover] = useState<string[]>([])
  /** Counts each load for this car and person; a response from an earlier one is ignored. */
  const generation = useRef(0)
  const keepIt = useRef<HTMLButtonElement>(null)
  const deleteButtons = useRef(new Map<string, HTMLButtonElement>())
  const returnFocusTo = useRef<string | null>(null)
  const heading = useRef<HTMLHeadingElement>(null)
  const addButton = useRef<HTMLButtonElement>(null)
  const retryButton = useRef<HTMLButtonElement>(null)
  /**
   * Where focus goes once the next render is done and nothing is busy: the control it was on is gone or disabled by
   * then (Add a note is hidden while photos wait, Add photo is disabled while one uploads). The heading if it's missing.
   */
  const focusNext = useRef<(() => HTMLElement | null) | null>(null)

  useEffect(() => {
    if (busy || !focusNext.current) return
    ;(focusNext.current() ?? heading.current)?.focus()
    focusNext.current = null
  })

  const load = useCallback(
    async (mine: number) => {
      if (!meId) return
      try {
        const list = await store.carPanelNotes(meId, rego)
        if (mine !== generation.current) return
        setNotes(list)
        setLoadFailed(null)
        return list
      } catch (e) {
        if (mine === generation.current) setLoadFailed(words(e))
      }
    },
    [store, meId, rego],
  )
  const reload = () => load(generation.current)

  useEffect(() => {
    const counter = generation
    const mine = ++counter.current
    // Promise.resolve().then so a store without these methods fails quietly instead of throwing here.
    // Another car or person: nothing of the last one stays on screen while this one loads (or fails to).
    void Promise.resolve().then(() => {
      if (mine !== generation.current) return
      setNotes(null)
      setLoadFailed(null)
      setLeftover([])
      return load(mine)
    })
    return () => void counter.current++
  }, [load])

  // The confirmation takes focus; closing it with Keep it gives focus back to that note's Delete button.
  useEffect(() => {
    if (confirming) keepIt.current?.focus()
    else if (returnFocusTo.current) {
      deleteButtons.current.get(returnFocusTo.current)?.focus()
      returnFocusTo.current = null
    }
  }, [confirming])

  if (!me) return null
  if (hideWhenEmpty && notes?.length === 0 && !adding && !pending) return null

  /** Focus on that note's Add photo once it's back, or the heading if the note is full (no Add photo then). */
  const focusAddPhoto = (noteId: string) => (focusNext.current = () => document.getElementById(`add-photo-${noteId}`))

  /**
   * Sends the photos, then reloads the list. Photos that failed wait for Retry or Skip, with focus on Retry, unless the
   * reload shows the note full (someone else's photos landed meanwhile): then a retry can't work, so say that instead.
   */
  async function uploadPhotos(noteId: string, files: Blob[], newNote: boolean) {
    setStatus(KEEP_OPEN_WORDS)
    const result = await store.addCarNotePhotos(me!.id, noteId, files)
    const n = result.failed.length
    setPending(n ? { noteId, files: result.failed, error: result.error, newNote } : null)
    if (n) setStatus(pendingWords(n, newNote))
    const now = (await reload())?.find((x) => x.source === 'car' && x.id === noteId)
    if (n && now && notePhotoRoom(now) === 0) {
      setPending(null)
      setStatus(`${pendingWords(n, newNote)} ${NOTE_FULL_WORDS}`)
      focusNext.current = () => null
    } else if (n) focusNext.current = () => retryButton.current
    return result
  }

  /** Add photo on a saved note: anyone signed in, any note with room, any time (decided 4 Dec 2026). */
  async function addLater(note: CarPanelNote, files: File[]) {
    setBusy(true)
    setProblem(null)
    try {
      const { added, extra } = await shrinkPicked(files, notePhotoRoom(note))
      const result = added.length ? await uploadPhotos(note.id, added, false) : { failed: [] }
      if (!result.failed.length) {
        setStatus([added.length ? `${count(added.length, 'photo', 'photos')} added.` : '', ...extra].filter(Boolean).join(' '))
        focusAddPhoto(note.id)
      }
    } catch (err) {
      setProblem(words(err))
    } finally {
      setBusy(false)
    }
  }

  async function save(e: FormEvent<HTMLFormElement>, shrunk: Blob[]) {
    e.preventDefault()
    const body = String(new FormData(e.currentTarget).get('body') ?? '')
    const refused = carNoteProblem(body)
    if (refused) return setProblem(refused)
    setBusy(true)
    setProblem(null)
    try {
      const id = await store.addCarNote(me!.id, rego, body)
      setAdding(false)
      if (!shrunk.length) await reload()
      const result = shrunk.length ? await uploadPhotos(id, shrunk, true) : { failed: [] }
      if (!result.failed.length) {
        setStatus(`Note saved${shrunk.length ? ` with ${count(shrunk.length, 'photo', 'photos')}` : ''}.`)
        focusNext.current = () => addButton.current
      }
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
      const result = await uploadPhotos(pending.noteId, pending.files, pending.newNote)
      if (!result.failed.length) {
        setStatus('Photos added.')
        if (pending.newNote) focusNext.current = () => addButton.current
        else focusAddPhoto(pending.noteId)
      }
    } finally {
      setBusy(false)
    }
  }

  function skip() {
    setStatus(`${pending && pending.files.length === 1 ? 'A photo was' : `${pending?.files.length} photos were`} not added.`)
    setPending(null)
    // Add a note comes back with the next render (not on a car that has left the yard: the heading then).
    focusNext.current = () => addButton.current
  }

  async function remove(note: CarPanelNote) {
    setBusy(true)
    try {
      const { notRemoved } = await store.deleteCarNote(me!.id, note.id)
      // Gone from the list now, so a reload that fails can't leave a deleted note on screen.
      setNotes((list) => list && list.filter((n) => !(n.source === 'car' && n.id === note.id)))
      setLeftover((paths) => [...paths, ...notRemoved])
      setStatus(notRemoved.length ? `Note deleted. ${count(notRemoved.length, 'photo', 'photos')} couldn't be removed from storage.` : 'Note deleted.')
      setProblem(null)
      setConfirming(null)
      await reload()
      heading.current?.focus()
    } catch (err) {
      setProblem(words(err))
    } finally {
      setBusy(false)
    }
  }

  async function removeLeftovers() {
    setBusy(true)
    try {
      const still = await store.removeCarNoteFiles(leftover)
      setLeftover(still)
      setStatus(still.length ? `${count(still.length, 'photo', 'photos')} still couldn't be removed from storage.` : 'The photos were removed.')
    } finally {
      setBusy(false)
    }
  }

  /** A job's photo deleted from the enlarged view: the list is read again so the photo goes from here too. */
  async function removeJobPhoto(path: string) {
    const notRemoved = await taskPhotoRemoval?.remove(path)
    if (notRemoved) await reload()
    return notRemoved ?? null
  }

  const headingId = `car-notes-${rego}`
  const count_ = notes?.length
  const addNote = inYard && !adding && !pending && (
    <button ref={addButton} type="button" className={`${BTN} inline-flex min-h-11 items-center gap-1`} onClick={() => (setAdding(true), setStatus(''), setProblem(null))} disabled={busy}>
      <Plus className="size-4" aria-hidden />
      Add a note
    </button>
  )

  const rest = (
    <>
      <p role="status" className="text-sm text-ink-muted empty:hidden">
        {status}
      </p>
      {loadFailed && (
        <p role="alert" className="text-sm text-alert">
          Notes couldn't load. {loadFailed}
        </p>
      )}
      {!adding && problem && (
        <p role="alert" className="text-sm text-alert">
          {problem}
        </p>
      )}

      {leftover.length > 0 && (
        <div className="space-y-2 rounded-sm border border-line bg-surface-alt p-3">
          <p>{count(leftover.length, 'photo', 'photos')} couldn't be removed from storage.</p>
          <button type="button" className={`${BTN} min-h-11`} onClick={() => void removeLeftovers()} disabled={busy}>
            Try removing the photos again
          </button>
        </div>
      )}

      {pending && !adding && (
        <div className="space-y-2 rounded-sm border border-line bg-surface-alt p-3">
          {pending.error && !busy && (
            <p role="alert" className="text-sm text-alert">
              {pending.error}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${BTN} min-h-11`} onClick={skip} disabled={busy}>
              Skip photos
            </button>
            <button ref={retryButton} type="button" className={`${BTN_MAIN} min-h-11`} onClick={() => void retry()} disabled={busy}>
              {busy ? 'Saving…' : 'Retry photos'}
            </button>
          </div>
        </div>
      )}

      {adding && <NoteForm rego={rego} busy={busy} problem={problem} demo={authKind === 'pick'} onSave={save} onBack={() => (setAdding(false), setProblem(null), (focusNext.current = () => addButton.current))} />}

      {notes?.length === 0 && !adding && <p className="text-ink-muted">No notes for this car.</p>}
      {notes && notes.length > 0 && (
        <ul className="space-y-3">
          {notes.map((n) => {
            const isNote = n.source === 'car'
            const body = n.body ?? ''
            return (
              <li key={`${n.source}-${n.id}`} className="min-w-0 space-y-1 border-l-2 border-line pl-3">
                <p className="text-sm font-semibold">{panelSourceWords(n)}</p>
                <p className="text-sm text-ink-muted">
                  {n.authorName}, {when(n.at)}
                </p>
                {body && <p className="break-words whitespace-pre-wrap">{body}</p>}
                {n.photoPaths.length > 0 && (
                  <PhotoStrip
                    paths={n.photoPaths}
                    what={isNote ? `note on ${rego}` : `${panelSourceWords(n).toLowerCase()} on ${rego}`}
                    sign={isNote ? store.carNotePhotoUrls : store.photoUrls}
                    removal={isNote ? undefined : taskPhotoRemoval && { ...taskPhotoRemoval, remove: removeJobPhoto }}
                  />
                )}
                {isNote && n.photoAddedBy.length > 0 && <p className="text-sm text-ink-muted">{addedByWords(n.photoAddedBy)}</p>}
                {isNote && !adding && !pending && (notePhotoRoom(n) > 0 ? <AddPhoto id={`add-photo-${n.id}`} body={body} busy={busy} onPick={(files) => void addLater(n, files)} /> : <p className="text-sm text-ink-muted">{NOTE_FULL_WORDS}</p>)}
                {isNote &&
                  canDeleteCarNote(me) &&
                  (confirming === n.id ? (
                    <div role="group" aria-label="Delete this note?" className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-sm">Delete this note{n.photoPaths.length ? ' and its photos' : ''}?</span>
                      <button ref={keepIt} type="button" className={`${BTN} min-h-11`} onClick={() => ((returnFocusTo.current = n.id), setConfirming(null))} disabled={busy}>
                        Keep it
                      </button>
                      <button type="button" className={BTN_DANGER_FINAL} onClick={() => void remove(n)} disabled={busy}>
                        {busy ? 'Deleting…' : 'Delete note'}
                      </button>
                    </div>
                  ) : (
                    <button ref={(el) => void (el ? deleteButtons.current.set(n.id, el) : deleteButtons.current.delete(n.id))} type="button" className={`${BTN_QUIET_DANGER} inline-flex items-center gap-1 text-sm`} aria-label={`Delete note: ${body.slice(0, 40)}`} onClick={() => (setConfirming(n.id), setStatus(''))}>
                      <Trash2 className="size-4" aria-hidden />
                      Delete
                    </button>
                  ))}
              </li>
            )
          })}
        </ul>
      )}
    </>
  )

  if (folded)
    return (
      <details className="min-w-0 rounded-md border border-line bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center px-3 py-2 [&::-webkit-details-marker]:hidden">
          <h3 id={headingId} ref={heading} tabIndex={-1} className="font-display text-base font-semibold outline-none">
            Notes and photos{count_ ? `, ${count_}` : ''}
          </h3>
        </summary>
        <div className="min-w-0 space-y-3 p-3">
          {addNote && <div>{addNote}</div>}
          {rest}
        </div>
      </details>
    )
  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-3 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={headingId} ref={heading} tabIndex={-1} className="font-display text-lg font-semibold outline-none">
          Notes and photos
        </h3>
        {addNote}
      </div>
      {rest}
    </section>
  )
}

interface FormProps {
  rego: string
  busy: boolean
  problem: string | null
  demo: boolean
  onSave: (e: FormEvent<HTMLFormElement>, photos: Blob[]) => void
  onBack: () => void
}

/** The add form: the text with its count, up to 3 photos with previews, Save. Mount it to open it. */
function NoteForm({ rego, busy, problem, demo, onSave, onBack }: FormProps) {
  const [text, setText] = useState('')
  const [picked, setPicked] = useState<{ blob: Blob; url: string }[]>([])
  const [reading, setReading] = useState(false)
  const [photoNote, setPhotoNote] = useState('')
  const field = useRef<HTMLTextAreaElement>(null)
  const photos = picked.map((p) => p.blob)
  const latest = useRef(picked)
  useEffect(() => void (latest.current = picked))

  useEffect(() => field.current?.focus(), [])
  // The preview links are released when the form closes.
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

  /** Photos are shrunk one after another as they are picked (memory on older phones), so one that can't be read is refused here. */
  async function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const fresh = Array.from(e.target.files ?? [])
    e.target.value = ''
    setReading(true)
    const { added, extra } = await shrinkPicked(fresh, MAX_CAR_NOTE_PHOTOS - picked.length)
    const previews = added.map((blob) => ({ blob, url: URL.createObjectURL(blob) }))
    const total = latest.current.length + previews.length
    setPicked((list) => [...list, ...previews])
    setReading(false)
    setPhotoNote([`${count(total, 'photo', 'photos')} added.`, ...extra].join(' '))
  }

  function removePhoto(i: number) {
    URL.revokeObjectURL(picked[i].url)
    const rest = picked.filter((_, j) => j !== i)
    setPicked(rest)
    setPhotoNote(`Photo removed. ${count(rest.length, 'photo', 'photos')} left.`)
  }

  return (
    <form aria-label={`Add a note to ${rego}`} onSubmit={(e) => onSave(e, photos)} className="space-y-3">
      <label className="grid gap-1">
        <span className="label">Note</span>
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
            <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={addPhotos} disabled={picked.length >= MAX_CAR_NOTE_PHOTOS || reading} />
          </label>
          <label className={LABEL_BTN}>
            <Images className="size-5" aria-hidden />
            <span>Choose from gallery</span>
            <input type="file" accept="image/*" multiple className="sr-only" onChange={addPhotos} disabled={picked.length >= MAX_CAR_NOTE_PHOTOS || reading} />
          </label>
        </div>
        {picked.length > 0 && (
          <ul aria-label="Photos to add" className="flex flex-wrap gap-2">
            {picked.map((p, i) => (
              <li key={p.url} className="relative">
                <img src={p.url} alt="" width={64} height={64} className="size-16 rounded-sm border border-line object-cover" />
                <button type="button" aria-label={`Remove photo ${i + 1}`} onClick={() => removePhoto(i)} className="absolute -top-2 -right-2 grid size-6 place-items-center rounded-full border border-line bg-surface before:absolute before:-inset-2.5 before:content-[''] hover:border-ink">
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
        <button type="submit" className={`${BTN_MAIN} min-h-11`} disabled={busy || reading}>
          {busy ? 'Saving…' : 'Save note'}
        </button>
      </div>
    </form>
  )
}

/**
 * Add photo on a saved note with room for more. One button: the phone offers the camera or the gallery. The photos go
 * through the same shrinking as the add form's, then up straight away.
 */
function AddPhoto({ id, body, busy, onPick }: { id: string; body: string; busy: boolean; onPick: (files: File[]) => void }) {
  function picked(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (files.length) onPick(files)
  }
  return (
    <label className={`${LABEL_BTN} mt-1`}>
      <Camera className="size-5" aria-hidden />
      <span>Add photo</span>
      <input id={id} type="file" accept="image/*" multiple className="sr-only" aria-label={`Add photo to note: ${body.slice(0, 40)}`} onChange={picked} disabled={busy} />
    </label>
  )
}
