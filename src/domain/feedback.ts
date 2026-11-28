/** Feedback (Phase 15). The database decides who reads it (can_read_feedback); these are the shapes and words. */

export type FeedbackKind = 'bug' | 'idea' | 'like'
export type FeedbackStatus = 'received' | 'working' | 'fixed'

export const KINDS: FeedbackKind[] = ['bug', 'idea', 'like']
export const STATUSES: FeedbackStatus[] = ['received', 'working', 'fixed']
export const KIND_WORDS: Record<FeedbackKind, string> = { bug: 'Bug', idea: 'Idea', like: 'Like' }
export const STATUS_WORDS: Record<FeedbackStatus, string> = { received: 'Received', working: 'Working on it', fixed: 'Fixed' }

/** Same limits as the database: text of 1 to 1000 characters after trimming, 10 sends a person a yard day. */
export const FEEDBACK_MAX = 1000
export const FEEDBACK_PER_DAY = 10
export const DAILY_LIMIT_WORDS = "That's 10 for today. You can send more tomorrow."
export const ANONYMOUS_NOTICE = "We can't reply to anonymous feedback, but we'll still read it and fix it."

export interface FeedbackReply {
  id: string
  body: string
  /** ISO time. */
  at: string
  /** The sender has seen it (an unseen one is the dot on the name menu). */
  seen: boolean
  /** A reply to the caller's own feedback. */
  mine: boolean
  authorName: string
}

export interface FeedbackItem {
  id: string
  body: string
  kind: FeedbackKind | null
  status: FeedbackStatus
  /** The yard day it was sent, 'YYYY-MM-DD'. */
  day: string
  /** ISO time; null for anonymous feedback, which keeps only the day. */
  at: string | null
  anonymous: boolean
  /** The caller sent it (never true for anonymous feedback). */
  mine: boolean
  /** Null for anonymous feedback. The admin's carries " (KP)". */
  senderName: string | null
  replies: FeedbackReply[]
}

const length = (text: string): number => [...text].length

/** What to tell the sender when the text can't be sent, in the database's words; null when it can. */
export function feedbackProblem(body: string): string | null {
  const text = body.trim()
  if (text === '') return 'Write something first.'
  return length(text) > FEEDBACK_MAX ? `Keep it to ${FEEDBACK_MAX} characters or fewer.` : null
}

/** Replies to the caller's own feedback that they haven't seen yet: the dot on the name menu. */
export const unseenCount = (items: readonly FeedbackItem[]): number =>
  items.reduce((n, i) => n + i.replies.filter((r) => r.mine && !r.seen).length, 0)

/**
 * Unanswered named feedback first, then newest day first, named rows by time before anonymous ones (which have none).
 * Ties (anonymous rows on one day) go by id, never by the order they were stored, which could hint at when they were sent.
 */
export function inboxOrder(items: readonly FeedbackItem[]): FeedbackItem[] {
  const unanswered = (i: FeedbackItem) => (!i.anonymous && i.replies.length === 0 ? 0 : 1)
  return [...items].sort((a, b) => unanswered(a) - unanswered(b) || b.day.localeCompare(a.day) || (b.at ?? '').localeCompare(a.at ?? '') || a.id.localeCompare(b.id))
}
