import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { useState } from 'react'
import { Link } from 'react-router'
import ActivityFeed from '../components/ActivityFeed.tsx'
import FinishDialog from '../components/FinishDialog.tsx'
import Fold from '../components/Fold.tsx'
import HandOverDialog from '../components/HandOverDialog.tsx'
import NowCard, { NOW_BUTTON, NOW_QUIET } from '../components/NowCard.tsx'
import PageHead from '../components/PageHead.tsx'
import TaskCard, { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import YourDay from '../components/YourDay.tsx'
import type { AppState, DataStore } from '../data/store.ts'
import { activityLinesFor } from '../domain/activity.ts'
import { moveStops } from '../domain/jobs.ts'
import { can, canHandOver } from '../domain/permissions.ts'
import { doneToday, jobOnTheGo, nowTask, workQueue as queue, type FinishDetails } from '../domain/queue.ts'
import { jobStats } from '../domain/reports.ts'
import type { Task } from '../domain/types.ts'
import { useFocusJob } from '../lib/focus.ts'
import { shrinkPhoto } from '../lib/photos.ts'
import { useStatus } from '../lib/useStatus.ts'
import { YARD_TZ } from '../lib/time.ts'
import { useApp, useMe } from '../state.tsx'

interface PendingPhotos {
  id: string
  name: string
  files: Blob[]
}

const title = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`
/** A job in a sentence: its rego, or its type for a job with no car ("GBA202 paused. You're on Move car."). */
const short = (t: Task) => t.rego ?? t.type
const FEED_LINES = 6

/** A groomer's page (My jobs), phone-first: Now (the dark panel while a job is on the go), Your day, Up next, then Done today and Recent activity; on a laptop the last two and Your day are a right-hand column. */
export default function GroomerDashboard() {
  const { state, now, act, busy, error, clearError, authKind } = useApp()
  const me = useMe()
  const [said, say] = useStatus()
  const focusJob = useFocusJob()
  // The id of the task being finished, so the dialog never reopens on a different task.
  const [finishingId, setFinishingId] = useState<string | null>(null)
  // A finished job whose photos haven't all gone up: the dialog stays on "Retry photos" so none are lost silently.
  const [pending, setPending] = useState<PendingPhotos | null>(null)
  // The id of the job being handed over (Can't finish), so the dialog never reopens on a different one.
  const [handingId, setHandingId] = useState<string | null>(null)
  const handing = state.tasks.find((t) => t.id === handingId && canHandOver(me, t))
  const current = nowTask(state.tasks, state.staff, me.id, now)
  const rest = queue(state.tasks, state.staff, me.id, now).filter((t) => t.id !== current?.id)
  // Their paused jobs (Phase 38) sit under Now; every other waiting job is Up next.
  const paused = rest.filter((t) => t.pausedAt)
  const upNext = rest.filter((t) => !t.pausedAt)
  const done = doneToday(state.tasks, now, me.id)
  const isGroomer = can(me, 'startTask')
  const day = {
    done: done.length,
    onTheGo: current?.status === 'in_progress' ? 1 : 0,
    // Everything queued for them or for Any groomer, the Now card included.
    waiting: upNext.length + paused.length + (current?.status === 'queued' ? 1 : 0),
    avgJobMin: jobStats(done).avgJobMin,
  }
  const feed = activityLinesFor(state.log, state.tasks, state.staff, me.id, FEED_LINES)
  // The Now card is the suggested job; with nothing in progress every Up next card has the same button, so they can pick another. Their own queued job is started; an Any-groomer job is claimed (assigned to them and started).
  const start = async (t: Task, write: Parameters<typeof act>[0], message: string) => {
    // Starting another job pauses the one on the go without a question; the line says so (Phase 38).
    const other = jobOnTheGo(state.tasks, me.id)
    if (await act(write)) {
      say(other && other.id !== t.id ? `${short(other)} paused. You're on ${short(t)}.` : `${message} ${title(t)}.`)
      focusJob(t.id)
    }
  }
  // `named` adds the job to the button's accessible name ("Start: Groom car GBA101"), for a card that isn't the Now card.
  const takeButton = (t: Task, className: string, named = false) => {
    if (!isGroomer || t.status !== 'queued' || (t.assignedTo !== null && t.assignedTo !== me.id)) return null
    const claim = t.assignedTo === null
    const words = claim ? "I'm on it" : t.pausedAt ? 'Resume' : 'Start'
    return (
      <button
        type="button"
        className={className}
        aria-label={named ? `${words}: ${title(t)}` : undefined}
        onClick={() => void start(t, (store) => (claim ? store.claimTask(me.id, t.id) : store.startTask(me.id, t.id)), claim ? "You're on" : t.pausedAt ? 'Resumed' : 'Started')}
      >
        {words}
      </button>
    )
  }

  // Can't finish: on a job in progress or paused (both are started, canHandOver's call).
  const cantFinish = (t: Task, className: string) =>
    canHandOver(me, t) && (
      <button type="button" className={className} onClick={() => (clearError(), setHandingId(t.id))}>
        Can't finish<span className="sr-only">: {title(t)}</span>
      </button>
    )

  async function handOver(to: string | null, note: string | null) {
    if (!handing) return
    const t = handing
    if (!(await act((store) => store.handOverTask(me.id, t.id, to, note)))) return
    const who = to ? (state.staff.find((s) => s.id === to)?.name ?? 'them') : 'anyone free'
    setHandingId(null)
    say(`Handed over ${title(t)} to ${who}.`)
    focusJob(null)
  }

  /** Runs a write; true when it went through (act counts a save whose refresh failed as through, so it isn't done twice). */
  async function wrote(write: (store: DataStore) => Promise<AppState>): Promise<boolean> {
    return (await act(write)) !== null
  }

  /** Uploads one photo at a time. What is left to send (none when all went) stays in `pending` for Retry photos. */
  async function uploadPhotos(job: PendingPhotos) {
    let files = job.files
    while (files.length && (await wrote((store) => store.addTaskPhotos(me.id, job.id, [files[0]])))) files = files.slice(1)
    if (files.length) return setPending({ ...job, files })
    say(`Finished ${job.name}.`)
    setPending(null)
    setFinishingId(null)
  }

  async function finish(details: FinishDetails, photos: File[]) {
    if (!current) return
    const id = current.id
    const name = title(current)
    let shrunk: Blob[]
    try {
      // Shrunk (and location data dropped) before anything is sent, so a bad photo stops the finish.
      shrunk = await Promise.all(photos.map(shrinkPhoto))
    } catch (e) {
      await act(() => Promise.reject(e))
      return
    }
    if (!(await wrote((store) => store.finishTask(me.id, id, details)))) return
    // The card moves to Done today, which is folded unless they opened it.
    focusJob(id)
    if (!shrunk.length) {
      setFinishingId(null)
      say(`Finished ${name}.`)
      return
    }
    // Finished: the dialog stays, holding the photos, until they are all up or the groomer skips them.
    const job = { id, name, files: shrunk }
    setPending(job)
    await uploadPhotos(job)
  }

  function skipPhotos() {
    if (!pending) return
    const n = pending.files.length
    say(`Finished ${pending.name}. ${n === 1 ? 'A photo was' : `${n} photos were`} not added.`)
    setPending(null)
    setFinishingId(null)
  }

  return (
    <div className="mx-auto grid max-w-6xl gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <PageHead quiet title={isGroomer ? 'My jobs' : "Groomers' jobs"} note={format(new TZDate(now, YARD_TZ), 'EEEE d MMM, h:mm aaa')} />
        <p role="status" className="font-semibold empty:sr-only">
          {said}
        </p>
        {!isGroomer && (
          <p className="flex flex-wrap items-center gap-3 rounded-md border border-line bg-surface p-3 text-sm text-ink-muted">
            You're seeing the groomers' screen. Only a groomer can start and finish jobs.
            <Link to="/office" className={`${BTN} inline-flex min-h-11 items-center`}>
              Back to Office
            </Link>
          </p>
        )}

        <section aria-labelledby="now-heading" data-tour="now" className="space-y-3">
          {current?.status === 'in_progress' ? (
            // The job they are on is the dark panel with one big Finish button (Phase 32).
            <NowCard task={current} headingId="now-heading">
              {isGroomer && (
                <button type="button" className={NOW_BUTTON} onClick={() => setFinishingId(current.id)}>
                  Finish
                </button>
              )}
              {cantFinish(current, NOW_QUIET)}
            </NowCard>
          ) : (
            <>
              <h2 id="now-heading" className="label">
                Now
              </h2>
              {current ? (
                <TaskCard task={current} big>
                  {takeButton(current, `${BTN_MAIN} min-h-12 w-full text-lg`)}
                  {cantFinish(current, `${BTN} w-full`)}
                </TaskCard>
              ) : (
                <p className="rounded-lg border border-line bg-surface p-4 font-display text-xl">Nothing waiting. Nice.</p>
              )}
            </>
          )}
        </section>

        {/* Phones: Your day sits under Now. Laptops have it in the right-hand column, under Done today. */}
        {isGroomer && <YourDay {...day} className="lg:hidden" />}

        {paused.length > 0 && (
          <section aria-labelledby="paused-heading" className="space-y-3">
            <h2 id="paused-heading" className="label">
              Paused ({paused.length})
            </h2>
            <ul className="space-y-3">
              {paused.map((t) => (
                <li key={t.id}>
                  <TaskCard task={t}>
                    {takeButton(t, `${BTN_MAIN} w-full`, true)}
                    {cantFinish(t, `${BTN} w-full`)}
                  </TaskCard>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="next-heading" className="space-y-3">
          <h2 id="next-heading" className="label">
            Up next ({upNext.length})
          </h2>
          {upNext.length ? (
            <ol className="space-y-3">
              {upNext.map((t) => (
                <li key={t.id}>
                  <TaskCard task={t}>{takeButton(t, `${BTN} w-full`, true)}</TaskCard>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-ink-muted">Nothing else in the queue.</p>
          )}
        </section>
      </div>

      {/* Right-hand column on a laptop; on a phone it stacks under the page (Your day is already under Now there). */}
      <aside aria-label="Done today, your day and recent activity" className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-4">
        <Fold
          id="groomer-done"
          person={me.id}
          title="Done today"
          count={done.length}
          summary={day.avgJobMin === null ? done.map((t) => t.rego ?? t.type).join(', ') : `Average ${day.avgJobMin} min`}
        >
          {done.length ? (
            <ul className="space-y-3">
              {done.map((t) => (
                <li key={t.id}>
                  <TaskCard task={t} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-muted">Nothing finished yet today.</p>
          )}
        </Fold>
        {isGroomer && <YourDay {...day} className="max-lg:hidden" />}
        <Fold id="groomer-activity" person={me.id} title="Recent activity">
          <ActivityFeed now={now} lines={feed} bare />
        </Fold>
      </aside>

      {handing && <HandOverDialog task={handing} title={title(handing)} staff={state.staff} tasks={state.tasks} error={error} busy={busy} onDone={(to, note) => void handOver(to, note)} onClose={() => setHandingId(null)} />}

      {/* Closes by itself if the task is cancelled or finished from another tab meanwhile. */}
      {(pending || (current?.id === finishingId && current.status === 'in_progress')) && (
        <FinishDialog
          title={pending?.name ?? title(current!)}
          fill={current && (current.type === 'Fill tank' || (current.type === 'Groom car' && current.fuel)) ? { asked: current.fuel ?? null } : undefined}
          moves={current && !pending ? moveStops(current, state.cars, state.yards) : undefined}
          error={error}
          demo={authKind === 'pick'}
          busy={busy}
          retryPhotos={pending ? { count: pending.files.length, onRetry: () => void uploadPhotos(pending), onSkip: skipPhotos } : undefined}
          onDone={finish}
          onClose={() => (pending ? skipPhotos() : setFinishingId(null))}
        />
      )}
    </div>
  )
}
