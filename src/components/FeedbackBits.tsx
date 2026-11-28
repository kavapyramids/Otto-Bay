import { KIND_WORDS, STATUS_WORDS, type FeedbackItem, type FeedbackReply } from '../domain/feedback.ts'
import { yardDate } from '../../supabase/functions/_shared/alertRules.ts'
import { dayLabel } from '../domain/calendar.ts'

const CHIP = 'inline-flex items-center rounded-full border px-2 text-sm font-semibold'

/** Received, Working on it or Fixed. Always the word, never colour alone. */
export function StatusChip({ status }: { status: FeedbackItem['status'] }) {
  const tone = status === 'fixed' ? 'border-free text-free' : status === 'working' ? 'border-brand text-brand-text' : 'border-line text-ink-muted'
  return <span className={`${CHIP} ${tone}`}>{STATUS_WORDS[status]}</span>
}

export function KindChip({ kind }: { kind: NonNullable<FeedbackItem['kind']> }) {
  return <span className={`${CHIP} border-line text-ink-muted`}>{KIND_WORDS[kind]}</span>
}

/** The replies under one piece of feedback. `markNew` flags the ones the sender hadn't seen when the page loaded. */
export function ReplyList({ replies, markNew = false }: { replies: FeedbackReply[]; markNew?: boolean }) {
  if (!replies.length) return null
  return (
    <ul aria-label="Replies" className="space-y-2 border-l-4 border-brand pl-3">
      {replies.map((r) => (
        <li key={r.id}>
          <p className="text-sm text-ink-muted">
            {r.authorName}, {dayLabel(yardDate(new Date(r.at)))}
            {markNew && !r.seen && <span className={`${CHIP} ml-2 border-brand text-brand-text`}>New</span>}
          </p>
          <p className="break-words whitespace-pre-wrap">{r.body}</p>
        </li>
      ))}
    </ul>
  )
}
