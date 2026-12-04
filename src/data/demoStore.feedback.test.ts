// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDemoStore, DEMO_KEY, FEEDBACK_KEY } from './demoStore.ts'

function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
    keys: () => [...items.keys()],
  }
}

let storage: ReturnType<typeof memoryStorage>
let clock: Date
let store: ReturnType<typeof createDemoStore>
const send = (who: string, body: string, anonymous = false, kind: 'bug' | 'idea' | 'like' | null = null) => store.sendFeedback(who, { body, anonymous, kind })

beforeEach(() => {
  storage = memoryStorage()
  clock = new Date('2026-11-24T10:00:00')
  store = createDemoStore(storage, () => clock, { admin: true })
})

describe('demo feedback readers', () => {
  it('only the admin reads feedback; no personal login does, Eyad included', async () => {
    expect(await store.canReadFeedback('karlos')).toBe(true)
    for (const who of ['eyad', 'charlie', 'rj', 'tracy', 'rosie']) expect(await store.canReadFeedback(who)).toBe(false)
  })

  it('Eyad, as a groomer, cannot read the inbox, reply or set a status, and sees only his own named feedback', async () => {
    await send('rosie', 'from Rosie')
    await send('eyad', 'from Eyad')
    clock = new Date('2026-11-25T10:00:00')
    const items = await store.feedbackInbox('karlos')
    const rosies = items.find((i) => i.body === 'from Rosie')!
    expect((await store.feedbackInbox('eyad')).map((i) => i.body)).toEqual(['from Eyad'])
    await expect(store.replyFeedback('eyad', rosies.id, 'hi')).rejects.toThrow('Only feedback readers can do that.')
    await expect(store.setFeedbackStatus('eyad', rosies.id, 'fixed')).rejects.toThrow('Only feedback readers can do that.')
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
    clock = new Date('2026-11-25T10:00:00')
    const [item] = await store.feedbackInbox('karlos')
    expect(item).toMatchObject({ anonymous: true, mine: false, senderName: null, at: null, day: '2026-11-24' })
    const stored = storage.getItem(FEEDBACK_KEY)!
    expect(stored).not.toContain('rosie')
    expect(stored).not.toContain('T10:00')
  })

  it('keeps no record of who sent anonymous feedback anywhere in storage, not even a count', async () => {
    for (let i = 0; i < 3; i++) await send('rosie', `anon ${i}`, true)
    for (const key of storage.keys()) {
      if (key === DEMO_KEY) continue // the sample data names everyone already
      expect(storage.getItem(key)).not.toContain('rosie')
    }
    expect(Object.keys(JSON.parse(storage.getItem(FEEDBACK_KEY)!))).toEqual(['items'])
  })

  it('stores items sorted by id, never in the order they were sent', async () => {
    for (let i = 0; i < 6; i++) await send(i % 2 ? 'rosie' : 'martin', `note ${i}`, i % 3 === 0)
    const ids = JSON.parse(storage.getItem(FEEDBACK_KEY)!).items.map((i: { id: string }) => i.id)
    expect(ids).toEqual([...ids].sort())
  })

  it('trims invisible characters off both ends like the database', async () => {
    await expect(send('rosie', '\u200B\uFEFF')).rejects.toThrow('Write something first.')
    await send('rosie', '\u200BThe map\u00A0')
    expect((await store.myFeedback('rosie'))[0].body).toBe('The map')
  })

  it('refuses blank, over-long and unknown-kind text in the database words, and stores nothing', async () => {
    await expect(send('rosie', '   ')).rejects.toThrow('Write something first.')
    await expect(send('rosie', 'a'.repeat(1001))).rejects.toThrow('Keep it to 1000 characters or fewer.')
    await expect(send('rosie', 'ok', false, 'rant' as never)).rejects.toThrow('Pick Bug, Idea or Like, or leave it blank.')
    expect(await store.myFeedback('rosie')).toEqual([])
  })

  it('allows 10 named a person a day, refuses the 11th, and resets the next yard day; anonymous sends are apart', async () => {
    for (let i = 0; i < 10; i++) await send('rosie', `named ${i}`)
    await expect(send('rosie', 'one more')).rejects.toThrow("That's 10 for today. You can send more tomorrow.")
    await send('rosie', 'anonymous still goes', true)
    await send('martin', 'someone else is fine')
    clock = new Date('2026-11-25T10:00:00')
    await send('rosie', 'a new day')
    expect((await store.myFeedback('rosie')).map((i) => i.body)).toContain('a new day')
  })

  it('allows 50 anonymous a day for the whole shop, then refuses with its own words; named still goes', async () => {
    for (let i = 0; i < 50; i++) await send(i % 2 ? 'rosie' : 'martin', `anon ${i}`, true)
    await expect(send('kiz', 'the 51st', true)).rejects.toThrow("That's enough anonymous feedback for today. Send it with your name, or try again tomorrow.")
    await send('kiz', 'with my name')
    clock = new Date('2026-11-25T10:00:00')
    await send('kiz', 'anonymous tomorrow', true)
    expect((await store.feedbackInbox('karlos')).filter((i) => i.anonymous)).toHaveLength(50)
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
    expect((await store.feedbackInbox('karlos')).map((i) => i.body).sort()).toEqual(['from Martin', 'from Rosie'])
    clock = new Date('2026-11-25T10:00:00')
    expect((await store.feedbackInbox('karlos')).map((i) => i.body).sort()).toEqual(['anon', 'from Martin', 'from Rosie'])
    expect((await store.feedbackInbox('rosie')).map((i) => i.body)).toEqual(['from Rosie'])
    expect(await store.myFeedback('karlos')).toEqual([])
  })

  it('newest day first, then newest time, anonymous rows last in their day', async () => {
    await send('rosie', 'old')
    clock = new Date('2026-11-25T09:00:00')
    await send('rosie', 'new early')
    await send('martin', 'anon', true)
    clock = new Date('2026-11-25T11:00:00')
    await send('martin', 'new late')
    clock = new Date('2026-11-26T09:00:00')
    expect((await store.feedbackInbox('karlos')).map((i) => i.body)).toEqual(['new late', 'new early', 'anon', 'old'])
  })

  it('readers see anonymous feedback only from the yard day after it was sent (yard midnight, not UTC)', async () => {
    clock = new Date('2026-11-24T10:59:00Z') // 23:59 on the 24th at the yard
    await send('rosie', 'late night', true)
    clock = new Date('2026-11-24T10:59:59Z')
    expect(await store.feedbackInbox('karlos')).toEqual([])
    clock = new Date('2026-11-24T11:00:00Z') // yard midnight
    expect((await store.feedbackInbox('karlos')).map((i) => i.body)).toEqual(['late night'])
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
    const [{ id }] = await store.feedbackInbox('karlos')
    await store.replyFeedback('karlos', id, 'We are looking at it')
    const [mine] = await store.myFeedback('rosie')
    expect(mine.replies).toMatchObject([{ body: 'We are looking at it', authorName: 'Karlos (KP)', seen: false, mine: true }])
    expect(Object.keys(mine.replies[0]).sort()).toEqual(['at', 'authorName', 'body', 'id', 'mine', 'seen'])
    await store.markFeedbackSeen('martin')
    expect((await store.myFeedback('rosie'))[0].replies[0].seen).toBe(false)
    await store.markFeedbackSeen('rosie')
    expect((await store.myFeedback('rosie'))[0].replies[0].seen).toBe(true)
  })

  it('a reply a reader writes to their own feedback is not new to them', async () => {
    await send('karlos', 'note to self')
    const [{ id }] = await store.myFeedback('karlos')
    await store.replyFeedback('karlos', id, 'done')
    expect((await store.myFeedback('karlos'))[0].replies[0].seen).toBe(true)
  })

  it('refuses a reply from a non-reader, to anonymous or unknown feedback, and blank text', async () => {
    await send('rosie', 'named')
    await send('rosie', 'anon', true)
    clock = new Date('2026-11-25T10:00:00')
    const items = await store.feedbackInbox('karlos')
    const named = items.find((i) => !i.anonymous)!
    const anon = items.find((i) => i.anonymous)!
    await expect(store.replyFeedback('rosie', named.id, 'hi')).rejects.toThrow('Only feedback readers can do that.')
    await expect(store.replyFeedback('karlos', anon.id, 'hi')).rejects.toThrow("We can't reply to anonymous feedback.")
    await expect(store.replyFeedback('karlos', 'nope', 'hi')).rejects.toThrow('Unknown feedback.')
    await expect(store.replyFeedback('karlos', named.id, '  ')).rejects.toThrow('Write something first.')
  })

  it('a reader sets the status, on named or anonymous feedback; others cannot; bad words are refused', async () => {
    await send('rosie', 'named')
    await send('rosie', 'anon', true)
    clock = new Date('2026-11-25T10:00:00')
    const items = await store.feedbackInbox('karlos')
    for (const i of items) await store.setFeedbackStatus('karlos', i.id, 'working')
    expect((await store.feedbackInbox('karlos')).every((i) => i.status === 'working')).toBe(true)
    expect((await store.myFeedback('rosie'))[0].status).toBe('working')
    await expect(store.setFeedbackStatus('rosie', items[0].id, 'fixed')).rejects.toThrow('Only feedback readers can do that.')
    await expect(store.setFeedbackStatus('karlos', items[0].id, 'done' as never)).rejects.toThrow('Pick Received, Working on it or Fixed.')
    await expect(store.setFeedbackStatus('karlos', 'nope', 'fixed')).rejects.toThrow('Unknown feedback.')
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
    clock = new Date('2026-11-25T10:00:00')
    const ids = (await store.feedbackInbox('karlos')).map((i) => i.id)
    expect(ids).toEqual([...ids].sort())
    // Stored in any order, they read the same.
    const book = JSON.parse(storage.getItem(FEEDBACK_KEY)!)
    storage.setItem(FEEDBACK_KEY, JSON.stringify({ ...book, items: [...book.items].reverse() }))
    expect((await store.feedbackInbox('karlos')).map((i) => i.id)).toEqual(ids)
  })
})

describe('reader logins', () => {
  it("there is no reader rule on logins in the demo: a manager may reset Eyad's PIN and set his work email like any groomer's", async () => {
    // The rank check passes for both; Eyad just has no PIN.
    await expect(store.clearPin('tracy', 'eyad')).rejects.toThrow('They have no PIN to reset.')
    await expect(store.clearPin('rj', 'eyad')).rejects.toThrow('They have no PIN to reset.')
    await store.setWorkEmail('rj', 'eyad', 'eyad@example.com')
    expect((await store.myProfile('eyad')).workEmail).toBe('eyad@example.com')
  })
})
