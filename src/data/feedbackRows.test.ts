import { describe, expect, it } from 'vitest'
import { toFeedbackItems } from './feedbackRows.ts'

const row = { id: 'f1', body: 'Slow map', kind: 'bug' as const, status: 'working' as const, created_on: '2026-11-28', created_at: '2026-11-28T09:00:00+00:00', anonymous: false, mine: true, sender_name: 'Rosie' }
const rep = { id: 'r1', feedback_id: 'f1', body: 'On it', created_at: '2026-11-28T10:00:00+00:00', seen_at: null, mine: true, author_name: 'Karlos (KP)' }

describe('toFeedbackItems', () => {
  it('joins each reply to its feedback, oldest reply first, as the views give them', () => {
    const later = { ...rep, id: 'r2', created_at: '2026-11-28T11:00:00+00:00', seen_at: '2026-11-28T12:00:00+00:00' }
    const [item] = toFeedbackItems([row], [later, rep])
    expect(item).toEqual({
      id: 'f1', body: 'Slow map', kind: 'bug', status: 'working', day: '2026-11-28', at: '2026-11-28T09:00:00.000Z',
      anonymous: false, mine: true, senderName: 'Rosie',
      replies: [
        { id: 'r1', body: 'On it', at: '2026-11-28T10:00:00.000Z', seen: false, mine: true, authorName: 'Karlos (KP)' },
        { id: 'r2', body: 'On it', at: '2026-11-28T11:00:00.000Z', seen: true, mine: true, authorName: 'Karlos (KP)' },
      ],
    })
  })

  it('anonymous feedback has no sender and no time, and is never mine', () => {
    const [item] = toFeedbackItems([{ ...row, anonymous: true, mine: null, created_at: null, sender_name: null, kind: null }], [])
    expect(item).toMatchObject({ anonymous: true, mine: false, senderName: null, at: null, kind: null, replies: [] })
  })

  it('keeps the order of the rows it is given and drops replies to feedback it was not given', () => {
    const items = toFeedbackItems([{ ...row, id: 'b' }, { ...row, id: 'a' }], [{ ...rep, feedback_id: 'zzz' }])
    expect(items.map((i) => i.id)).toEqual(['b', 'a'])
    expect(items.every((i) => i.replies.length === 0)).toBe(true)
  })
})
