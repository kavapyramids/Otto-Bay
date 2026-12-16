// @vitest-environment happy-dom
import { FunctionsHttpError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { DEFAULT_ALERT_SETTINGS } from '../../supabase/functions/_shared/alertRules.ts'
import { SOMETHING_WENT_WRONG } from '../lib/words.ts'
import { TempPasswordLive, type CarDraft } from './store.ts'
import { carsLoadFilter, createSupabaseStore, functionError, readAllPages, SavedNotRefreshed } from './supabaseStore.ts'

/** Just enough of the Supabase client to watch channels being opened and closed. */
function fakeDb() {
  const topics: string[] = []
  const removed: string[] = []
  const db = {
    channel(topic: string) {
      topics.push(topic)
      const ch = { topic, on: () => ch, subscribe: () => ch }
      return ch
    },
    removeChannel: async (ch: { topic: string }) => void removed.push(ch.topic),
  }
  return { db, topics, removed }
}

describe('supabaseStore.subscribe', () => {
  it('opens a fresh channel each time, so a quick unsubscribe and resubscribe (React StrictMode, sign out and in) never reuses a closing one', () => {
    const { db, topics, removed } = fakeDb()
    const store = createSupabaseStore(db as never)
    const stop = store.subscribe(() => {})
    stop()
    store.subscribe(() => {})
    expect(topics).toHaveLength(2)
    expect(topics[0]).not.toBe(topics[1])
    expect(removed).toEqual([topics[0]])
  })

  it("reloads on board_pings inserts, not task_log ones: staff can't read the admin's log rows, so they'd never hear of them (Phase 26)", () => {
    const listens: unknown[] = []
    const ch = { on: (_: string, filter: unknown) => (listens.push(filter), ch), subscribe: () => ch }
    createSupabaseStore({ channel: () => ch, removeChannel: async () => {} } as never).subscribe(() => {})
    expect(listens).toEqual([{ event: 'INSERT', schema: 'public', table: 'board_pings' }])
  })
})

describe('supabaseStore.editCar and where the car is (Phase 37)', () => {
  const draft = { registered: true, rego: 'GBA202', stockNo: '', newOrUsed: null, make: 'Toyota Aqua', colour: 'Blue', bodyType: null, yardId: 'moorhouse', slot: 'M1-2' }
  /** Someone moved the car to St David St since the form opened. The reload after a save fails, which is not what is tested. */
  const save = async (d: CarDraft) => {
    const sent: unknown[] = []
    const db = { rpc: async (name: string, args: object) => (sent.push([name, args]), { data: null, error: null }) }
    await createSupabaseStore(db as never).editCar('eyad', 'GBA202', d).catch((e) => expect(e).toBeInstanceOf(SavedNotRefreshed))
    return sent
  }

  it('saves the details only, with no bay, when the form left the place alone: a move made meanwhile stands (Phase 38)', async () => {
    const sent = await save({ ...draft, samePlace: true })
    expect(sent).toEqual([['save_car_details', expect.objectContaining({ p_key: 'GBA202', p_colour: 'Blue', p_new_or_used: null })]])
    expect(JSON.stringify(sent)).not.toContain('moorhouse')
  })

  it('sends the bay picked in the form when the person changed it', async () => {
    expect(await save(draft)).toEqual([['edit_car', expect.objectContaining({ p_yard: 'moorhouse', p_slot: 'M1-2' })]])
  })
})

describe('readAllPages', () => {
  it('keeps asking for the next page until one comes back short, so nothing past the first 1000 rows is lost', async () => {
    const asked: [number, number][] = []
    const rows = Array.from({ length: 2003 }, (_, i) => i)
    const all = await readAllPages(async (from, to) => {
      asked.push([from, to])
      return rows.slice(from, to + 1)
    }, 1000)
    expect(all).toEqual(rows)
    expect(asked).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ])
  })

  it('asks once when everything fits on one page', async () => {
    let calls = 0
    expect(await readAllPages(async () => (calls++, [1, 2]), 1000)).toEqual([1, 2])
    expect(calls).toBe(1)
  })
})

