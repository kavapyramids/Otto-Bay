import { describe, expect, it } from 'vitest'
import { ANONYMOUS_NOTICE, cleanFeedbackText, FEEDBACK_MAX, feedbackProblem, INBOX_ANONYMOUS_NOTE, inboxOrder, SENT_THANKS, SHOP_LIMIT_WORDS, STATUS_WORDS, KIND_WORDS, unseenCount, type FeedbackItem, type FeedbackReply } from './feedback.ts'

const reply = (over: Partial<FeedbackReply> = {}): FeedbackReply => ({ id: 'r1', body: 'Thanks', at: '2026-11-28T10:00:00Z', seen: false, mine: true, authorName: 'Eyad', ...over })
const item = (over: Partial<FeedbackItem> = {}): FeedbackItem => ({
  id: 'f1', body: 'The map is slow', kind: null, status: 'received', day: '2026-11-28', at: '2026-11-28T09:00:00Z',
  anonymous: false, mine: true, senderName: 'Rosie', replies: [], ...over,
})

describe('feedbackProblem: the same words as the database', () => {
  it('a blank or spaces-only text is refused', () => {
    expect(feedbackProblem('')).toBe('Write something first.')
    expect(feedbackProblem(' \n\t ')).toBe('Write something first.')
  })
  it('over 1000 characters after trimming is refused; exactly 1000 is fine', () => {
    expect(feedbackProblem('a'.repeat(FEEDBACK_MAX))).toBeNull()
    expect(feedbackProblem(`  ${'a'.repeat(FEEDBACK_MAX)}  `)).toBeNull()
    expect(feedbackProblem('a'.repeat(FEEDBACK_MAX + 1))).toBe('Keep it to 1000 characters or fewer.')
  })
  it('counts characters, not UTF-16 units', () => {
    expect(feedbackProblem('😀'.repeat(FEEDBACK_MAX))).toBeNull()
  })
  it('text with no visible character is blank (zero-width, joiners, byte order mark, blank fillers)', () => {
    expect(feedbackProblem('\u200B\u200B\u2060')).toBe('Write something first.')
    expect(feedbackProblem(' \u00A0\uFEFF\u200D\u3000\u2800\u3164 ')).toBe('Write something first.')
  })
  it('refuses a huge input before cleaning it, like the database (over 16000 bytes)', () => {
    expect(feedbackProblem(' '.repeat(16_001) + 'a')).toBe('Keep it to 1000 characters or fewer.')
    expect(feedbackProblem(' '.repeat(15_000) + 'a')).toBeNull()
  })
})

describe('cleanFeedbackText: what is stored, the same as the database', () => {
  it('trims spaces and invisible characters off both ends, and leaves the middle alone', () => {
    expect(cleanFeedbackText('\u200B\uFEFF Visible\u200Bwords\u00A0\u200B\n')).toBe('Visible\u200Bwords')
    expect(cleanFeedbackText('\u200B')).toBe('')
  })
})

describe('words', () => {
  it('the form, the inbox and the shop limit', () => {
    expect(SENT_THANKS).toBe("Thanks. We've got it. Replies to named feedback show under My feedback on your Profile.")
    expect(ANONYMOUS_NOTICE).toBe(
      "Anonymous feedback is saved without your name or the time, only the day. We can't reply to it, but we'll still read it and fix it. If very few people used the app that day, or your words give you away, people may still guess it was you. The people who run Ottobay's servers could still work out when it was sent and who sent it.",
    )
    expect(INBOX_ANONYMOUS_NOTE).toBe("Anonymous feedback shows here the day after it's sent.")
    expect(SHOP_LIMIT_WORDS).toBe("That's enough anonymous feedback for today. Send it with your name, or try again tomorrow.")
  })
  it('statuses and kinds', () => {
    expect(STATUS_WORDS).toEqual({ received: 'Received', working: 'Working on it', fixed: 'Fixed' })
    expect(KIND_WORDS).toEqual({ bug: 'Bug', idea: 'Idea', like: 'Like' })
  })
})

describe('unseenCount', () => {
  it('counts replies to my feedback that I have not seen', () => {
    const items = [item({ replies: [reply(), reply({ id: 'r2', seen: true })] }), item({ id: 'f2', replies: [reply({ id: 'r3' })] })]
    expect(unseenCount(items)).toBe(2)
  })
  it('ignores replies that are not to my feedback (a reader sees all of them)', () => {
    expect(unseenCount([item({ mine: false, replies: [reply({ mine: false })] })])).toBe(0)
  })
  it('is 0 for nothing', () => expect(unseenCount([])).toBe(0))
})

describe('inboxOrder', () => {
  it('puts unanswered named feedback first, then the newest', () => {
    const answered = item({ id: 'a', day: '2026-11-28', at: '2026-11-28T12:00:00Z', replies: [reply()] })
    const olderUnanswered = item({ id: 'b', day: '2026-11-26', at: '2026-11-26T09:00:00Z' })
    const newerUnanswered = item({ id: 'c', day: '2026-11-27', at: '2026-11-27T09:00:00Z' })
    const anon = item({ id: 'd', anonymous: true, mine: false, senderName: null, at: null, day: '2026-11-28' })
    expect(inboxOrder([answered, olderUnanswered, anon, newerUnanswered]).map((i) => i.id)).toEqual(['c', 'b', 'a', 'd'])
  })
  it('within a day, named rows go by time and anonymous rows (no time) go last, in the order given', () => {
    const named = item({ id: 'n', replies: [reply()], at: '2026-11-28T08:00:00Z' })
    const a1 = item({ id: 'a1', anonymous: true, at: null, replies: [] })
    const a2 = item({ id: 'a2', anonymous: true, at: null, replies: [] })
    expect(inboxOrder([a1, named, a2]).map((i) => i.id)).toEqual(['n', 'a1', 'a2'])
  })
  it('does not change the list it is given', () => {
    const list = [item({ id: 'x', replies: [reply()] }), item({ id: 'y' })]
    inboxOrder(list)
    expect(list.map((i) => i.id)).toEqual(['x', 'y'])
  })
})

describe('inboxOrder: anonymous rows on one day', () => {
  it('come out in id order whatever order they were stored in', () => {
    const anon = (id: string) => item({ id, anonymous: true, mine: false, senderName: null, at: null, replies: [] })
    expect(inboxOrder([anon('c'), anon('a'), anon('b')]).map((i) => i.id)).toEqual(['a', 'b', 'c'])
    expect(inboxOrder([anon('b'), anon('c'), anon('a')]).map((i) => i.id)).toEqual(['a', 'b', 'c'])
  })
})
