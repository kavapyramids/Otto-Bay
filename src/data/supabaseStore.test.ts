// @vitest-environment happy-dom
import { FunctionsHttpError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createSupabaseStore, functionError, readAllPages, SavedNotRefreshed } from './supabaseStore.ts'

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
    expect(await functionError(Object.assign(new Error('Failed to send a request to the Edge Function'), { name: 'FunctionsFetchError' }))).toBe("Couldn't reach Groomers Bay. Check your connection and try again.")
  })
})

describe('supabaseStore reads use the same rule', () => {
  it('myProfile shows only a deliberate refusal, never raw database text', async () => {
    const select = (error: object) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error }) }) }) }) })
    const profile = (error: object) => createSupabaseStore(select(error) as never).myProfile('rj')
    await expect(profile({ code: '42501', message: 'permission denied for table staff_emails' })).rejects.toThrow('Something went wrong. Try again.')
    await expect(profile({ code: 'P0001', message: 'You are not allowed to do that.' })).rejects.toThrow('You are not allowed to do that.')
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

  it('adds someone through the manage-staff function and hands back the PIN once', async () => {
    const { store, calls } = staffDb(async () => ({ data: { pin: '123456' }, error: null }))
    const { pin } = await store.addStaff('rj', { name: 'Ana', role: 'sales' })
    expect(pin).toBe('123456')
    expect(calls).toEqual([['manage-staff', { action: 'add', name: 'Ana', role: 'sales' }]])
  })

  it("shows the function's own words when it refuses", async () => {
    const refused = new FunctionsHttpError(new Response(JSON.stringify({ error: 'You are not allowed to do that.' }), { status: 400 }))
    const { store } = staffDb(async () => ({ data: null, error: refused }))
    await expect(store.resetPin('rosie', 'martin')).rejects.toThrow('You are not allowed to do that.')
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
