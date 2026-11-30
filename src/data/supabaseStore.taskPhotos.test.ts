// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSupabaseStore } from './supabaseStore.ts'

type Err = { code?: string; message: string }
const PATH = 'job-1/a.jpg'

/** Just enough of the Supabase client: rpc answers per name, and a bucket that records what it was asked to remove. */
function fakeDb(opts: { rpc?: Record<string, { data?: unknown; error?: Err }>; removeResult?: { data: { name: string }[] | null; error: Err | null } } = {}) {
  const calls: [string, unknown][] = []
  const removed: { bucket: string; paths: string[] }[] = []
  const db = {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args])
      const r = opts.rpc?.[name]
      return { data: r?.data ?? null, error: r?.error ?? null }
    },
    storage: {
      from: (bucket: string) => ({
        remove: async (paths: string[]) => {
          removed.push({ bucket, paths })
          return opts.removeResult ?? { data: paths.map((name) => ({ name })), error: null }
        },
      }),
    },
  }
  return { store: createSupabaseStore(db as never), calls, removed }
}

describe('supabaseStore deleteTaskPhoto', () => {
  it('deletes the row, then removes the file the database named from the job-photos bucket', async () => {
    const { store, calls, removed } = fakeDb({ rpc: { delete_task_photo: { data: [PATH] } } })
    expect(await store.deleteTaskPhoto('tracy', PATH)).toEqual({ notRemoved: [] })
    expect(calls).toEqual([['delete_task_photo', { p_path: PATH }]])
    expect(removed).toEqual([{ bucket: 'job-photos', paths: [PATH] }])
  })

  it('also removes the leftover files the database listed in that job folder, in the same call', async () => {
    const files = [PATH, 'job-1/old.jpg', 'job-1/older.jpg']
    const { store, removed } = fakeDb({ rpc: { delete_task_photo: { data: files } } })
    expect(await store.deleteTaskPhoto('tracy', PATH)).toEqual({ notRemoved: [] })
    expect(removed).toEqual([{ bucket: 'job-photos', paths: files }])
  })

  it('a file that will not delete is handed back, not thrown: the photo is already gone from the job', async () => {
    const failed = fakeDb({ rpc: { delete_task_photo: { data: [PATH, 'job-1/old.jpg'] } }, removeResult: { data: null, error: { message: 'bucket offline' } } })
    expect(await failed.store.deleteTaskPhoto('tracy', PATH)).toEqual({ notRemoved: [PATH, 'job-1/old.jpg'] })
    const missing = fakeDb({ rpc: { delete_task_photo: { data: [PATH] } }, removeResult: { data: [], error: null } })
    expect(await missing.store.deleteTaskPhoto('tracy', PATH)).toEqual({ notRemoved: [PATH] })
  })

  it('a refusal from the database throws its words and removes no file', async () => {
    for (const message of ['You are not allowed to do that.', 'Unknown photo.']) {
      const { store, removed } = fakeDb({ rpc: { delete_task_photo: { error: { code: message.startsWith('Unknown') ? 'P0001' : '42501', message } } } })
      await expect(store.deleteTaskPhoto('eyad', PATH)).rejects.toThrow(message)
      expect(removed).toHaveLength(0)
    }
  })

  it('a database fault shows the plain fallback, not Postgres words', async () => {
    const { store, removed } = fakeDb({ rpc: { delete_task_photo: { error: { code: '57014', message: 'canceling statement' } } } })
    await expect(store.deleteTaskPhoto('tracy', PATH)).rejects.toThrow('Something went wrong. Try again.')
    expect(removed).toHaveLength(0)
  })

  it('removeTaskPhotoFiles returns just the paths that stayed, so a retry can send those', async () => {
    const paths = ['j/a.jpg', 'j/b.jpg']
    expect(await fakeDb().store.removeTaskPhotoFiles(paths)).toEqual([])
    expect(await fakeDb({ removeResult: { data: [{ name: paths[0] }], error: null } }).store.removeTaskPhotoFiles(paths)).toEqual([paths[1]])
    const none = fakeDb()
    expect(await none.store.removeTaskPhotoFiles([])).toEqual([])
    expect(none.removed).toHaveLength(0)
  })
})