describe('supabaseStore writes and the reload after them (Phase 11, H4)', () => {
  /** rpc answers per name (default: ok); every select answers no rows, or an error while `reloadFails`. */
  function writeDb(opts: { rpc?: Record<string, { code?: string; message: string }>; reloadFails?: boolean; uploadFails?: number } = {}) {
    const calls: unknown[] = []
    let uploads = 0
    const reply = () => (opts.reloadFails ? { data: null, error: { message: 'relation "tasks" does not exist' } } : { data: [], error: null })
    const rows: object = new Proxy({}, { get: (_, key) => (key === 'then' ? (done: (r: unknown) => void) => done(reply()) : () => rows) })
    const db = {
      from: () => rows,
      rpc: async (name: string, args: unknown) => (calls.push([name, args]), { data: name === 'create_task' ? 'task-1' : null, error: opts.rpc?.[name] ?? null }),
      storage: { from: () => ({ upload: async () => (++uploads === opts.uploadFails ? { data: null, error: { message: 'bucket offline' } } : { data: {}, error: null }) }) },
    }
    return { store: createSupabaseStore(db as never), calls }
  }
  const writes: [string, (s: ReturnType<typeof createSupabaseStore>) => Promise<unknown>][] = [
    ['createTask', (s) => s.createTask('rosie', { type: 'Groom car', rego: 'GBA101' } as never, { kind: 'queue' } as never)],
    ['startTask', (s) => s.startTask('rj', 't1')],
    ['claimTask', (s) => s.claimTask('rj', 't1')],
    ['releaseTask', (s) => s.releaseTask('tracy', 't1', null)],
    ['finishTask', (s) => s.finishTask('rj', 't1', { note: 'ok' })],
    ['addTaskPhotos', (s) => s.addTaskPhotos('rj', 't1', [new Blob(['x'])])],
  ]

  it.each(writes)('%s: when the write worked but the reload fails, says it was saved (not that it failed)', async (_, run) => {
    const { store } = writeDb({ reloadFails: true })
    const failure = await run(store).catch((e: unknown) => e)
    expect(failure).toBeInstanceOf(SavedNotRefreshed)
    expect((failure as Error).message).toBe("Saved, but the screen didn't refresh. Pull down or wait a moment.")
  })

  it.each(writes.slice(1, 5))('%s: a refusal the database wrote for people is shown as it is', async (_, run) => {
    const rpc = Object.fromEntries(['start_task', 'claim_task', 'release_task', 'finish_task'].map((n) => [n, { code: 'P0001', message: 'That job is for Rosie.' }]))
    await expect(run(writeDb({ rpc }).store)).rejects.toThrow('That job is for Rosie.')
  })

  it('an unknown server error (a constraint, a table name) never reaches the screen', async () => {
    const { store } = writeDb({ rpc: { start_task: { code: '23514', message: 'new row for relation "tasks" violates check constraint "tasks_x"' } } })
    await expect(store.startTask('rj', 't1')).rejects.toThrow('Something went wrong. Try again.')
  })

  it('a finish note over the cap is refused before anything is sent', async () => {
    const { store, calls } = writeDb()
    await expect(store.finishTask('rj', 't1', { note: 'x'.repeat(501) })).rejects.toThrow('A note can be up to 500 characters.')
    expect(calls).toEqual([])
  })

  it('a photo that fails to upload is a plain failure, not a saved one', async () => {
    const { store } = writeDb({ uploadFails: 1 })
    await expect(store.addTaskPhotos('rj', 't1', [new Blob(['x'])])).rejects.toThrow('Something went wrong. Try again.')
  })
})

