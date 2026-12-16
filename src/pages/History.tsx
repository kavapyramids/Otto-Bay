import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { ArrowLeft, Download, Flag } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import CarNotes from '../components/CarNotes.tsx'
import Fold from '../components/Fold.tsx'
import PageHead from '../components/PageHead.tsx'
import PhotoThumbs from '../components/PhotoThumbs.tsx'
import { BTN, RegoPlate } from '../components/TaskCard.tsx'
import { CAR_ACTIONS, type LogEntry } from '../data/store.ts'
import { carSummary, doerWord, groupByDay, historyCsv, historyLines, isOldType, sentFrom, KIND_LABEL, readFilters, toQuery, writeFilters, type HistoryFilters, type HistoryRow } from '../domain/history.ts'
import { credentialLines } from '../domain/credentialLog.ts'
import { layoutChangeLines, type LayoutChange } from '../domain/layoutHistory.ts'
import { canExportHistory, canSeeSignInChanges, isWorker, staffName, visibleStaff } from '../domain/permissions.ts'
import { OLD_TASK_TYPES, TASK_TYPES, type TaskType } from '../domain/types.ts'
import { YARD_TZ } from '../lib/time.ts'
import { words } from '../lib/words.ts'
import { useApp, useMe } from '../state.tsx'

const dayId = (label: string) => `history-day-${label.replace(/\s+/g, '-')}`
const when = (iso: string) => format(new TZDate(iso, YARD_TZ), 'EEE d MMM yyyy, h:mm aaa')

