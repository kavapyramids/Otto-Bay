/** Feedback (Phase 15). The database decides who reads it (can_read_feedback); these are the shapes and words. */

export type FeedbackKind = 'bug' | 'idea' | 'like'
export type FeedbackStatus = 'received' | 'working' | 'fixed'

export const KINDS: FeedbackKind[] = ['bug', 'idea', 'like']
export const STATUSES: FeedbackStatus[] = ['received', 'working', 'fixed']
export const KIND_WORDS: Record<FeedbackKind, string> = { bug: 'Bug', idea: 'Idea', like: 'Like' }
export const STATUS_WORDS: Record<FeedbackStatus, string> = { received: 'Received', working: 'Working on it', fixed: 'Fixed' }

/** Same limits as the database: text of 1 to 1000 characters after cleaning, 10 named sends a person a yard day, 50 anonymous sends a yard day for the whole shop. */
export const FEEDBACK_MAX = 1000
export const FEEDBACK_PER_DAY = 10
export const ANONYMOUS_PER_DAY = 50
/** Input over this many bytes is refused before it is cleaned, like private.clean_feedback_text. */
const FEEDBACK_MAX_BYTES = 16_000
export const DAILY_LIMIT_WORDS = "That's 10 for today. You can send more tomorrow."
export const SHOP_LIMIT_WORDS = "That's enough anonymous feedback for today. Send it with your name, or try again tomorrow."
export const ANONYMOUS_NOTICE =
  "Anonymous feedback is saved without your name or the time, only the day. We can't reply to it, but we'll still read it and fix it. If very few people used the app that day, or your words give you away, people may still guess it was you. The people who run Ottobay's servers could still work out when it was sent and who sent it."
/** One confirmation for both kinds of send, so the next person at a shared iPad can't tell which it was. */
export const SENT_THANKS = "Thanks. We've got it. Replies to named feedback show under My feedback on your Profile."
export const INBOX_ANONYMOUS_NOTE = "Anonymous feedback shows here the day after it's sent."

/** Spaces and characters with nothing to see (zero-width, joiners, the byte order mark, blank fillers). Same list as private.clean_feedback_text. */
const BLANK = '[\\s\\u00A0\\u00AD\\u034F\\u115F\\u1160\\u1680\\u180E\\u2000-\\u200F\\u2028-\\u202F\\u205F-\\u2064\\u2066-\\u206F\\u2800\\u3000\\u3164\\uFEFF\\uFFA0]'
const ENDS = new RegExp(`^${BLANK}+|${BLANK}+$`, 'gu')

/** The text as it is stored: blank characters trimmed off both ends. */
export const cleanFeedbackText = (text: string): string => text.replace(ENDS, '')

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
  const tooLong = `Keep it to ${FEEDBACK_MAX} characters or fewer.`
  if (new TextEncoder().encode(body).length > FEEDBACK_MAX_BYTES) return tooLong
  const text = cleanFeedbackText(body)
  if (text === '') return 'Write something first.'
  return length(text) > FEEDBACK_MAX ? tooLong : null
}

/** The live count under the box: characters after cleaning. */
export const feedbackLength = (body: string): number => length(cleanFeedbackText(body))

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