describe('functionError: an Edge Function\'s own words pass, everything else falls back', () => {
  it("passes the function's { error } text through", async () => {
    const refused = new FunctionsHttpError(new Response(JSON.stringify({ error: 'That PIN is taken.' }), { status: 400 }))
    expect(await functionError(refused)).toBe('That PIN is taken.')
  })

  it('falls back for a gateway page, a body without text, and any other error', async () => {
    expect(await functionError(new FunctionsHttpError(new Response('<html>Bad gateway</html>', { status: 502 })))).toBe('Something went wrong. Try again.')
    expect(await functionError(new FunctionsHttpError(new Response(JSON.stringify({ error: 42 }), { status: 500 })))).toBe('Something went wrong. Try again.')
    expect(await functionError(new Error('some other error'))).toBe('Something went wrong. Try again.')
    expect(await functionError(Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }))).toBe("Couldn't reach Ottobay. Check your connection and try again.")
  })
})

describe('supabaseStore reads use the same rule', () => {
  it('myProfile shows only a deliberate refusal, never raw database text', async () => {
    const select = (error: object) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error }) }) }) }) })
    const profile = (error: object) => createSupabaseStore(select(error) as never).myProfile('rj', 'gm')
    await expect(profile({ code: '42501', message: 'permission denied for table staff_emails' })).rejects.toThrow('Something went wrong. Try again.')
    await expect(profile({ code: 'P0001', message: 'You are not allowed to do that.' })).rejects.toThrow('You are not allowed to do that.')
  })

  it('myProfile reads the alert switches, with the defaults when there is no row yet', async () => {
    const rows: Record<string, object | null> = { staff_emails: { work_email: 'rj@example.com', email_ready_alerts: true }, alert_settings: { push_flagged: false } }
    const db = (alerts: object | null) => ({
      from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === 'alert_settings' ? alerts : rows[table], error: null }) }) }) }),
    })
    expect(await createSupabaseStore(db(rows.alert_settings) as never).myProfile('rj', 'gm')).toEqual({
      workEmail: 'rj@example.com',
      emailReadyAlerts: true,
      alerts: { ...DEFAULT_ALERT_SETTINGS, push_flagged: false },
    })
    expect((await createSupabaseStore(db(null) as never).myProfile('rj', 'gm')).alerts).toEqual(DEFAULT_ALERT_SETTINGS)
    // Car moved follows the role it is given, with no extra read of the staff table.
    expect((await createSupabaseStore(db(null) as never).myProfile('rj', 'sales')).alerts.push_car_moved).toBe(false)
  })
})

