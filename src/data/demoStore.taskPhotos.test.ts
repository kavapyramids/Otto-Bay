// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { createDemoStore } from './demoStore.ts'
import type { DataStore } from './store.ts'

const NOW = new Date('2026-11-28T10:00:00+13:00')
const jpeg = () => new Blob(['x'], { type: 'image/jpeg' })
let store: DataStore

function memoryStorage() {
  const items = new Map<string, string>()
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), removeItem: (k: string) => void items.delete(k) }
}

/** A job Eyad has finished, with two photos on it. */
async function jobWithPhotos() {
  const { taskId } = await store.createTask('rosie', { type: 'Groom car', details: '', rego: 'GBA101', priority: 'low', startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: null })
  await store.startTask('eyad', taskId!)
  await store.finishTask('eyad', taskId!, {})
  const state = await store.addTaskPhotos('eyad', taskId!, [jpeg(), jpeg()])
  return { taskId: taskId!, paths: state.photos.filter((p) => p.taskId === taskId).map((p) => p.path) }
}

beforeEach(() => {
  store = createDemoStore(memoryStorage(), () => NOW)
})

describe('demo deleteTaskPhoto', () => {
  it('a manager deletes one photo: it is gone from the job, its link is gone, and photo_removed is logged', async () => {
    const { taskId, paths } = await jobWithPhotos()
    await expect(store.deleteTaskPhoto('tracy', paths[0])).resolves.toEqual({ notRemoved: [] })
    const state = await store.load()
    expect(state.photos.filter((p) => p.taskId === taskId).map((p) => p.path)).toEqual([paths[1]])
    expect(await store.photoUrls([paths[0]])).toEqual({})
    expect(state.log.at(-1)).toMatchObject({ staffId: 'tracy', action: 'photo_removed', taskId })
  })

  it('the general manager and the admin delete too', async () => {
    const admin = createDemoStore(memoryStorage(), () => NOW, { admin: true })
    const { taskId } = await admin.createTask('rosie', { type: 'Groom car', details: '', rego: 'GBA101', priority: 'low', startBy: null, doneBy: null, assignedTo: 'eyad', scheduledFor: null })
    await admin.startTask('eyad', taskId!)
    await admin.finishTask('eyad', taskId!, {})
    const { photos } = await admin.addTaskPhotos('eyad', taskId!, [jpeg(), jpeg()])
    await admin.deleteTaskPhoto('rj', photos[0].path)
    await admin.deleteTaskPhoto('karlos', photos[1].path)
    expect((await admin.load()).photos).toEqual([])
  })

  it('a groomer or sales person is refused in the database words, and nothing is deleted', async () => {
    const { paths } = await jobWithPhotos()
    await expect(store.deleteTaskPhoto('eyad', paths[0])).rejects.toThrow('You are not allowed to do that.')
    await expect(store.deleteTaskPhoto('rosie', paths[0])).rejects.toThrow('You are not allowed to do that.')
    expect((await store.load()).photos).toHaveLength(2)
  })

  it('an unknown or already deleted photo is "Unknown photo."', async () => {
    const { paths } = await jobWithPhotos()
    await store.deleteTaskPhoto('tracy', paths[0])
    await expect(store.deleteTaskPhoto('tracy', paths[0])).rejects.toThrow('Unknown photo.')
    await expect(store.deleteTaskPhoto('tracy', 'nope/none.jpg')).rejects.toThrow('Unknown photo.')
  })

  it('a deleted photo frees its place on the job', async () => {
    const { taskId, paths } = await jobWithPhotos()
    await store.addTaskPhotos('eyad', taskId, [jpeg()])
    await store.deleteTaskPhoto('tracy', paths[0])
    await expect(store.addTaskPhotos('eyad', taskId, [jpeg()])).resolves.toBeTruthy()
  })

  it('removeTaskPhotoFiles has nothing left to remove in the demo', async () => {
    await expect(store.removeTaskPhotoFiles(['a/b.jpg'])).resolves.toEqual([])
  })
})
