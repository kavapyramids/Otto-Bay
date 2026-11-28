// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDemoStore, DEMO_KEY, FEEDBACK_KEY } from './demoStore.ts'
import type { DataStore } from './store.ts'

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

let storage: ReturnType<typeof memoryStorage>
let clock: Date
let store: DataStore
const send = (who: string, body: string, anonymous = false, kind: 'bug' | 'idea' | 'like' | null = null) => store.sendFeedback(who, { body, anonymous, kind })

beforeEach(() => {
  storage = memoryStorage()
  clock = new Date('2026-11-24T10:00:00')
  store = createDemoStore(storage, () => clock, { admin: true })
})

describe('demo feedback readers', () => {
  it('the admin and Eyad read feedback; nobody else does', async () => {
    expect(await store.canReadFeedback('karlos')).toBe(true)
    expect(await store.canReadFeedback('eyad')).toBe(true)
    for (const who of ['charlie', 'rj', 'tracy', 'rosie']) expect(await store.canReadFeedback(who)).toBe(false)
  })
})

describe('sending', () => {
  it('named feedback is trimmed, kept with its sender and listed under My feedback', async () => {
    await send('rosie', '  The map is slow  ', false, 'bug')
    const [item] = await store.myFeedback('rosie')
    expect(item).toMatchObject({ body: 'The map is slow', kind: 'bug', status: 'received', anonymous: false, mine: true, senderName: 'Rosie', day: '2026-11-24', replies: [] })
    expect(item.at).toBe(clock.toISOString())
  })

  it('anonymous feedback stores no sender and no time, and is never in the sender My feedback', async () => {
    await send('rosie', 'Nobody tells us anything', true)
    expect(await store.myFeedback('rosie')).toEqual([])
    const [item] = await store.feedbackInbox('eyad')
    expect(item).toMatchObject({ anonymous: true, mine: false, senderName: null, at: null, day: '2026-11-24' })
    const stored = JSON.stringify(JSON.parse(storage.getItem(FEEDBACK_KEY)!).items)
    expect(stored).not.toContain('rosie')
    expect(stored).not.toContain('T10:00')
  })

  it('refuses blank, over-long and unknown-kind text in the database words, and stores nothing', async () => {
    await expect(send('rosie', '   ')).rejects.toThrow('Write something first.')
    await expect(send('rosie', 'a'.repeat(1001))).rejects.toThrow('Keep it to 1000 characters or fewer.')
    await expect(send('rosie', 'ok', false, 'rant' as never)).rejects.toThrow('Pick Bug, Idea or Like, or leave it blank.')
    expect(await store.myFeedback('rosie')).toEqual([])
  })

  it('allows 10 a day (named and anonymous together), refuses the 11th, and resets the next yard day', async () => {
    for (let i = 0; i < 5; i++) await send('rosie', `named ${i}`)
    for (let i = 0; i < 5; i++) await send('rosie', `anon ${i}`, true)
    await expect(send('rosie', 'one more')).rejects.toThrow("That's 10 for today. You can send more tomorrow.")
    await send('martin', 'someone else is fine')
    clock = new Date('2026-11-25T10:00:00')
    await send('rosie', 'a new day')
    expect((await store.myFeedback('rosie')).map((i) => i.body)).toContain('a new day')
  })

  it('a turned-off login cannot send', async () => {
    await store.setStaffActive('rj', 'rosie', false)
    await expect(send('rosie', 'hi')).rejects.toThrow('This login is turned off.')
  })
})

describe('reading', () => {
  it('a reader sees everyone, anyone else sees only their own named feedback', async () => {
    await send('rosie', 'from Rosie')
    await send('martin', 'from Martin')
    await send('martin', 'anon', true)
    expect((await store.feedbackInbox('eyad')).map((i) => i.body).sort()).toEqual(['anon', 'from Martin', 'from Rosie'])
    expect((await store.feedbackInbox('rosie')).map((i) => i.body)).toEqual(['from Rosie'])
    expect(await store.myFeedback('eyad')).toEqual([])
  })

  it('newest day first, then newest time, anonymous rows last in their day', async () => {
    await send('rosie', 'old')
    clock = new Date('2026-11-25T09:00:00')
    await send('rosie', 'new early')
    await send('martin', 'anon', true)
    clock = new Date('2026-11-25T11:00:00')
    await send('martin', 'new late')
    expect((await store.feedbackInbox('eyad')).map((i) => i.body)).toEqual(['new late', 'new early', 'anon', 'old'])
  })

  it('the admin shows as Karlos (KP)', async () => {
    await send('karlos', 'my own')
    await store.replyFeedback('karlos', (await store.myFeedback('karlos'))[0].id, 'noted')
    const [item] = await store.myFeedback('karlos')
    expect(item.senderName).toBe('Karlos (KP)')
    expect(item.replies[0].authorName).toBe('Karlos (KP)')
  })
})

