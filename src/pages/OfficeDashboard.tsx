import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { Ellipsis, Plus, RotateCcw } from 'lucide-react'
import { useEffect, useId, useRef, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSearchParams } from 'react-router'
import ActivityFeed from '../components/ActivityFeed.tsx'
import BoardLane from '../components/BoardLane.tsx'
import Drawer from '../components/Drawer.tsx'
import Fold from '../components/Fold.tsx'
import GroomersPanel from '../components/GroomersPanel.tsx'
import TaskCard, { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import TaskForm from '../components/TaskForm.tsx'
import TodayStrip from '../components/TodayStrip.tsx'
import type { TaskDraft } from '../data/store.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { activityLines, lineText } from '../domain/activity.ts'
import { can, canCancel, canEdit, canManageStaff, canRelease, canResetDemo, staffName } from '../domain/permissions.ts'
import { defaultFor, doneToday, isBooked, isBusy, type LockChoice, type TaskChanges } from '../domain/queue.ts'
import { jobStats, todayJobs, todaySummary } from '../domain/reports.ts'
import type { Priority, Task } from '../domain/types.ts'
import { urgency } from '../domain/urgency.ts'
import { boardLanes, laneLine, markerWord } from '../lib/lanes.ts'
import { focusJob as focusCard, useFocusJob } from '../lib/focus.ts'
import { bookedLabel, lockQuestion, placeInUpNext, updatedMessage } from '../lib/status.ts'
import { YARD_TZ, yardMidnight } from '../lib/time.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useStatus } from '../lib/useStatus.ts'
import { useApp, useMe } from '../state.tsx'

const BTN_44 = `${BTN.replace('px-4', 'px-3')} min-h-11`
const DRAWER_SLOT = 'floating-action-slot'
// The slot above the phone tab bar belongs to App, so it only exists once the page has mounted; React re-reads it then.
const noSubscribe = () => () => {}
const readSlot = () => document.getElementById(DRAWER_SLOT)
const noSlot = () => null

/** The office page (Phase 9, Direction A): today's numbers, the board by groomer, folded extras, recent activity. */
export default function OfficeDashboard() {
  const { state, now, act, busy, error, clearError, store } = useApp()
  const me = useMe()
  // "Reset demo data" shows only while the board holds sample data (the database's demo switch). Off until known, and
  // off if it can't be read: the button wipes the board.
  const [demo, setDemo] = useState(false)
  const isGm = canResetDemo(me)
  useEffect(() => {
    if (!isGm) return
    let live = true
    store.demoMode(me.id).then(
      (on) => live && setDemo(on),
      () => live && setDemo(false),
    )
    return () => {
      live = false
    }
  }, [store, me.id, isGm])
  const [sent, say] = useStatus()
  const focusJob = useFocusJob()
  // The Send a job panel: 'new', the id of the queued job being changed, or closed.
  const [params, setParams] = useSearchParams()
  const askedRego = params.get('rego')
  // Search's "Send a job for GBX123 anyway" lands here with ?rego= and opens the panel filled in. Only a valid rego is used.
  const prefill = askedRego && /^[A-Z0-9]{1,8}$/.test(askedRego) ? askedRego : undefined
  const canSend = can(me, 'createTask')
  const [panel, setPanel] = useState<string | null>(null)
  // A new ?rego= (also while already on this page) opens the panel filled in.
  const [seenRego, setSeenRego] = useState<string | undefined>()
  if (prefill !== seenRego) {
    setSeenRego(prefill)
    if (prefill && canSend) setPanel('new')
  }
  const opener = useRef<{ el: HTMLElement | null; id?: string }>({ el: null })
  const columns = useMedia('(min-width: 640px)')
  const rail = useMedia('(min-width: 1024px)')
  const slot = useSyncExternalStore(noSubscribe, readSlot, noSlot)

  // After the panel closes, focus goes back to the button that opened it (or that job's Edit button if it moved).
  useEffect(() => {
    if (panel !== null) return
    const { el, id } = opener.current
    opener.current = { el: null }
    const target = el?.isConnected ? el : id ? document.getElementById(id) : null
    target?.focus()
  })

  const open = (which: string, e: MouseEvent<HTMLElement>) => {
    opener.current = { el: e.currentTarget, id: which === 'new' ? undefined : `edit-${which}` }
    clearError()
    setPanel(which)
  }

  // Closing without sending drops a ?rego= prefill, so a cancelled one doesn't come back.
  const closePanel = () => {
    setPanel(null)
    if (askedRego) setParams((p) => (p.delete('rego'), p), { replace: true, preventScrollReset: true })
  }

  const queuedAll = state.tasks.filter((t) => t.status === 'queued')
  const editing = panel && panel !== 'new' ? queuedAll.find((t) => t.id === panel) : undefined
  const lanes = boardLanes(state.staff, state.tasks, now)
  const summary = todaySummary(state.tasks, state.staff, now)
  const done = doneToday(state.tasks, now)
  const flagged = state.tasks.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
  const flaggedToday = flagged.some((t) => Date.parse(t.finishedAt!) >= yardMidnight(now).getTime())
  const groomers = state.staff.filter((s) => s.role === 'groomer' && s.active)
  const nameOf = (id: string | null) => staffName(state.staff, id, 'Any groomer')
  const clock = (iso: string) => format(new TZDate(iso, YARD_TZ), 'h:mm aaa')

  /** A job booked for a later day isn't in anyone's queue yet, so it gets "Booked for Tue 1 Dec." instead of a place. */
  function bookedMessage(tasks: Task[], taskId: string) {
    const t = tasks.find((x) => x.id === taskId)
    return t?.scheduledFor && isBooked(t, now) ? `${bookedLabel(t.scheduledFor)}. It joins the board that morning.` : null
  }

  /** "Sent to Eyad. It's number 2 in Eyad's queue." Any groomer has no queue of its own, so no place is given. */
  function placeMessage(tasks: Task[], taskId: string, id: string | null, sentence: (name: string, place: number, busy: boolean) => string) {
    if (id === null) return null
    const place = placeInUpNext(tasks, state.staff, id, taskId, now)
    return sentence(nameOf(id), place, isBusy(tasks, id))
  }

  async function create(draft: TaskDraft, choice?: LockChoice) {
    let taskId: string | null = null
    // The job was made but the board couldn't reload: act carries on as for success, so the form closes (no second tap, no duplicate).
    let stale = false
    const next = await act(async (store) => {
      try {
        const created = await store.createTask(me.id, draft, choice)
        taskId = created.taskId
        return created.state
      } catch (e) {
        stale = e instanceof SavedNotRefreshed
        throw e
      }
    })
    if (!next) return false
    if (askedRego) setParams((p) => (p.delete('rego'), p), { replace: true, preventScrollReset: true })
    if (stale) {
      say('Sent. The board will catch up in a moment.')
    } else if (!taskId) {
      say("Logged: you're sorting it yourself.")
    } else {
      const booked = bookedMessage(next.tasks, taskId)
      const msg = placeMessage(next.tasks, taskId, draft.assignedTo, (name, place, busy) => {
        const first = place === 0 ? (busy ? `It's next in ${name}'s queue.` : "It's up now.") : `It's number ${place + 1} in ${name}'s queue.`
        return `Sent to ${name}. ${first}`
      })
      say(booked ?? msg ?? 'Sent to Any groomer. Any groomer can take it.')
    }
    setPanel(null)
    return true
  }

  async function save(task: Task, changes: TaskChanges) {
    const next = await act((store) => store.updateTask(me.id, task.id, changes, task.editedAt))
    if (!next) return false
    // A priority tap on another card leaves an open edit panel alone.
    if (task.id === panel) setPanel(null)
    say(bookedMessage(next.tasks, task.id) ?? placeMessage(next.tasks, task.id, changes.assignedTo, (name, place, busy) => updatedMessage(name, place, busy)) ?? "Updated. It's for Any groomer.")
    return true
  }

  const changesOf = (t: Task): TaskChanges => ({
    details: t.details,
    rego: t.rego,
    priority: t.priority,
    startBy: t.startBy,
    doneBy: t.doneBy,
    assignedTo: t.assignedTo,
    scheduledFor: t.scheduledFor,
  })

  async function reset() {
    if (window.confirm('Reset the demo? This clears every job and puts the cars back.')) {
      if (await act((store) => store.reset(me.id))) say(null)
    }
  }

  const jobName = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`

  // Cancel, Put back and Give to another groomer each ask first (the same inline question as Turn off on the Staff page).
  const [asking, setAsking] = useState<{ id: string; text: string; yes: string; go: () => Promise<unknown> } | null>(null)
  const askBox = (t: Task) =>
    asking?.id === t.id && (
      <div role="group" aria-label="Are you sure?" className="basis-full space-y-2 rounded-sm bg-overdue-tint p-3">
        <p className="font-semibold">{asking.text}</p>
        <div className="flex flex-wrap gap-2">
          {/* The buttons that were here are gone, so focus starts on the first button of the question and returns to the card on Keep. */}
          <button
            type="button"
            className={BTN_MAIN}
            disabled={busy}
            autoFocus
            onClick={() => void asking.go().finally(() => setAsking(null))}
          >
            {busy ? 'Saving…' : asking.yes}
          </button>
          <button
            type="button"
            className={BTN_44}
            onClick={() => {
              setAsking(null)
              focusCard(t.id)
            }}
          >
            Keep it as it is
          </button>
        </div>
      </div>
    )

  /** Runs a write and, if the store took it, says what happened on the status line. */
  // `focusId` is the job whose card the person was on: focus follows it, or goes to the page heading when it has left (null).
  const doAndSay = async (write: Parameters<typeof act>[0], message: string, focusId: string | null) => {
    if (await act(write)) {
      say(message)
      focusJob(focusId)
    }
  }

  // Cancel hides behind "More", away from Edit, so it isn't hit by mistake.
  const cancelMore = (t: Task) =>
    canCancel(me, t) && (
      <More label={jobName(t)}>
        <button type="button" className={`${BTN_44} border-alert text-alert`} onClick={() =>
            setAsking({ id: t.id, text: `Cancel ${jobName(t)}? It leaves the queue and can't be brought back.`, yes: 'Cancel job', go: () => doAndSay((store) => store.cancelTask(me.id, t.id), `Cancelled ${jobName(t)}.`, null) })
          }
        >
          Cancel job
        </button>
      </More>
    )

  // Tracy and RJ can put a job left in progress back, to the same groomer or another (or Any groomer), then Cancel.
  const release = (t: Task, to: string | null, message: string) => doAndSay((store) => store.releaseTask(me.id, t.id, to), message, t.id)
  const currentActions = (t: Task) =>
    (canRelease(me) || canCancel(me, t)) &&
    (askBox(t) || (
      <>
        {canRelease(me) && (
          <>
            <button
              type="button"
              className={BTN_44}
              onClick={() => setAsking({ id: t.id, text: `Put ${jobName(t)} back in ${nameOf(t.assignedTo)}'s queue?`, yes: 'Put back in queue', go: () => release(t, t.assignedTo, `Put ${jobName(t)} back in the queue.`) })}
            >
              Put back in queue
            </button>
            <select
              aria-label={`Give ${jobName(t)} to another groomer`}
              value=""
              onChange={(e) => {
                const to = e.target.value === 'any' ? null : e.target.value
                setAsking({ id: t.id, text: `Give ${jobName(t)} to ${nameOf(to)}?`, yes: `Give to ${nameOf(to)}`, go: () => release(t, to, `Gave ${jobName(t)} to ${nameOf(to)}.`) })
              }}
              className="min-h-11 w-auto max-w-full"
            >
              <option value="" disabled>
                Give to another groomer
              </option>
              {groomers
                .filter((g) => g.id !== t.assignedTo)
                .map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              <option value="any">Any groomer</option>
            </select>
          </>
        )}
        {cancelMore(t)}
      </>
    ))

  // Queued cards: Tracy and RJ get the one-tap priority; whoever may edit gets Edit; Cancel is under More.
  const queuedActions = (t: Task) =>
    (can(me, 'reprioritise') || canEdit(me, t) || canCancel(me, t)) &&
    (askBox(t) || (
      <>
        {can(me, 'reprioritise') && <PriorityButtons label={`Set priority for ${jobName(t)}`} value={t.priority ?? 'medium'} onPick={(priority) => void save(t, { ...changesOf(t), priority })} />}
        {canEdit(me, t) && (
          <button type="button" id={`edit-${t.id}`} className={BTN_44} onClick={(e) => open(t.id, e)}>
            Edit
          </button>
        )}
        {cancelMore(t)}
      </>
    ))

  const lane = (l: (typeof lanes)[number]) => {
    // From the lane's own done jobs, so a hidden or Off groomer who still holds a job isn't "0 done today".
    const stat = jobStats(doneToday(state.tasks, now, l.id ?? undefined))
    const line = laneLine(l, stat.jobsDone, stat.avgJobMin)
    return (
      <BoardLane
        key={l.id ?? 'any'}
        lane={l}
        line={line}
        column={columns}
        renderCurrent={(t) => (
          <TaskCard task={t} heading="h4">
            {currentActions(t) || null}
          </TaskCard>
        )}
        renderQueued={(t) => (
          <TaskCard task={t} hideFor heading="h4">
            {queuedActions(t) || null}
          </TaskCard>
        )}
      />
    )
  }

  const board = columns ? (
    // Four or more columns scroll sideways inside this box, never the page. Focusable so a keyboard can scroll it.
    <section aria-label="Jobs by groomer" tabIndex={0} className="grid auto-cols-[minmax(17rem,1fr)] grid-flow-col items-start gap-3.5 overflow-x-auto pb-2">
      {lanes.map(lane)}
    </section>
  ) : (
    <section aria-label="Jobs by groomer" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {lanes.map((l) => (
        <Fold
          key={l.id ?? 'any'}
          id={`office-lane-${l.id ?? 'any'}`}
          person={me.id}
          title={l.name}
          level="h3"
          summary={l.kind === 'any' ? `${l.queued.length} waiting` : `${markerWord(l.kind)}, ${l.queued.length} up next`}
          defaultOpen={l.current.length > 0 || l.queued.some((t) => urgency(t, now).colour !== 'white')}
        >
          {lane(l)}
        </Fold>
      ))}
    </section>
  )

  const doneSummary = done.length
    ? `${done
        .slice(0, 2)
        .map((t) => `${t.rego ?? t.type} by ${nameOf(t.assignedTo)}, ${clock(t.finishedAt!)}`)
        .join('. ')}${done.length > 2 ? `. ${done.length - 2} more` : ''}`
    : 'Nothing finished yet today.'
  const activity = activityLines(state.log, state.tasks, state.staff, me.id, 10)

  const sendButton = (className: string) => (
    <button type="button" onClick={(e) => open('new', e)} className={`${BTN_MAIN} min-h-11 items-center gap-2 ${className}`}>
      <Plus aria-hidden className="size-5" />
      Send a job
    </button>
  )

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 tabIndex={-1} className="font-display text-[28px] leading-8 font-bold">Office</h1>
            <p className="text-sm text-ink-muted">{format(new TZDate(now, YARD_TZ), 'EEEE d MMM, h:mm aaa')}</p>
          </div>
          {canSend && sendButton('hidden sm:inline-flex')}
        </div>
        <p role="status" className="font-semibold empty:sr-only">
          {sent}
        </p>

        <TodayStrip summary={summary} jobs={todayJobs(state.tasks, state.staff, now)} now={now} />

        <h2 className="sr-only">Jobs by groomer</h2>
        {board}

        <Fold
          id="office-done"
          person={me.id}
          title="Done today"
          count={done.length}
          summary={doneSummary}
        >
          {done.length ? <CardGrid tasks={done} /> : <p className="text-sm text-ink-muted">Nothing finished yet today. Finished jobs show up here, with who did them.</p>}
        </Fold>
        <Fold
          id="office-flagged"
          person={me.id}
          title="Flagged"
          count={flagged.length}
          summary={flagged.length ? (flaggedToday ? 'Something was flagged today.' : 'From earlier days.') : 'No problems flagged.'}
          forceOpen={flaggedToday}
        >
          {flagged.length ? <CardGrid tasks={flagged} /> : <p className="text-sm text-ink-muted">No problems flagged. When a groomer flags one as they finish, it shows up here and opens this section.</p>}
        </Fold>
        {canManageStaff(me) && (
          <Fold id="office-groomers" person={me.id} title="Groomers" summary={`${groomers.map((g) => g.name).join(' and ') || 'No one'} on the board. Add or hide a groomer.`}>
            <GroomersPanel />
          </Fold>
        )}
        {!rail && (
          <Fold id="office-activity" person={me.id} title="Recent activity" summary={activity[0] ? `${clock(activity[0].at)} ${lineText(activity[0])}` : 'Nothing yet.'}>
            <ActivityFeed now={now} lines={activity} bare />
          </Fold>
        )}
        {isGm && demo && (
          <button type="button" onClick={reset} className="flex min-h-11 items-center gap-1 justify-self-start text-sm text-ink-muted underline hover:text-ink">
            <RotateCcw className="size-4" aria-hidden />
            Reset demo data
          </button>
        )}
      </div>

      {rail && (
        <aside aria-label="Recent activity" className="sticky top-4">
          <ActivityFeed now={now} lines={activity} />
        </aside>
      )}

      {canSend && slot && createPortal(sendButton('inline-flex shadow-lg'), slot)}

      {(panel === 'new' && canSend) || editing ? (
        <Drawer labelledBy={editing ? `edit-${editing.id}-heading` : 'new-task-heading'} onClose={closePanel}>
          {editing ? (
            // Re-keyed when someone else edits the job, so this form never saves over their change with old values.
            <TaskForm key={editing.editedAt ?? 'new'} askFor={() => null} staff={state.staff} tasks={state.tasks} cars={state.cars} editing={editing} busy={busy} error={error} onCancel={closePanel} onSubmit={(draft) => save(editing, draft)} />
          ) : (
            // Re-keyed by the prefilled rego, so a new search result fills a fresh form.
            <TaskForm key={prefill ?? ''} askFor={(id) => lockQuestion(state.staff, state.tasks, id)} staff={state.staff} tasks={state.tasks} cars={state.cars} onSubmit={create} defaultRego={prefill} assignedTo={defaultFor(state.staff)} busy={busy} error={error} />
          )}
        </Drawer>
      ) : null}
    </div>
  )
}

