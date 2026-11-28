import type { FeedbackItem } from '../domain/feedback.ts'
import type { Database } from './database.types.ts'

type Views = Database['public']['Views']
type ListRow = Views['feedback_list']['Row']
type ReplyRow = Views['feedback_reply_list']['Row']

/** The views' columns are all nullable in the generated types; the views never return nulls for the ones used as required. */
export function toFeedbackItems(rows: readonly ListRow[], replies: readonly ReplyRow[]): FeedbackItem[] {
  const byFeedback = new Map<string, ReplyRow[]>()
  for (const r of [...replies].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    byFeedback.set(r.feedback_id, [...(byFeedback.get(r.feedback_id) ?? []), r])
  }
  return rows.map((r) => ({
    id: r.id!,
    body: r.body!,
    kind: r.kind,
    status: r.status!,
    day: r.created_on!,
    at: r.created_at ? new Date(r.created_at).toISOString() : null,
    anonymous: r.anonymous ?? false,
    mine: r.mine ?? false,
    senderName: r.sender_name,
    replies: (byFeedback.get(r.id!) ?? []).map((p) => ({
      id: p.id,
      body: p.body,
      at: new Date(p.created_at).toISOString(),
      seen: p.seen_at !== null,
      mine: p.mine ?? false,
      authorName: p.author_name ?? 'Someone',
    })),
  }))
}