describe('replying, status and the unseen mark', () => {
  it('a reader replies to named feedback; the sender sees it unseen until markFeedbackSeen', async () => {
    await send('rosie', 'The map is slow')
    const [{ id }] = await store.feedbackInbox('eyad')
    await store.replyFeedback('eyad', id, 'We are looking at it')
    const [mine] = await store.myFeedback('rosie')
    expect(mine.replies).toMatchObject([{ body: 'We are looking at it', authorName: 'Eyad', seen: false, mine: true }])
    await store.markFeedbackSeen('martin')
    expect((await store.myFeedback('rosie'))[0].replies[0].seen).toBe(false)
    await store.markFeedbackSeen('rosie')
    expect((await store.myFeedback('rosie'))[0].replies[0].seen).toBe(true)
  })

  it('refuses a reply from a non-reader, to anonymous or unknown feedback, and blank text', async () => {
    await send('rosie', 'named')
    await send('rosie', 'anon', true)
    const items = await store.feedbackInbox('eyad')
    const named = items.find((i) => !i.anonymous)!
    const anon = items.find((i) => i.anonymous)!
    await expect(store.replyFeedback('rosie', named.id, 'hi')).rejects.toThrow('Only feedback readers can do that.')
    await expect(store.replyFeedback('eyad', anon.id, 'hi')).rejects.toThrow("We can't reply to anonymous feedback.")
    await expect(store.replyFeedback('eyad', 'nope', 'hi')).rejects.toThrow('Unknown feedback.')
    await expect(store.replyFeedback('eyad', named.id, '  ')).rejects.toThrow('Write something first.')
  })

  it('a reader sets the status, on named or anonymous feedback; others cannot; bad words are refused', async () => {
    await send('rosie', 'named')
    await send('rosie', 'anon', true)
    const items = await store.feedbackInbox('eyad')
    for (const i of items) await store.setFeedbackStatus('eyad', i.id, 'working')
    expect((await store.feedbackInbox('eyad')).every((i) => i.status === 'working')).toBe(true)
    expect((await store.myFeedback('rosie'))[0].status).toBe('working')
    await expect(store.setFeedbackStatus('rosie', items[0].id, 'fixed')).rejects.toThrow('Only feedback readers can do that.')
    await expect(store.setFeedbackStatus('eyad', items[0].id, 'done' as never)).rejects.toThrow('Pick Received, Working on it or Fixed.')
    await expect(store.setFeedbackStatus('eyad', 'nope', 'fixed')).rejects.toThrow('Unknown feedback.')
  })
})

describe('storage', () => {
  it('lives under its own key: the sample-data reset leaves feedback alone', async () => {
    await send('rosie', 'keep me')
    expect(FEEDBACK_KEY).not.toBe(DEMO_KEY)
    await store.reset('rj')
    expect((await store.myFeedback('rosie')).map((i) => i.body)).toEqual(['keep me'])
  })

  it('unreadable stored feedback counts as none', async () => {
    storage.setItem(FEEDBACK_KEY, '{nope')
    expect(await store.myFeedback('rosie')).toEqual([])
  })
})

describe('anonymous rows on one day', () => {
  it('come out in id order, not the order they were sent', async () => {
    for (let i = 0; i < 6; i++) await send('rosie', `anon ${i}`, true)
    const ids = (await store.feedbackInbox('eyad')).map((i) => i.id)
    expect(ids).toEqual([...ids].sort())
    // Stored in any order, they read the same.
    const book = JSON.parse(storage.getItem(FEEDBACK_KEY)!)
    storage.setItem(FEEDBACK_KEY, JSON.stringify({ ...book, items: [...book.items].reverse() }))
    expect((await store.feedbackInbox('eyad')).map((i) => i.id)).toEqual(ids)
  })
})