/** Everyone's job history (Phase 6): filters live in the URL, rows load 50 at a time, managers export CSV. */
export default function History() {
  const { state, store, now } = useApp()
  const me = useMe()
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const key = writeFilters(filters).toString()
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [page, setPage] = useState(0)
  const [more, setMore] = useState(false)
  // Which page of which filters is on screen; anything else is still loading.
  const [loadedFor, setLoadedFor] = useState<string | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [downloadFailed, setDownloadFailed] = useState<string | null>(null)
  // A new filter starts again at the first page.
  const [shownKey, setShownKey] = useState(key)
  if (shownKey !== key) {
    setShownKey(key)
    setPage(0)
    setRows([])
  }

  const loading = loadedFor !== `${key}#${page}`

  useEffect(() => {
    let live = true
    store.loadHistory(toQuery(readFilters(new URLSearchParams(key))), page, me.id).then(
      (r) => {
        if (!live) return
        // A job logged while they were reading shifts the pages along, so the next page can repeat a row.
        setRows((before) => (page === 0 ? r.rows : [...before, ...r.rows.filter((n) => !before.some((b) => b.id === n.id))]))
        setMore(r.more)
        setFailed(null)
        setLoadedFor(`${key}#${page}`)
      },
      (e: unknown) => {
        if (!live) return
        setFailed(words(e))
        setLoadedFor(`${key}#${page}`)
      },
    )
    return () => {
      live = false
    }
  }, [key, page, store, me.id])

  // The form shows a draft, so typing never waits on the URL; a URL change from elsewhere (Clear filters, a
  // History link) replaces the draft.
  const [draft, setDraft] = useState(filters)
  const [seenKey, setSeenKey] = useState(key)
  if (seenKey !== key) {
    setSeenKey(key)
    if (key !== writeFilters(draft).toString()) setDraft(filters)
  }
  const set = (next: Partial<HistoryFilters>) => {
    const f = { ...draft, ...next }
    setDraft(f)
    setParams(writeFilters(f), { replace: true })
  }
  const name = (id: string) => staffName(state.staff, id, 'Someone', me)
  const visible = visibleStaff(state.staff, me)
  const askers = visible.filter((s) => !isWorker(s))
  const groomers = visible.filter(isWorker)

  async function exportCsv() {
    // Every page of the filtered list, not just the ones on screen.
    const all: HistoryRow[] = []
    for (let p = 0; ; p++) {
      const r = await store.loadHistory(toQuery(filters), p, me.id)
      all.push(...r.rows)
      if (!r.more) break
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([historyCsv(all, state.staff, me)], { type: 'text/csv' }))
    link.download = `ottobay-history-${format(new Date(), 'yyyy-MM-dd')}.csv`
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <PageHead title="History" note="Every job, newest first.">
        <div className="flex flex-wrap gap-2">
          <Link to={isWorker(me) ? '/groomer' : '/office'} className={`${BTN} flex min-h-11 items-center gap-2`}>
            <ArrowLeft className="size-4" aria-hidden />
            {isWorker(me) ? 'Back to My jobs' : 'Back to Office'}
          </Link>
          {canExportHistory(me) && (
            <button
              type="button"
              className={`${BTN} flex items-center gap-2`}
              onClick={() => void exportCsv().then(() => setDownloadFailed(null), (e: unknown) => setDownloadFailed(words(e)))}
            >
              <Download className="size-4" aria-hidden />
              Download CSV
            </button>
          )}
        </div>
      </PageHead>

      <form role="search" aria-label="Filter the history" className="grid grid-cols-2 gap-3 rounded-md border border-line bg-surface p-4 sm:grid-cols-3" onSubmit={(e) => e.preventDefault()}>
        <label className="grid gap-1">
          <span className="label">From</span>
          <input type="date" value={draft.from ?? ''} onChange={(e) => set({ from: e.target.value || null })} />
        </label>
        <label className="grid gap-1">
          <span className="label">To</span>
          <input type="date" value={draft.to ?? ''} onChange={(e) => set({ to: e.target.value || null })} />
        </label>
        <label className="grid gap-1">
          <span className="label">Job type</span>
          <select value={draft.type ?? ''} onChange={(e) => set({ type: (e.target.value || null) as TaskType | null })}>
            <option value="">Any job</option>
            {TASK_TYPES.map((t) => (
              <option key={t}>{t}</option>
            ))}
            {/* Retired types stay findable, under their own heading. */}
            <optgroup label="Old job types">
              {OLD_TASK_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </optgroup>
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Who asked</span>
          <select value={draft.askedBy ?? ''} onChange={(e) => set({ askedBy: e.target.value || null })}>
            <option value="">Anyone</option>
            {askers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Person</span>
          <select value={draft.groomer ?? ''} onChange={(e) => set({ groomer: e.target.value || null })}>
            <option value="">Everyone</option>
            {groomers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="grid gap-1">
          <span className="label">Rego</span>
          <input
            value={draft.rego ?? ''}
            maxLength={8}
            className="font-mono uppercase"
            onChange={(e) => set({ rego: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') || null })}
          />
        </label>
        <label className="flex min-h-11 items-center gap-2 self-end">
          <input type="checkbox" checked={draft.flagged} className="size-5 accent-alert" onChange={(e) => set({ flagged: e.target.checked })} />
          Flagged only
        </label>
        {key && (
          <button type="button" className="col-span-full inline-flex min-h-11 items-center justify-self-start text-sm underline" onClick={() => setParams({}, { replace: true })}>
            Clear filters
          </button>
        )}
      </form>

      {filters.rego && state.cars.some((c) => c.rego === filters.rego) && <CarHistory key={filters.rego} rego={filters.rego} />}
      {/* A car that has left the yard keeps its Notes (shown only when it has some). */}
      {filters.rego && !state.cars.some((c) => c.rego === filters.rego) && <CarNotes key={filters.rego} rego={filters.rego} inYard={false} hideWhenEmpty />}

      {canSeeSignInChanges(me) && <SignInChanges />}
      <LayoutChanges />

      {failed && (
        <p role="alert" className="font-semibold text-alert">
          The history couldn't load. {failed}
        </p>
      )}
      {downloadFailed && (
        <p role="alert" className="font-semibold text-alert">
          The CSV couldn't download. {downloadFailed}
        </p>
      )}
      {rows.length ? (
        <ol aria-label="Past jobs" className="space-y-6">
          {groupByDay(rows, now).map((day) => (
            <li key={day.label}>
              <section aria-labelledby={dayId(day.label)}>
                <h2 id={dayId(day.label)} className="mb-3 font-display text-xl font-semibold">
                  {day.label}
                </h2>
                <ol className="space-y-3">
                  {day.rows.map((r) => (
                    <li key={r.id}>
                      <article aria-label={`${r.type ?? 'Sorted it myself'}${r.rego ? ` ${r.rego}` : ''}`} className="rounded-md border border-line bg-surface p-3">
                        <p className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-mono text-ink-muted">{when(r.at)}</span>
                          <span className={`rounded-full border px-2 text-xs font-semibold ${r.kind === 'done' ? 'border-free text-free' : 'border-line text-ink-muted'}`}>{KIND_LABEL[r.kind]}</span>
                          {isOldType(r.type) && <span className="rounded-full border border-line px-2 text-xs font-semibold text-ink-muted">Old job type</span>}
                          {r.flagged && (
                            <span className="flex items-center gap-1 rounded-full border border-alert px-2 text-xs font-semibold text-alert">
                              <Flag className="size-3" aria-hidden />
                              Flagged
                            </span>
                          )}
                        </p>
                        <p className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="font-display text-lg font-bold">{r.type ?? 'Sorted it myself'}</span>
                          {r.rego && <RegoPlate rego={r.rego} />}
                        </p>
                        <p className="mt-1 text-sm text-ink-muted">
                          {r.kind === 'sorted_myself' ? `${name(r.askedBy)} sorted it themselves` : `Asked by ${name(r.askedBy)}`}
                          {r.groomer && ` · ${doerWord(r.type)} ${name(r.groomer)}`}
                          {r.details && ` · ${r.details}`}
                        </p>
                        {sentFrom(r) && <p className="mt-1 text-sm text-ink-muted">{sentFrom(r)}</p>}
                        {historyLines(r, state.yards).map((line) => (
                          <p key={line} className="mt-1 text-sm">
                            {line}
                          </p>
                        ))}
                        {r.note && <p className="mt-2 border-l-2 border-line pl-2 text-sm">“{r.note}”</p>}
                        {r.kind === 'done' && r.type && <PhotoThumbs task={{ id: r.id, type: r.type, rego: r.rego }} />}
                      </article>
                    </li>
                  ))}
                </ol>
              </section>
            </li>
          ))}
        </ol>
      ) : (
        !loading && !failed && <p className="text-ink-muted">{key ? 'No jobs match these filters.' : 'No past jobs yet.'}</p>
      )}
      {loading && <p role="status" className="text-sm text-ink-muted">Loading…</p>}
      {more && !loading && (
        <button type="button" className={BTN} onClick={() => setPage((p) => p + 1)}>
          Show older jobs
        </button>
      )}
    </div>
  )
}

/**
 * General managers and the admin see who made temporary passwords, chose their own, and reset or removed PINs
 * (credentialLines), from the log the board already has: the last 7 days. On a Supabase board the database sends
 * those rows to nobody else; the demo store has everything, so this check is its only gate.
 */
function SignInChanges() {
  const { state } = useApp()
  const me = useMe()
  const lines = credentialLines(state.log, state.staff, me)
  return (
    <Fold id="history-sign-in" person={me.id} title="Sign-in changes, last 7 days" count={lines.length}>
      {lines.length ? (
        <ul aria-label="Sign-in changes" className="space-y-1 text-sm">
          {lines.map((l) => (
            <li key={l.id}>
              <span className="font-mono text-ink-muted">{when(l.at)}</span> {l.text}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-muted">No passwords or PINs have changed in the last 7 days.</p>
      )}
    </Fold>
  )
}

/**
 * The quiet layout history (Phase 28), for every role: who changed a yard's layout, when, and what. Folded by default, and
 * nothing is requested until the section is first opened. Kept out of the job list and the Office feed on purpose.
 */
function LayoutChanges() {
  const { state } = useApp()
  const me = useMe()
  return (
    <Fold id="history-layout" person={me.id} title="Layout changes" summary="Who changed the yard maps, and what they changed.">
      {(open) => <LayoutChangeList open={open} yards={state.yards} />}
    </Fold>
  )
}

function LayoutChangeList({ open, yards }: { open: boolean; yards: { id: string; name: string }[] }) {
  const { store } = useApp()
  const me = useMe()
  const [rows, setRows] = useState<LayoutChange[]>([])
  const [more, setMore] = useState(false)
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [loaded, setLoaded] = useState(false)
  const asked = useRef(false)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const load = useCallback(
    (before?: number) => {
      setLoading(true)
      setFailed(null)
      store.layoutHistory(me.id, before).then(
        (r) => {
          if (!alive.current) return
          setRows((have) => [...have, ...r.rows.filter((n) => !have.some((h) => h.id === n.id))])
          setMore(r.more)
          setLoaded(true)
          setLoading(false)
        },
        (e: unknown) => {
          if (!alive.current) return
          setFailed(words(e))
          setLoading(false)
        },
      )
    },
    [store, me.id],
  )
  // Nothing is asked until the section is first opened.
  useEffect(() => {
    if (!open || asked.current) return
    asked.current = true
    load()
  }, [open, load])

  return (
    <>
      {failed && (
        <p role="alert" className="font-semibold text-alert">
          The layout changes couldn't load. {failed}
        </p>
      )}
      {rows.length > 0 && (
        <ol aria-label="Layout changes" className="space-y-3 text-sm">
          {rows.map((r) => (
            <li key={r.id}>
              <p>
                <span className="font-mono text-ink-muted">{when(r.at)}</span> <span className="font-semibold">{r.who}</span> in {yards.find((y) => y.id === r.yardId)?.name ?? r.after.yard}
              </p>
              <ul className="list-disc pl-5 text-ink-muted">
                {/* Section names can repeat (only letters are unique), so two lines can read the same: the index keeps their keys apart. */}
                {layoutChangeLines(r.before, r.after).map((line, i) => (
                  <li key={`${i}:${line}`}>{line}</li>
                ))}
              </ul>
            </li>
          ))}
        </ol>
      )}
      {loaded && rows.length === 0 && <p className="text-sm text-ink-muted">No layout changes yet.</p>}
      {/* Mounted from the start (out of sight while empty, never display:none), so the Loading… put into it is announced. */}
      <p role="status" className={loading ? 'text-sm text-ink-muted' : 'sr-only'}>
        {loading ? 'Loading…' : ''}
      </p>
      {failed && !loading && (
        <button type="button" className={`${BTN} min-h-11`} onClick={() => load(rows.at(-1)?.id)}>
          Try again
        </button>
      )}
      {more && !loading && !failed && (
        <button type="button" className={`${BTN} min-h-11`} onClick={() => load(rows.at(-1)?.id)}>
          Show more
        </button>
      )}
    </>
  )
}

const CAR_CHANGE: Partial<Record<LogEntry['action'], string>> = { car_status: 'Status changed', car_saved: 'Added or moved', car_moved: 'Moved', car_removed: 'Removed', car_picked_up: 'Picked up', already_groomed: 'Already groomed' }
/** "Moved to Moorhouse, row 1, bay 4" for a Phase 33 move (its note is where), else the plain words. */
const carChange = (e: LogEntry): string | undefined => {
  if (e.action === 'car_moved' && e.note) return `Moved to ${e.note}`
  // Phase 35: a flag's note says what changed ("Sold", "Not sold", "Unavailable", "Available"); a registration's is the old stock number.
  if (e.action === 'car_flag') return e.note ? `Marked ${e.note.toLowerCase()}` : 'Flag changed'
  if (e.action === 'car_registered') return e.note ? `Registered (it was stock ${e.note})` : 'Registered'
  return CAR_CHANGE[e.action]
}

/** A car's history: when it was last groomed, how often this month, and its status changes. */
function CarHistory({ rego }: { rego: string }) {
  const { state, store, now, me } = useApp()
  const [changes, setChanges] = useState<LogEntry[] | null>(null)
  const [changesFailed, setChangesFailed] = useState(false)
  const summary = carSummary(state.tasks, rego, now)
  const name = (id: string) => staffName(state.staff, id, 'Someone', me)

  useEffect(() => {
    let live = true
    store.carStatusLog(rego, me?.id).then(
      (c) => live && (setChanges(c.filter((e) => CAR_ACTIONS.includes(e.action))), setChangesFailed(false)),
      () => live && setChangesFailed(true),
    )
    return () => {
      live = false
    }
  }, [rego, store, state.cars, me?.id])

  return (
    <section aria-label={`History of ${rego}`} className="space-y-2 rounded-md border border-line bg-surface-alt p-4">
      <p className="flex flex-wrap items-center gap-2">
        <RegoPlate rego={rego} />
        <span>
          {summary.lastGroomed ? `Last groomed ${when(summary.lastGroomed)}.` : 'No groom on record yet.'} Groomed {summary.groomsThisMonth}{' '}
          {summary.groomsThisMonth === 1 ? 'time' : 'times'} this month.
        </span>
      </p>
      {changesFailed && <p role="alert" className="text-sm text-alert">This car's changes couldn't load. Try again in a moment.</p>}
      {changes && changes.length > 0 && (
        <ul aria-label="Car changes" className="space-y-0.5 text-sm text-ink-muted">
          {changes.map((e) => (
            <li key={`${e.at}-${e.staffId}-${e.action}`}>
              {carChange(e)} by {name(e.staffId)}, {when(e.at)}
            </li>
          ))}
        </ul>
      )}
      <CarNotes key={rego} rego={rego} inYard />
    </section>
  )
}
