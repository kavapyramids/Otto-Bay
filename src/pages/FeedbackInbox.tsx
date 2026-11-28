import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Navigate } from 'react-router'
import { KindChip, ReplyList, StatusChip } from '../components/FeedbackBits.tsx'
import PageHead from '../components/PageHead.tsx'
import { BTN, BTN_MAIN } from '../components/TaskCard.tsx'
import { dayLabel } from '../domain/calendar.ts'
import { feedbackProblem, INBOX_ANONYMOUS_NOTE, inboxOrder, STATUSES, STATUS_WORDS, type FeedbackItem, type FeedbackStatus } from '../domain/feedback.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'

type Filter = FeedbackStatus | 'all'
const FILTERS: Filter[] = ['all', ...STATUSES]

/** Feedback inbox (Phase 15): readers only. Reads each item, replies to named feedback and sets its status. */
export default function FeedbackInbox() {
  const { me } = useApp()
  // Keyed by person: when someone else signs in on the same screen, nothing of the last person's inbox stays.
  return <Inbox key={me?.id ?? ''} />
}

function Inbox() {
  const { me, store } = useApp()
  const meId = me?.id
  // null until the database has said whether this person reads feedback.
  const [reader, setReader] = useState<boolean | null>(null)
  const [items, setItems] = useState<FeedbackItem[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [filter, setFilter] = useState<Filter>('all')

  const load = useCallback(async () => {
    if (!meId) return
    try {
      setItems(await store.feedbackInbox(meId))
      setProblem(null)
    } catch (e) {
      setProblem(words(e))
    }
  }, [store, meId])

  useEffect(() => {
    if (!meId) return
    let live = true
    store.canReadFeedback(meId).then(
      (ok) => {
        if (!live) return
        setReader(ok)
        if (ok) void load()
      },
      // A failed check is a problem to show, not a "no": a real reader stays on the page.
      (e) => live && setProblem(words(e)),
    )
    return () => {
      live = false
    }
  }, [store, meId, load])

  if (!me || (reader === null && !problem)) return null
  if (reader === false) return <Navigate to="/" replace />

  const shown = items ? inboxOrder(items).filter((i) => filter === 'all' || i.status === filter) : []

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <PageHead title="Feedback inbox" note="Named feedback you can reply to. Anonymous feedback you can only read and mark." />
      <p className="text-sm text-ink-muted">{INBOX_ANONYMOUS_NOTE}</p>
      <div role="group" aria-label="Show" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={`min-h-11 rounded-sm px-3 font-semibold ${filter === f ? 'bg-ink text-surface' : 'border border-line hover:border-ink'}`}>
            {f === 'all' ? 'All' : STATUS_WORDS[f]}
          </button>
        ))}
      </div>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
      {items && shown.length === 0 && !problem && (
        <p className="rounded-md border border-line bg-surface p-4 text-ink-muted">
          {items.length === 0 ? "Nothing yet. When someone sends feedback, it lands here." : 'Nothing with that status.'}
        </p>
      )}
      <ul className="space-y-3">
        {shown.map((item) => (
          <InboxItem key={item.id} item={item} onChanged={load} />
        ))}
      </ul>
    </div>
  )
}

function InboxItem({ item, onChanged }: { item: FeedbackItem; onChanged: () => Promise<void> }) {
  const { me, store } = useApp()
  const [reply, setReply] = useState('')
  const [problem, setProblem] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const who = item.anonymous ? 'Anonymous' : (item.senderName ?? 'Someone')

  async function run(work: () => Promise<void>) {
    if (busy) return
    setBusy(true)
    setProblem(null)
    try {
      await work()
      await onChanged()
    } catch (e) {
      setProblem(words(e))
    } finally {
      setBusy(false)
    }
  }

  async function sendReply(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const refused = feedbackProblem(reply)
    if (refused || !me) return setProblem(refused)
    await run(async () => {
      await store.replyFeedback(me.id, item.id, reply)
      setReply('')
    })
  }

  return (
    <li className="space-y-3 rounded-md border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-lg leading-6 font-bold">{who}</h2>
        <span className="text-sm text-ink-muted">{dayLabel(item.day)}</span>
        {item.kind && <KindChip kind={item.kind} />}
        <StatusChip status={item.status} />
      </div>
      <p className="break-words whitespace-pre-wrap">{item.body}</p>
      <div role="group" aria-label={`Status for feedback from ${who}`} className="flex flex-wrap gap-2">
        {STATUSES.map((s) => (
          <button key={s} type="button" aria-pressed={item.status === s} disabled={busy} onClick={() => void run(() => store.setFeedbackStatus(me!.id, item.id, s))} className={`min-h-11 rounded-sm px-3 font-semibold ${item.status === s ? 'bg-ink text-surface' : 'border border-line hover:border-ink'}`}>
            {STATUS_WORDS[s]}
          </button>
        ))}
      </div>
      <ReplyList replies={item.replies} />
      {!item.anonymous && (
        <form onSubmit={sendReply} aria-label={`Reply form for ${who}`} className="space-y-2">
          <label htmlFor={`reply-${item.id}`} className="label">
            Reply to {who}
          </label>
          <textarea id={`reply-${item.id}`} rows={3} value={reply} onChange={(e) => setReply(e.target.value)} className="w-full" />
          <button type="submit" disabled={busy} className={`${item.replies.length ? BTN : BTN_MAIN} min-h-11`}>
            Send reply
          </button>
        </form>
      )}
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
    </li>
  )
}