/** Finished or flagged jobs: two across on a laptop. */
function CardGrid({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2">
      {tasks.map((t) => (
        <li key={t.id}>
          <TaskCard task={t} />
        </li>
      ))}
    </ul>
  )
}

/** A "More" button that opens the less-used actions on their own row of the card. */
function More({ label, children }: { label: string; children: ReactNode }) {
  const [shown, setShown] = useState(false)
  const id = useId()
  return (
    <>
      <button type="button" aria-expanded={shown} aria-controls={id} aria-label={`More for ${label}`} onClick={() => setShown(!shown)} className={`${BTN} grid size-11 place-items-center !p-0`}>
        <Ellipsis aria-hidden className="size-5" />
      </button>
      <div id={id} hidden={!shown} className="flex basis-full gap-2">
        {children}
      </div>
    </>
  )
}

const PRIORITIES: Priority[] = ['high', 'medium', 'low']
const PRIORITY_SHORT: Record<Priority, string> = { high: 'High', medium: 'Med', low: 'Low' }

/** Tracy and RJ's one-tap priority on a queued card. Blank priority shows as Medium, the same as the queue treats it. */
function PriorityButtons({ label, value, onPick }: { label: string; value: Priority; onPick: (p: Priority) => void }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-sm border border-line">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === value}
          // Not disabled: the focused button stays focusable after the tap re-sorts the board.
          onClick={() => p !== value && onPick(p)}
          className={`min-h-11 min-w-11 px-2 text-sm font-semibold focus-visible:-outline-offset-2 ${p === value ? 'bg-ink text-surface' : 'bg-surface text-ink hover:bg-surface-alt'}`}
        >
          {PRIORITY_SHORT[p]}
        </button>
      ))}
    </div>
  )
}
