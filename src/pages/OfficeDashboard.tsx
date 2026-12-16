import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { Plus, RotateCcw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { useSearchParams } from 'react-router'
import ActivityFeed from '../components/ActivityFeed.tsx'
import BoardLane from '../components/BoardLane.tsx'
import HandOverDialog from '../components/HandOverDialog.tsx'
import Drawer from '../components/Drawer.tsx'
import Fold from '../components/Fold.tsx'
import JobDetails, { JOB_POPUP_TITLE } from '../components/JobDetails.tsx'
import { PlateText } from '../components/CarField.tsx'
import PriorityButtons from '../components/PriorityButtons.tsx'
import TaskCard from '../components/TaskCard.tsx'
import { BTN, BTN_DANGER, BTN_DANGER_FINAL, BTN_MAIN, BTN_QUIET_DANGER } from '../components/buttons.ts'
import TaskForm from '../components/TaskForm.tsx'
import TodayStrip from '../components/TodayStrip.tsx'
import type { TaskDraft } from '../data/store.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { activityLines, lineText } from '../domain/activity.ts'
import { carsNeedingService } from '../domain/cars.ts'
import { can, canCancel, canEdit, canHandOver, canRelease, canResetDemo, staffName } from '../domain/permissions.ts'
import { defaultFor, doneToday, isBusy, type LockChoice, type TaskChanges } from '../domain/queue.ts'
import { buildReport, todayJobs, todaySummary } from '../domain/reports.ts'
import type { Task } from '../domain/types.ts'
import { urgency } from '../domain/urgency.ts'
import { giveToGroup } from '../domain/forList.ts'
import { boardLanes, laneDay, laneGroups, type Lane } from '../lib/lanes.ts'
import StatusDot from '../components/StatusDot.tsx'
import { focusJob as focusCard, jobCardId, useFocusJob } from '../lib/focus.ts'
import { bookedMessage, cancelQuestion, lockQuestion, placeInUpNext, updatedMessage } from '../lib/status.ts'
import { YARD_TZ, yardMidnight } from '../lib/time.ts'
import { useMedia } from '../lib/useMedia.ts'
import { useStatus } from '../lib/useStatus.ts'
import { carPlace } from '../lib/slots.ts'
import { useApp, useMe } from '../state.tsx'

const laneKey = (l: Lane) => l.team ?? l.id ?? 'any'
const BTN_44 = BTN.replace('px-4', 'px-3')
const DANGER_44 = BTN_DANGER.replace('px-4', 'px-3')
const DRAWER_SLOT = 'floating-action-slot'
// The slot above the phone tab bar belongs to App, so it only exists once the page has mounted; React re-reads it then.
const noSubscribe = () => () => {}
const readSlot = () => document.getElementById(DRAWER_SLOT)
const noSlot = () => null

/** The office page (Phase 9, Direction A; Phase 32 look): today's numbers, the board by groomer, and on the right Done today, Needs a look (flagged jobs) and Recent activity. */
export default function OfficeDashboard() {
  const { state, now, act, busy, error, clearError, store } = useApp()
  const me = useMe()
  // "Reset demo data" is only in the demo build: the demo store has a reset, a Supabase board has none (Phase 24).
  const resetDemo = canResetDemo(me) ? store.reset : undefined
  const [sent, say] = useStatus()
  const focusJob = useFocusJob()
  // The Send a job panel: 'new', the id of the queued job being changed, or closed.
  const [params, setParams] = useSearchParams()
  const askedRego = params.get('rego')
  // Search's "Send a job for GBX123 anyway" lands here with ?rego= and opens the panel filled in. Only a valid rego is used.
  const prefill = askedRego && /^[A-Z0-9]{1,8}$/.test(askedRego) ? askedRego : undefined
  const canSend = can(me, 'createTask')
  const [panel, setPanel] = useState<string | null>(null)
  // The job pop-up a tap on a card opens: that job's id, or closed.
  const [details, setDetails] = useState<string | null>(null)
  // The started job a manager is handing over (Can't finish for someone else), by id.
  const [handingId, setHandingId] = useState<string | null>(null)
  // A new ?rego= (also while already on this page) opens the panel filled in.
  const [seenRego, setSeenRego] = useState<string | undefined>()
  if (prefill !== seenRego) {
    setSeenRego(prefill)
    if (prefill && canSend) setPanel('new')
  }
  const opener = useRef<{ el: HTMLElement | null; id?: string }>({ el: null })
  const columns = useMedia('(min-width: 640px)')
  const slot = useSyncExternalStore(noSubscribe, readSlot, noSlot)

  // After the panel or the job pop-up closes, focus goes back to what opened it (or that job's card if it moved).
  useEffect(() => {
    if (panel !== null || details !== null) return
    const { el, id } = opener.current
    opener.current = { el: null }
    const target = el?.isConnected ? el : id ? document.getElementById(id) : null
    target?.focus()
  })

  const open = (which: string, e: MouseEvent<HTMLElement>) => {
    opener.current = { el: e.currentTarget, id: which === 'new' ? undefined : jobCardId(which) }
    clearError()
    setPanel(which)
  }

  const openDetails = (t: Task) => (e: MouseEvent<HTMLElement>) => {
    opener.current = { el: e.currentTarget, id: jobCardId(t.id) }
    clearError()
    setDetails(t.id)
  }

  // Edit in the pop-up swaps it for the change-job panel; focus still goes back to the card after.
  const editFromDetails = (t: Task) => {
    setDetails(null)
    clearError()
    setPanel(t.id)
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
  // Yesterday up to this time, for the three tiles: the whole Today report, so built only when the tasks or the clock change.
  const yesterday = useMemo(() => buildReport(state.tasks, state.staff, 'today', now), [state.tasks, state.staff, now])
  const done = doneToday(state.tasks, now)
  const flagged = state.tasks.filter((t) => t.flagged).sort((a, b) => Date.parse(b.finishedAt!) - Date.parse(a.finishedAt!))
  const flaggedToday = flagged.some((t) => Date.parse(t.finishedAt!) >= yardMidnight(now).getTime())
  const workerOf = (t: Task) => (t.team === 'service' ? 'mechanic' : 'groomer')
  const nameOf = (id: string | null) => staffName(state.staff, id, 'Any groomer', me)
  const clock = (iso: string) => format(new TZDate(iso, YARD_TZ), 'h:mm aaa')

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
      const booked = bookedMessage(next.tasks.find((x) => x.id === taskId), now)
      const msg = placeMessage(next.tasks, taskId, draft.assignedTo, (name, place, busy) => {
        const first = place === 0 ? (busy ? `It's next in ${name}'s queue.` : "It's up now.") : `It's number ${place + 1} in ${name}'s queue.`
        return `Sent to ${name}. ${first}`
      })
      say(booked ?? msg ?? (draft.team === 'service' ? 'Sent to Any mechanic. Any mechanic can take it.' : 'Sent to Any groomer. Any groomer can take it.'))
    }
    setPanel(null)
    return true
  }

  async function save(task: Task, changes: TaskChanges) {
    const next = await act((store) => store.updateTask(me.id, task.id, changes, task.editedAt))
    if (!next) return false
    // A priority tap on another card leaves an open edit panel alone.
    if (task.id === panel) setPanel(null)
    say(bookedMessage(next.tasks.find((x) => x.id === task.id), now) ?? placeMessage(next.tasks, task.id, changes.assignedTo, (name, place, busy) => updatedMessage(name, place, busy)) ?? "Updated. It's for Any groomer.")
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
    if (resetDemo && window.confirm('Reset the demo? This clears every job and puts the cars back.')) {
      if (await act(() => resetDemo(me.id))) say(null)
    }
  }

  const jobName = (t: Task) => `${t.type}${t.rego ? ` ${t.rego}` : ''}`

  // Cancel, Put back and Give to another groomer each ask first (the same inline question as Turn off on the Staff page).
  const [asking, setAsking] = useState<{ id: string; text: string; yes: string; danger?: boolean; inPopup?: boolean; go: () => Promise<unknown> } | null>(null)
  const askBox = (t: Task, inPopup = false) =>
    asking?.id === t.id && !!asking.inPopup === inPopup && (
      <div role="group" aria-label="Are you sure?" className="basis-full space-y-2 rounded-sm bg-overdue-tint p-3">
        <p className="font-semibold">{asking.text}</p>
        <div className="flex flex-wrap gap-2">
          {/* The buttons that were here are gone, so focus starts on the first button of the question and returns to the card on Keep. */}
          <button
            type="button"
            className={asking.danger ? BTN_DANGER_FINAL : BTN_MAIN}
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
              if (inPopup) {
                // Back on Cancel job, inside the pop-up.
                flushSync(() => setAsking(null))
                document.getElementById('popup-cancel')?.focus()
              } else {
                setAsking(null)
                focusCard(t.id)
              }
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

  // Tracy and RJ can put a job left in progress back, to the same groomer or another (or Any groomer). Cancel job is in the pop-up.
  const release = (t: Task, to: string | null, message: string) => doAndSay((store) => store.releaseTask(me.id, t.id, to), message, t.id)
  const currentActions = (t: Task) =>
    canRelease(me) &&
    (askBox(t) || (
      <>
        {canRelease(me) && (
          <>
            {canHandOver(me, t) && (
              <button type="button" className={BTN_44} onClick={() => (clearError(), setHandingId(t.id))}>
                Hand over<span className="sr-only"> {jobName(t)}</span>
              </button>
            )}
            <button
              type="button"
              className={BTN_44}
              onClick={() => setAsking({ id: t.id, text: `Put ${jobName(t)} back in ${nameOf(t.assignedTo)}'s queue?`, yes: 'Put back in queue', go: () => release(t, t.assignedTo, `Put ${jobName(t)} back in the queue.`) })}
            >
              Put back in queue
            </button>
            {/* A Groom job goes to groomers, a Service job to mechanics, any other to either (giveToGroup, Phase 38). */}
            <select
              aria-label={`Give ${jobName(t)} to another ${workerOf(t)}`}
              value=""
              onChange={(e) => {
                const to = e.target.value === 'any' ? null : e.target.value
                const toName = to ? nameOf(to) : giveToGroup(t, state.staff).choices[0].name
                setAsking({ id: t.id, text: `Give ${jobName(t)} to ${toName}?`, yes: `Give to ${toName}`, go: () => release(t, to, `Gave ${jobName(t)} to ${toName}.`) })
              }}
              className="min-h-11 w-auto max-w-full"
            >
              <option value="" disabled>
                Give to another {workerOf(t)}
              </option>
              {(() => {
                const group = giveToGroup(t, state.staff)
                return (
                  <optgroup label={group.title}>
                    {group.choices.map((c) => (
                      <option key={c.id ?? 'any'} value={c.person ? c.id! : 'any'}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                )
              })()}
            </select>
          </>
        )}
      </>
    ))

  // The job pop-up's buttons. Waiting jobs: Tracy and RJ set the priority, whoever may edit gets Edit. Cancel last, and it asks first.
  const detailActions = (t: Task) => {
    const waiting = t.status === 'queued'
    const priority = waiting && can(me, 'reprioritise')
    // A paused job keeps its person and its day (editTask refuses both), so it has no Edit: Hand over is how it changes hands.
    const edit = waiting && !t.pausedAt && canEdit(me, t)
    const cancel = (waiting || t.status === 'in_progress') && canCancel(me, t)
    if (!priority && !edit && !cancel) return null
    return askBox(t, true) || (
      <>
        {t.pausedAt && canRelease(me) && <p className="basis-full text-sm text-ink-muted">This job is paused, so it stays with {nameOf(t.assignedTo)}. Use Hand over on the board to give it to someone else.</p>}
        {priority && <PriorityButtons label={`Set priority for ${jobName(t)}`} value={t.priority ?? 'medium'} onPick={(priority) => void save(t, { ...changesOf(t), priority })} />}
        {edit && (
          <button type="button" className={BTN_44} onClick={() => editFromDetails(t)}>
            Edit
          </button>
        )}
        {cancel && (
          <button
            type="button"
            id="popup-cancel"
            className={DANGER_44}
            onClick={() =>
              setAsking({
                id: t.id,
                inPopup: true,
                text: cancelQuestion(jobName(t)),
                yes: 'Cancel job',
                danger: true,
                go: async () => {
                  // The pop-up closes only once the job is cancelled; a refusal stays on screen inside it.
                  if (await act((store) => store.cancelTask(me.id, t.id))) {
                    setDetails(null)
                    say(`Cancelled ${jobName(t)}.`)
                    focusJob(null)
                  }
                },
              })
            }
          >
            Cancel job
          </button>
        )}
      </>
    )
  }
  const handing = state.tasks.find((t) => t.id === handingId && canHandOver(me, t))
  async function handOver(to: string | null, note: string | null) {
    if (!handing) return
    const t = handing
    if (!(await act((store) => store.handOverTask(me.id, t.id, to, note)))) return
    setHandingId(null)
    say(`Handed over ${jobName(t)} to ${to ? nameOf(to) : giveToGroup(t, state.staff).choices[0].name}.`)
    focusJob(null)
  }
  const shown = details ? state.tasks.find((t) => t.id === details) : undefined

  const lane = (l: (typeof lanes)[number]) => {
    // From the lane's own done jobs, so a hidden or Off groomer who still holds a job isn't "0 done today". Any groomer has none: a job is a groomer's once started.
    const day = laneDay(l, l.id ? doneToday(state.tasks, now, l.id).length : l.team ? doneToday(state.tasks, now).filter((t) => t.team === l.team).length : 0)
    return (
      <BoardLane
        key={laneKey(l)}
        lane={l}
        day={day}
        column={columns}
        renderCurrent={(t) => (
          <TaskCard task={t} current heading="h4" onOpen={openDetails(t)}>
            {currentActions(t) || null}
          </TaskCard>
        )}
        renderQueued={(t) => (
          // A paused job is still its person's and under way: the same buttons as the one on the go.
          <TaskCard task={t} hideFor heading="h4" onOpen={openDetails(t)}>
            {(t.pausedAt && currentActions(t)) || null}
          </TaskCard>
        )}
      />
    )
  }

  // Two groups under short headings (Groomers, Mechanics), each with its shared queue first. A group's columns scroll sideways
  // inside their own row, never the page; on a phone each lane is a fold under its group's heading.
  const board = (
    <section aria-label="Jobs on the board" data-tour="board" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
      {laneGroups(lanes).map((g) => (
        <div key={g.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3">
          <h2 className="font-display text-2xl font-bold">{g.title}</h2>
          {columns ? (
            // Focusable so a keyboard can scroll it.
            <div role="region" aria-label={`${g.title} lanes`} tabIndex={0} className="grid auto-cols-[minmax(15rem,1fr)] grid-flow-col items-start gap-3.5 overflow-x-auto pb-2">
              {g.lanes.map(lane)}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
              {g.lanes.map((l) => (
                <Fold
                  key={laneKey(l)}
                  id={`office-lane-${laneKey(l)}`}
                  person={me.id}
                  rounded="lg"
                  title={l.name}
                  level="h3"
                  summary={l.kind === 'any' ? `${l.queued.length} waiting` : <><StatusDot kind={l.kind} /> · {l.queued.length} up next</>}
                  defaultOpen={l.current.length > 0 || l.queued.some((t) => urgency(t, now).colour !== 'white')}
                >
                  {lane(l)}
                </Fold>
              ))}
            </div>
          )}
        </div>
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
    <button type="button" data-tour="send-job" onClick={(e) => open('new', e)} className={`${BTN_MAIN} min-h-11 items-center gap-2 ${className}`}>
      <Plus aria-hidden className="size-5" />
      Send a job
    </button>
  )

  return (
    <div className="mx-auto grid max-w-7xl grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
        <h1 tabIndex={-1} className="sr-only">Office</h1>
        {/* One Send a job is visible at every width: the phone's floating slot below sm, this row from sm to lg, the right column from lg. */}
        {canSend && <div className="hidden justify-end sm:flex lg:hidden">{sendButton('inline-flex')}</div>}
        <p role="status" className="font-semibold empty:sr-only">
          {sent}
        </p>

        <TodayStrip summary={summary} jobs={todayJobs(state.tasks, state.staff, now, me)} now={now} yesterday={yesterday} />

        {board}
        <ServiceCars
          rows={carsNeedingService(state.cars, state.tasks)}
          columns={columns}
          person={me.id}
          onSend={canSend ? (rego) => setParams((p) => (p.set('rego', rego), p), { replace: true, preventScrollReset: true }) : undefined}
        />

        {resetDemo && (
          <button type="button" onClick={reset} className={`${BTN_QUIET_DANGER} flex items-center gap-1 justify-self-start text-sm`}>
            <RotateCcw className="size-4" aria-hidden />
            Reset demo data
          </button>
        )}
      </div>

      {/* Right-hand column on a laptop; on a phone it stacks under the page in the same order. */}
      <aside aria-label="Done today, jobs that need a look and recent activity" className="grid min-w-0 grid-cols-[minmax(0,1fr)] gap-5">
        {canSend && sendButton('hidden w-full justify-center lg:inline-flex')}
        <Fold id="office-done" person={me.id} rounded="lg" title="Done today" count={done.length} summary={doneSummary} defaultOpen>
          {done.length ? <CardGrid tasks={done} onOpen={openDetails} /> : <p className="text-sm text-ink-muted">Nothing finished yet today. Finished jobs show up here, with who did them.</p>}
        </Fold>
        <Fold
          id="office-flagged"
          person={me.id}
          rounded="lg"
          title="Needs a look"
          count={flagged.length}
          summary={flagged.length ? (flaggedToday ? 'Something was flagged today.' : 'From earlier days.') : 'Nothing needs a look.'}
          defaultOpen
        >
          {flagged.length ? <CardGrid tasks={flagged} onOpen={openDetails} /> : <p className="text-sm text-ink-muted">Nothing needs a look. When a groomer flags a job as they finish, it shows up here.</p>}
        </Fold>
        <Fold id="office-activity" person={me.id} rounded="lg" title="Recent activity" summary={activity[0] ? `${clock(activity[0].at)} ${lineText(activity[0])}` : 'Nothing yet.'}>
          <ActivityFeed now={now} lines={activity} bare />
        </Fold>
      </aside>

      {canSend && slot && createPortal(sendButton('inline-flex'), slot)}

      {shown && (
        <Drawer look="popup" labelledBy={JOB_POPUP_TITLE} onClose={() => (setDetails(null), setAsking((a) => (a?.inPopup ? null : a)))}>
          <JobDetails task={shown} actions={detailActions(shown)} />
          {error && (
            <p role="alert" className="mt-3 font-semibold text-alert">
              {error}
            </p>
          )}
        </Drawer>
      )}

      {handing && <HandOverDialog task={handing} title={jobName(handing)} staff={state.staff} tasks={state.tasks} error={error} busy={busy} onDone={(to, note) => void handOver(to, note)} onClose={() => setHandingId(null)} />}

      {(panel === 'new' && canSend) || editing ? (
        <Drawer labelledBy={editing ? `edit-${editing.id}-heading` : 'new-task-heading'} onClose={closePanel}>
          {editing ? (
            // Re-keyed when someone else edits the job, so this form never saves over their change with old values.
            <TaskForm key={editing.editedAt ?? 'new'} askFor={() => null} staff={state.staff} tasks={state.tasks} cars={state.cars} yards={state.yards} editing={editing} busy={busy} error={error} onCancel={closePanel} onSubmit={(draft) => save(editing, draft)} />
          ) : (
            // Re-keyed by the prefilled rego, so a new search result fills a fresh form.
            <TaskForm key={prefill ?? ''} askFor={(id, day) => lockQuestion(state.staff, state.tasks, id, day, now)} staff={state.staff} tasks={state.tasks} cars={state.cars} yards={state.yards} onSubmit={create} defaultRego={prefill} assignedTo={defaultFor(state.staff)} busy={busy} error={error} />
          )}
        </Drawer>
      ) : null}
    </div>
  )
}

/** Finished or flagged jobs: two across on a tablet, one in the right-hand column on a laptop. */
function CardGrid({ tasks, onOpen }: { tasks: Task[]; onOpen: (t: Task) => (e: MouseEvent<HTMLElement>) => void }) {
  return (
    <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-1">
      {tasks.map((t) => (
        <li key={t.id}>
          <TaskCard task={t} onOpen={onOpen(t)} />
        </li>
      ))}
    </ul>
  )
}

/** "Cars that need service" under the board: every car on Needs service, its Service job's details, where it is and whether a Service job is waiting for it. */
function ServiceCars({ rows, columns, person, onSend }: { rows: ReturnType<typeof carsNeedingService>; columns: boolean; person: string; onSend?: (rego: string) => void }) {
  const { state } = useApp()
  if (!rows.length) return null
  return (
    <Fold id="office-service-cars" person={person} rounded="lg" title="Cars that need service" count={rows.length} level="h3" defaultOpen={columns}>
      <ul className="grid gap-2">
        {rows.map(({ car, job }) => (
          <li key={car.rego} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-sm border border-line bg-surface px-3 py-2">
            <PlateText car={car} />
            <span className="grid min-w-0 flex-1 text-sm">
              <span className="font-semibold">{job?.details || `${car.colour} ${car.make}`}</span>
              <span className="text-ink-muted">
                {carPlace(car, state.yards, state.slots)}. {job ? 'Service job waiting for the mechanics.' : 'No open job yet.'}
              </span>
            </span>
            {!job && onSend && (
              <button type="button" className={`${BTN_44} inline-flex items-center gap-1.5`} onClick={() => onSend(car.rego)}>
                <Plus className="size-4" aria-hidden />
                Send a job
                <span className="sr-only"> for {car.rego}</span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </Fold>
  )
}
