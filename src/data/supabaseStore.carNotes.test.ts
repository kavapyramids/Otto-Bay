// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { createSupabaseStore } from './supabaseStore.ts'

type Err = { code?: string; message: string }
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const NOTE = '3f2b8c1e-5d4a-4b7e-9c3d-1a2b3c4d5e6f'

/** Just enough of the Supabase client: rpc answers per name, and a storage bucket that records what it was asked. */
function fakeDb(opts: { rpc?: Record<string, { data?: unknown; error?: Err }>; uploadFails?: number[]; uploadError?: Err & { name?: string }; removeResult?: { data: { name: string }[] | null; error: Err | null } } = {}) {
  const calls: [string, unknown][] = []
  const uploads: { bucket: string; path: string; type?: string }[] = []
  const removed: { bucket: string; paths: string[] }[] = []
  const signed: { bucket: string; paths: string[]; seconds: number }[] = []
  let n = 0
  const db = {
    rpc: async (name: string, args: unknown) => {
      calls.push([name, args])
      const r = opts.rpc?.[name]
      return { data: r?.data ?? null, error: r?.error ?? null }
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string, _blob: Blob, o: { contentType?: string }) => {
          uploads.push({ bucket, path, type: o.contentType })
          return opts.uploadFails?.includes(++n) ? { data: null, error: opts.uploadError ?? { message: 'bucket offline' } } : { data: {}, error: null }
        },
        createSignedUrls: async (paths: string[], seconds: number) => {
          signed.push({ bucket, paths, seconds })
          return { data: paths.map((path) => ({ path, signedUrl: `https://signed/${path}` })), error: null }
        },
        remove: async (paths: string[]) => {
          removed.push({ bucket, paths })
          return opts.removeResult ?? { data: paths.map((name) => ({ name })), error: null }
        },
      }),
    },
  }
  return { store: createSupabaseStore(db as never), calls, uploads, removed, signed }
}