describe('supabaseStore staff writes (Phase 7)', () => {
  /** Every select resolves to no rows, so load() works; rpc and functions.invoke are recorded. */
  function staffDb(invoke: (name: string, opts: { body: unknown }) => Promise<{ data: unknown; error: unknown }>) {
    const calls: unknown[] = []
    const rows: object = new Proxy({}, { get: (_, key) => (key === 'then' ? (done: (r: unknown) => void) => done({ data: [], error: null }) : () => rows) })
    const db = {
      from: () => rows,
      rpc: async (name: string, args: unknown) => (calls.push([name, args]), { data: null, error: null }),
      functions: { invoke: async (name: string, opts: { body: unknown }) => (calls.push([name, opts.body]), invoke(name, opts)) },
    }
    return { store: createSupabaseStore(db as never), calls }
  }

  it('adds someone with their work email through manage-staff, passing on any notice', async () => {
    const { store, calls } = staffDb(async () => ({ data: { notice: 'Ana is added.' }, error: null }))
    const { notice } = await store.addStaff('rj', { name: 'Ana', role: 'sales', email: 'ana@example.com' })
    expect(notice).toBe('Ana is added.')
    expect(calls).toEqual([['manage-staff', { action: 'add', name: 'Ana', role: 'sales', email: 'ana@example.com' }]])
  })

  it('makes a temporary password through manage-staff and hands it back once', async () => {
    const { store, calls } = staffDb(async () => ({ data: { temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T10:00:00Z' }, error: null }))
    expect(await store.makeTempPassword('rj', 'id-1', 'new')).toEqual({ temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T10:00:00Z' })
    expect(calls).toEqual([['manage-staff', { action: 'make_temp_password', staffId: 'id-1', kind: 'new' }]])
  })

  it('Make a new temporary password says so outright to manage-staff', async () => {
    const { store, calls } = staffDb(async () => ({ data: { temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T10:00:00Z' }, error: null }))
    await store.makeTempPassword('rj', 'id-1', 'replace')
    expect(calls).toEqual([['manage-staff', { action: 'make_temp_password', staffId: 'id-1', kind: 'replace' }]])
  })

  it('a refusal over a still-usable temporary password comes back as TempPasswordLive, with the words', async () => {
    const words = 'Jo already has a temporary password. It lasts until Sun 6 Dec at 3:00 pm.'
    const refused = new FunctionsHttpError(new Response(JSON.stringify({ error: words, canReplace: true }), { status: 400 }))
    const { store } = staffDb(async () => ({ data: null, error: refused }))
    const thrown = await store.makeTempPassword('rj', 'id-1', 'new').catch((e: unknown) => e)
    expect(thrown).toBeInstanceOf(TempPasswordLive)
    expect((thrown as Error).message).toBe(words)
  })

  it('a reply with no temporary password is a failure, not a blank one', async () => {
    const { store } = staffDb(async () => ({ data: {}, error: null }))
    await expect(store.makeTempPassword('rj', 'id-1', 'new')).rejects.toThrow(SOMETHING_WENT_WRONG)
  })

  it('Reset PIN clears the PIN through manage-staff', async () => {
    const { store, calls } = staffDb(async () => ({ data: {}, error: null }))
    await store.clearPin('rj', 'id-1')
    expect(calls).toEqual([['manage-staff', { action: 'clear_pin', staffId: 'id-1' }]])
  })

  it('Unlock sign-in goes through manage-staff', async () => {
    const { store, calls } = staffDb(async () => ({ data: {}, error: null }))
    await store.unlockSignIn('rj', 'id-1')
    expect(calls).toEqual([['manage-staff', { action: 'unlock_sign_in', staffId: 'id-1' }]])
  })

  it("shows the function's own words when it refuses", async () => {
    const refused = new FunctionsHttpError(new Response(JSON.stringify({ error: 'You are not allowed to do that.' }), { status: 400 }))
    const { store } = staffDb(async () => ({ data: null, error: refused }))
    const thrown = await store.makeTempPassword('rosie', 'martin', 'new').catch((e: unknown) => e)
    expect((thrown as Error).message).toBe('You are not allowed to do that.')
    expect(thrown).not.toBeInstanceOf(TempPasswordLive)
  })

  it('lists who is not set up from staff_not_set_up', async () => {
    const calls: unknown[] = []
    const db = { rpc: async (name: string) => (calls.push(name), { data: ['a', 'b'], error: null }) }
    expect(await createSupabaseStore(db as never).notSetUp('rj')).toEqual(['a', 'b'])
    expect(calls).toEqual(['staff_not_set_up'])
  })

  it('reads how the signed-in person signs in from my_sign_in_ways', async () => {
    const db = { rpc: async () => ({ data: [{ has_password: true, has_pin: false }], error: null }) }
    expect(await createSupabaseStore(db as never).mySignInWays('rj')).toEqual({ hasPassword: true, hasPin: false })
  })

  it('renames with update_staff, and turns logins off through the function', async () => {
    const { store, calls } = staffDb(async () => ({ data: {}, error: null }))
    await store.updateStaff('tracy', 'id-1', { name: 'Rosie', role: 'sales' })
    await store.setStaffActive('tracy', 'id-1', false)
    expect(calls).toEqual([
      ['update_staff', { p_staff: 'id-1', p_name: 'Rosie', p_role: 'sales' }],
      ['manage-staff', { action: 'set_active', staffId: 'id-1', active: false }],
    ])
  })
})

describe('supabaseStore feedback (Phase 15)', () => {
  const row = { id: 'f1', body: 'Slow map', kind: 'bug', status: 'received', created_on: '2026-11-28', created_at: '2026-11-28T09:00:00+00:00', anonymous: false, mine: true, sender_name: 'Rosie' }
  const rep = { id: 'r1', feedback_id: 'f1', body: 'On it', created_at: '2026-11-28T10:00:00+00:00', seen: false, mine: true, author_name: 'Eyad' }

  /** Records every rpc and answers from `data` (by function name), or with `fail`. Feedback is never read with `from`. */
  function feedbackDb(data: Record<string, unknown> = {}, fail?: { code?: string; message: string }) {
    const rpcs: [string, unknown][] = []
    const from = (table: string) => {
      throw new Error(`feedback must not read ${table} directly`)
    }
    const answer = (name: string) => (name in data ? data[name] : name === 'can_read_feedback' ? true : null)
    const db = { from, rpc: async (name: string, args: unknown) => (rpcs.push([name, args]), { data: fail ? null : answer(name), error: fail ?? null }) }
    return { store: createSupabaseStore(db as never), rpcs }
  }

  it('canReadFeedback asks the database', async () => {
    const { store, rpcs } = feedbackDb()
    expect(await store.canReadFeedback('rj')).toBe(true)
    expect(rpcs).toEqual([['can_read_feedback', undefined]])
  })

  it('sendFeedback sends the text, whether it is anonymous and the kind (left out when none)', async () => {
    const { store, rpcs } = feedbackDb()
    await store.sendFeedback('rosie', { body: '  Slow map  ', anonymous: false, kind: 'bug' })
    await store.sendFeedback('rosie', { body: 'Nice', anonymous: true, kind: null })
    expect(rpcs).toEqual([
      ['send_feedback', { p_body: '  Slow map  ', p_anonymous: false, p_kind: 'bug' }],
      ['send_feedback', { p_body: 'Nice', p_anonymous: true }],
    ])
  })

  it('a send refused by the database shows its words', async () => {
    const { store } = feedbackDb({}, { code: 'P0001', message: "That's 10 for today. You can send more tomorrow." })
    await expect(store.sendFeedback('rosie', { body: 'x', anonymous: false, kind: null })).rejects.toThrow("That's 10 for today. You can send more tomorrow.")
  })

  it("myFeedback reads the two read functions for the caller's own rows, and joins them", async () => {
    const { store, rpcs } = feedbackDb({ feedback_items: [row], feedback_reply_items: [rep] })
    const [item] = await store.myFeedback('rosie')
    expect(item.replies.map((r) => r.body)).toEqual(['On it'])
    expect(rpcs).toEqual([
      ['feedback_items', { p_mine: true }],
      ['feedback_reply_items', { p_mine: true }],
    ])
  })

  it('feedbackInbox asks for everything and keeps the order the database gives', async () => {
    const { store, rpcs } = feedbackDb({ feedback_items: [{ ...row, id: 'b' }, { ...row, id: 'a' }], feedback_reply_items: [] })
    expect((await store.feedbackInbox('eyad')).map((i) => i.id)).toEqual(['b', 'a'])
    expect(rpcs).toEqual([
      ['feedback_items', { p_mine: false }],
      ['feedback_reply_items', { p_mine: false }],
    ])
  })

  it('a read the database refuses with its own words shows them; anything else is the plain fallback', async () => {
    await expect(feedbackDb({}, { code: 'P0001', message: 'Only feedback readers can do that.' }).store.feedbackInbox('rosie')).rejects.toThrow('Only feedback readers can do that.')
    await expect(feedbackDb({}, { code: '42P01', message: 'relation "feedback" does not exist' }).store.myFeedback('rosie')).rejects.toThrow('Something went wrong. Try again.')
  })

  it('reply, status and seen call their functions', async () => {
    const { store, rpcs } = feedbackDb()
    await store.replyFeedback('eyad', 'f1', 'Fixed it')
    await store.setFeedbackStatus('eyad', 'f1', 'working')
    await store.markFeedbackSeen('rosie')
    expect(rpcs).toEqual([
      ['reply_feedback', { p_feedback: 'f1', p_body: 'Fixed it' }],
      ['set_feedback_status', { p_feedback: 'f1', p_status: 'working' }],
      ['mark_feedback_seen', undefined],
    ])
  })

  it('a reply the database refuses shows its words', async () => {
    const { store } = feedbackDb({}, { code: 'P0001', message: "We can't reply to anonymous feedback." })
    await expect(store.replyFeedback('eyad', 'f1', 'x')).rejects.toThrow("We can't reply to anonymous feedback.")
  })
})

describe('the cars load (Phase 35)', () => {
  it('asks only for cars on the board and those picked up in the last 30 days', () => {
    expect(carsLoadFilter(new Date('2026-12-16T00:00:00.000Z'))).toBe('picked_up_at.is.null,picked_up_at.gt.2026-11-16T00:00:00.000Z')
  })

  it('applies that filter to the cars read in load()', async () => {
    const ors: [string, string][] = []
    const query = (table: string): unknown =>
      new Proxy(() => {}, {
        get: (_, prop) => {
          if (prop === 'then') return (done: (v: unknown) => unknown) => done({ data: [], error: null })
          if (prop === 'or') return (filter: string) => (ors.push([table, filter]), query(table))
          return () => query(table)
        },
      })
    const store = createSupabaseStore({ from: query } as never)
    await store.load()
    expect(ors).toHaveLength(1)
    expect(ors[0][0]).toBe('cars')
    expect(ors[0][1]).toMatch(/^picked_up_at\.is\.null,picked_up_at\.gt\.\d{4}-\d{2}-\d{2}T/)
  })
})

describe('supabaseStore.load and the yard blocks (Phase 37)', () => {
  type Reply = { data: unknown[] | null; error: { code?: string; message: string } | null }
  /** Every table is empty except yard_blocks, whose pages come from `blocks`. */
  const load = (blocks: (from: number, to: number) => Reply, handovers: Reply = { data: [], error: null }) => {
    const none: Reply = { data: [], error: null }
    const query = (table: string) => {
      const q: Record<string, unknown> = { then: (done: (r: Reply) => unknown) => Promise.resolve(table === 'task_handovers' ? handovers : none).then(done) }
      for (const m of ['select', 'order', 'or', 'gte']) q[m] = () => q
      q.range = async (from: number, to: number) => (table === 'yard_blocks' ? blocks(from, to) : none)
      return q
    }
    return createSupabaseStore({ from: query } as never).load()
  }
  const row = (id: number) => ({ id: `b${id}`, yard_id: 'moorhouse', kind: 'road', name: null, x: 0, y: 0, w: 160, h: 32 })

  it('reads every page of them', async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => row(i))
    expect((await load((from, to) => ({ data: rows.slice(from, to + 1), error: null }))).blocks).toHaveLength(1001)
  })

  it('still loads when the handovers cannot be read (Phase 38): they only add "Part done" and a line on Reports', async () => {
    const state = await load(() => ({ data: [], error: null }), { data: null, error: { code: '42P01', message: 'relation does not exist' } })
    expect(state.handovers).toEqual([])
  })

  it('fails when they cannot be read, so an empty list never stands in for them and the next save cannot clear the yard', async () => {
    await expect(load(() => ({ data: null, error: { code: '42P01', message: 'relation does not exist' } }))).rejects.toThrow(SOMETHING_WENT_WRONG)
    await expect(load((from) => (from ? { data: null, error: { message: 'timeout' } } : { data: Array.from({ length: 1000 }, (_, i) => row(i)), error: null }))).rejects.toThrow()
  })
})
