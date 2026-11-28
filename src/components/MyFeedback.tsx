import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { dayLabel } from '../domain/calendar.ts'
import { unseenCount, type FeedbackItem } from '../domain/feedback.ts'
import { FEEDBACK_SEEN_EVENT } from '../lib/feedbackSignals.ts'
import { words } from '../lib/words.ts'
import { useApp } from '../state.tsx'
import { KindChip, ReplyList, StatusChip } from './FeedbackBits.tsx'
import { BTN } from './TaskCard.tsx'

/**
 * The "My feedback" section on Profile: your own named feedback, its status and the replies. Opening it marks the
 * replies seen (the dot on the name menu goes); the ones that were unseen stay marked "New" until you leave.
 * Anonymous feedback is never here: nothing ties it to you.
 */
export default function MyFeedback() {
  const { me } = useApp()
  // Keyed by person, like the inbox: the last person's feedback never shows for the next one.
  return <MyFeedbackList key={me?.id ?? ''} />
}

function MyFeedbackList() {
  const { me, store } = useApp()
  const meId = me?.id
  const [items, setItems] = useState<FeedbackItem[] | null>(null)
  const [problem, setProblem] = useState<string | null>(null)

  useEffect(() => {
    if (!meId) return
    let live = true
    ;(async () => {
      try {
        const mine = await store.myFeedback(meId)
        if (!live) return
        setItems(mine)
        if (unseenCount(mine) > 0) {
          await store.markFeedbackSeen(meId)
          window.dispatchEvent(new Event(FEEDBACK_SEEN_EVENT))
        }
      } catch (e) {
        if (live) setProblem(`Couldn't load your feedback. ${words(e)}`)
      }
    })()
    return () => {
      live = false
    }
  }, [store, meId])

  return (
    <>
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
      {!problem && !items && <p className="text-ink-muted">…</p>}
      {items && items.length === 0 && <p className="text-ink-muted">Nothing sent yet. Anonymous feedback isn't listed here.</p>}
      {items && items.length > 0 && (
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="space-y-2 rounded-sm border border-line p-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm text-ink-muted">{dayLabel(item.day)}</span>
                {item.kind && <KindChip kind={item.kind} />}
                <StatusChip status={item.status} />
              </div>
              <p className="break-words whitespace-pre-wrap">{item.body}</p>
              <ReplyList replies={item.replies} markNew />
            </li>
          ))}
        </ul>
      )}
      <Link to="/feedback" className={`${BTN} inline-flex min-h-11 items-center`}>
        Send feedback
      </Link>
    </>
  )
}