describe('supabaseStore car notes', () => {
  it('carNotesEnabled is the database answer, and false for anything but true', async () => {
    expect(await fakeDb({ rpc: { car_notes_enabled: { data: true } } }).store.carNotesEnabled('eyad')).toBe(true)
    expect(await fakeDb({ rpc: { car_notes_enabled: { data: false } } }).store.carNotesEnabled('eyad')).toBe(false)
    expect(await fakeDb({ rpc: { car_notes_enabled: { data: null } } }).store.carNotesEnabled('eyad')).toBe(false)
  })

  it('carNotesFor asks for the rego and returns notes as the app shapes them, in the database order', async () => {
    const { store, calls } = fakeDb({
      rpc: {
        car_notes_for: {
          data: [
            { id: 'n2', body: 'Scratch on bonnet', author_name: 'Karlos (KP)', created_at: '2026-11-28T09:00:00+00:00', mine: false, photo_paths: ['n2/a.jpg'] },
            { id: 'n1', body: 'Dent on rear door', author_name: 'Eyad', created_at: '2026-11-27T01:00:00Z', mine: true, photo_paths: [] },
          ],
        },
      },
    })
    expect(await store.carNotesFor('eyad', 'GBA101')).toEqual([
      { id: 'n2', body: 'Scratch on bonnet', authorName: 'Karlos (KP)', createdAt: '2026-11-28T09:00:00.000Z', mine: false, photoPaths: ['n2/a.jpg'] },
      { id: 'n1', body: 'Dent on rear door', authorName: 'Eyad', createdAt: '2026-11-27T01:00:00.000Z', mine: true, photoPaths: [] },
    ])
    expect(calls).toEqual([['car_notes_for', { p_rego: 'GBA101' }]])
  })

  it('addCarNote sends the rego and text and returns the new id; a refusal shows the database words', async () => {
    const ok = fakeDb({ rpc: { add_car_note: { data: NOTE } } })
    expect(await ok.store.addCarNote('eyad', 'GBA101', 'Dent')).toBe(NOTE)
    expect(ok.calls).toEqual([['add_car_note', { p_rego: 'GBA101', p_body: 'Dent' }]])
    const no = fakeDb({ rpc: { add_car_note: { error: { code: 'P0001', message: "Car notes aren't switched on yet." } } } })
    await expect(no.store.addCarNote('eyad', 'GBA101', 'Dent')).rejects.toThrow("Car notes aren't switched on yet.")
  })

  it('addCarNotePhotos uploads each photo to <note>/<random v4 id>.jpg in the car-note-photos bucket, then lists it', async () => {
    const { store, calls, uploads } = fakeDb()
    const result = await store.addCarNotePhotos('eyad', NOTE, [new Blob(['a']), new Blob(['b'])])
    expect(result).toEqual({ failed: [], error: null })
    expect(uploads).toHaveLength(2)
    for (const u of uploads) {
      expect(u.bucket).toBe('car-note-photos')
      expect(u.type).toBe('image/jpeg')
      expect(u.path.startsWith(`${NOTE}/`)).toBe(true)
      expect(u.path.slice(NOTE.length + 1, -4)).toMatch(UUID)
      expect(u.path.endsWith('.jpg')).toBe(true)
    }
    expect(uploads[0].path).not.toBe(uploads[1].path)
    expect(calls).toEqual(uploads.map((u) => ['add_car_note_photo', { p_note: NOTE, p_path: u.path }]))
  })

  it('addCarNotePhotos keeps going when one photo fails, and hands back just the ones that failed', async () => {
    const a = new Blob(['a'])
    const b = new Blob(['b'])
    const c = new Blob(['c'])
    const { store, calls } = fakeDb({ uploadFails: [2] })
    const result = await store.addCarNotePhotos('eyad', NOTE, [a, b, c])
    expect(result.failed).toEqual([b])
    expect(result.error).toBe('Something went wrong. Try again.')
    expect(calls).toHaveLength(2)
  })

  it('addCarNotePhotos removes the file it just uploaded when listing it fails, so a retry leaves no unlisted file', async () => {
    const x = new Blob(['x'])
    const { store, uploads, removed } = fakeDb({ rpc: { add_car_note_photo: { error: { code: 'P0001', message: 'Up to 3 photos a note.' } } } })
    expect(await store.addCarNotePhotos('eyad', NOTE, [x])).toEqual({ failed: [x], error: 'Up to 3 photos a note.' })
    expect(removed).toEqual([{ bucket: 'car-note-photos', paths: [uploads[0].path] }])
  })

  it('addCarNotePhotos still reports the failure when that clean-up remove fails too, and removes nothing when the upload itself failed', async () => {
    const x = new Blob(['x'])
    const both = fakeDb({ rpc: { add_car_note_photo: { error: { code: 'P0001', message: 'Up to 3 photos a note.' } } }, removeResult: { data: null, error: { message: 'offline' } } })
    expect(await both.store.addCarNotePhotos('eyad', NOTE, [x])).toEqual({ failed: [x], error: 'Up to 3 photos a note.' })
    const up = fakeDb({ uploadFails: [1] })
    await up.store.addCarNotePhotos('eyad', NOTE, [x])
    expect(up.removed).toHaveLength(0)
  })

  it('addCarNotePhotos reports a refused photo with the database words', async () => {
    const x = new Blob(['x'])
    const { store } = fakeDb({ rpc: { add_car_note_photo: { error: { code: 'P0001', message: 'Photos can be added for 15 minutes after the note is written.' } } } })
    expect(await store.addCarNotePhotos('eyad', NOTE, [x])).toEqual({ failed: [x], error: 'Photos can be added for 15 minutes after the note is written.' })
  })

  it('addCarNotePhotos shows the file guard words (Storage answers AccessDenied, not a SQLSTATE) and hides Storage own wording', async () => {
    const guard = fakeDb({ uploadFails: [1], uploadError: { name: 'StorageApiError', code: 'AccessDenied', message: "That's 20 car note photos for today. You can add more tomorrow." } })
    expect((await guard.store.addCarNotePhotos('eyad', NOTE, [new Blob(['a'])])).error).toBe("That's 20 car note photos for today. You can add more tomorrow.")
    const policy = fakeDb({ uploadFails: [1], uploadError: { name: 'StorageApiError', code: 'AccessDenied', message: 'new row violates row-level security policy' } })
    expect((await policy.store.addCarNotePhotos('eyad', NOTE, [new Blob(['a'])])).error).toBe('Something went wrong. Try again.')
  })

  it('carNotePhotoUrls signs links for the car-note-photos bucket, and asks for nothing when there are no paths', async () => {
    const { store, signed } = fakeDb()
    expect(await store.carNotePhotoUrls([])).toEqual({})
    expect(signed).toHaveLength(0)
    expect(await store.carNotePhotoUrls([`${NOTE}/a.jpg`])).toEqual({ [`${NOTE}/a.jpg`]: `https://signed/${NOTE}/a.jpg` })
    expect(signed).toEqual([{ bucket: 'car-note-photos', paths: [`${NOTE}/a.jpg`], seconds: 3600 }])
  })

  it('deleteCarNote deletes the note, then removes the files the database named', async () => {
    const { store, calls, removed } = fakeDb({ rpc: { delete_car_note: { data: [`${NOTE}/a.jpg`, `${NOTE}/b.jpg`] } } })
    expect(await store.deleteCarNote('rj', NOTE)).toEqual({ notRemoved: [] })
    expect(calls).toEqual([['delete_car_note', { p_note: NOTE }]])
    expect(removed).toEqual([{ bucket: 'car-note-photos', paths: [`${NOTE}/a.jpg`, `${NOTE}/b.jpg`] }])
  })

  it('deleteCarNote with no photos removes no files', async () => {
    const { store, removed } = fakeDb({ rpc: { delete_car_note: { data: [] } } })
    expect(await store.deleteCarNote('rj', NOTE)).toEqual({ notRemoved: [] })
    expect(removed).toHaveLength(0)
  })

  it('deleteCarNote counts files that would not delete instead of throwing', async () => {
    const paths = [`${NOTE}/a.jpg`, `${NOTE}/b.jpg`]
    const failed = fakeDb({ rpc: { delete_car_note: { data: paths } }, removeResult: { data: null, error: { message: 'bucket offline' } } })
    expect(await failed.store.deleteCarNote('rj', NOTE)).toEqual({ notRemoved: paths })
    const partly = fakeDb({ rpc: { delete_car_note: { data: paths } }, removeResult: { data: [{ name: paths[0] }], error: null } })
    expect(await partly.store.deleteCarNote('rj', NOTE)).toEqual({ notRemoved: [paths[1]] })
  })

  it('removeCarNoteFiles removes by path and returns just the paths that stayed, so a retry can send those', async () => {
    const paths = [`${NOTE}/a.jpg`, `${NOTE}/b.jpg`]
    const ok = fakeDb()
    expect(await ok.store.removeCarNoteFiles(paths)).toEqual([])
    expect(ok.removed).toEqual([{ bucket: 'car-note-photos', paths }])
    expect(await fakeDb({ removeResult: { data: null, error: { message: 'bucket offline' } } }).store.removeCarNoteFiles(paths)).toEqual(paths)
    expect(await fakeDb({ removeResult: { data: [{ name: paths[0] }], error: null } }).store.removeCarNoteFiles(paths)).toEqual([paths[1]])
    const none = fakeDb()
    expect(await none.store.removeCarNoteFiles([])).toEqual([])
    expect(none.removed).toHaveLength(0)
  })

  it('deleteCarNote refused by the database throws its words and removes no files', async () => {
    const { store, removed } = fakeDb({ rpc: { delete_car_note: { error: { code: '42501', message: 'You are not allowed to do that.' } } } })
    await expect(store.deleteCarNote('eyad', NOTE)).rejects.toThrow('You are not allowed to do that.')
    expect(removed).toHaveLength(0)
  })
})
