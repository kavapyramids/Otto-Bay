// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSupabaseStore } from './supabaseStore.ts'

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
