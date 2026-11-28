import type { FeedbackItem } from '../domain/feedback.ts'
import type { Database } from './database.types.ts'

type Functions = Database['public']['Functions']
type ItemRow = Functions['feedback_items']['Returns'][number]
type ReplyRow = Functions['feedback_reply_items']['Returns'][number]

/** The read functions' rows as the app's items, in the order given. Replies come newest first and are shown oldest first. */
export function toFeedbackItems(rows: readonly ItemRow[], replies: readonly ReplyRow[]): FeedbackItem[] {
  const byFeedback = new Map<string, ReplyRow[]>()
  for (const r of [...replies].reverse()) byFeedback.set(r.feedback_id, [...(byFeedback.get(r.feedback_id) ?? []), r])
  return rows.map((r) => ({
    id: r.id,
    body: r.body,
    kind: r.kind,
    status: r.status,
    day: r.created_on,
    at: r.created_at ? new Date(r.created_at).toISOString() : null,
    anonymous: r.anonymous,
    mine: r.mine,
    senderName: r.sender_name,
    replies: (byFeedback.get(r.id) ?? []).map((p) => ({
      id: p.id,
      body: p.body,
      at: new Date(p.created_at).toISOString(),
      seen: p.seen,
      mine: p.mine,
      authorName: p.author_name,
    })),
  }))
}
