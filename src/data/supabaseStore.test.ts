// @vitest-environment happy-dom
import { FunctionsHttpError } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { createSupabaseStore, readAllPages } from './supabaseStore.ts'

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
