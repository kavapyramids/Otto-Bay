// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createDemoStore, DEMO_KEY } from './demoStore.ts'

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
const jpeg = () => new Blob(['x'], { type: 'image/jpeg' })

beforeEach(() => {
  storage = memoryStorage()
  clock = new Date('2026-11-28T10:00:00+13:00')
  store = createDemoStore(storage, () => clock, { admin: true })
})

describe('demo car notes', () => {
  it('anyone signed in adds a note to a car in the yard; it lists newest first with its author and mine', async () => {
    await store.addCarNote('eyad', 'GBA101', '  Dent on rear door  ')
    clock = new Date(clock.getTime() + 60_000)
    await store.addCarNote('rosie', 'gba101', 'Scratch on bonnet')
    const notes = await store.carNotesFor('eyad', 'GBA101')
    expect(notes.map((n) => [n.body, n.authorName, n.mine])).toEqual([
      ['Scratch on bonnet', 'Rosie', false],
      ['Dent on rear door', 'Eyad', true],
    ])
    expect(notes[1]).toMatchObject({ createdAt: new Date('2026-11-28T10:00:00+13:00').toISOString(), photoPaths: [] })
    expect(await store.carNotesFor('eyad', 'GBA202')).toEqual([])
  })

  it('names the admin as Office to staff and Karlos (KP) to the admin, as car_notes_for (Phase 26)', async () => {
    await store.addCarNote('karlos', 'GBA101', 'Chip in windscreen')
    for (const viewer of ['eyad', 'rosie', 'tracy', 'rj']) expect((await store.carNotesFor(viewer, 'GBA101'))[0].authorName).toBe('Office')
    expect((await store.carNotesFor('karlos', 'GBA101'))[0].authorName).toBe('Karlos (KP)')
  })

  it('refuses blank text, over 200 characters and an unknown car, in the database words', async () => {
    await expect(store.addCarNote('eyad', 'GBA101', '   ')).rejects.toThrow('Write something first.')
    await expect(store.addCarNote('eyad', 'GBA101', 'x'.repeat(201))).rejects.toThrow('A note can be up to 200 characters.')
    await expect(store.addCarNote('eyad', 'ZZZ999', 'Dent')).rejects.toThrow('Unknown car: ZZZ999')
  })

  it('refuses a turned-off login', async () => {
    await store.setStaffActive('tracy', 'rosie', false)
    await expect(store.addCarNote('rosie', 'GBA101', 'Dent')).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
  })

  it('allows 30 notes a person a yard day, then says so; tomorrow is fine, and others are not held up', async () => {
    for (let i = 0; i < 30; i++) await store.addCarNote('eyad', 'GBA101', `Note ${i}`)
    await expect(store.addCarNote('eyad', 'GBA101', 'One more')).rejects.toThrow("That's 30 car notes for today. You can add more tomorrow.")
    await store.addCarNote('charlie', 'GBA101', 'Still fine')
    clock = new Date('2026-11-29T08:00:00+13:00')
    await expect(store.addCarNote('eyad', 'GBA101', 'Next day')).resolves.toBeTruthy()
  })

  it('keeps a note after the car leaves the yard, and refuses a new one', async () => {
    await store.addCarNote('eyad', 'GBA101', 'Dent on rear door')
    await store.removeCar('eyad', 'GBA101')
    expect((await store.carNotesFor('eyad', 'GBA101')).map((n) => n.body)).toEqual(['Dent on rear door'])
    await expect(store.addCarNote('eyad', 'GBA101', 'Another')).rejects.toThrow('Unknown car: GBA101')
  })

  it('keeps notes under their own key, and Reset demo data leaves them alone', async () => {
    await store.addCarNote('eyad', 'GBA101', 'Dent')
    const keys = storage.keys().filter((k) => k !== DEMO_KEY)
    expect(keys.some((k) => k.includes('car-notes'))).toBe(true)
    await store.reset('rj')
    expect(await store.carNotesFor('eyad', 'GBA101')).toHaveLength(1)
  })

  it('notes survive a fresh store on the same storage', async () => {
    await store.addCarNote('eyad', 'GBA101', 'Dent')
    const again = createDemoStore(storage, () => clock)
    expect(await again.carNotesFor('eyad', 'GBA101')).toHaveLength(1)
  })
})

describe('demo car note photos', () => {
  it('the author adds photos in memory and gets links for them', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    expect(await store.addCarNotePhotos('eyad', id, [jpeg(), jpeg()])).toEqual({ failed: [], error: null })
    const [note] = await store.carNotesFor('eyad', 'GBA101')
    expect(note.photoPaths).toHaveLength(2)
    const urls = await store.carNotePhotoUrls(note.photoPaths)
    expect(Object.keys(urls).sort()).toEqual([...note.photoPaths].sort())
  })

  it('a fresh store has no photos (memory only) but keeps the note', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    await store.addCarNotePhotos('eyad', id, [jpeg()])
    const again = createDemoStore(storage, () => clock)
    expect((await again.carNotesFor('eyad', 'GBA101'))[0].photoPaths).toEqual([])
  })

  it('stops at 3 photos: the rest come back as failed with the database words', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    const four = [jpeg(), jpeg(), jpeg(), jpeg()]
    const result = await store.addCarNotePhotos('eyad', id, four)
    expect(result).toEqual({ failed: [four[3]], error: 'Up to 3 photos a note.' })
  })

  it('stops at 20 photos a person a day, like the file guard', async () => {
    for (let i = 0; i < 6; i += 1) {
      const id = await store.addCarNote('eyad', 'GBA101', `Dent ${i}`)
      expect((await store.addCarNotePhotos('eyad', id, [jpeg(), jpeg(), jpeg()])).error).toBeNull()
    }
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent 7')
    const three = [jpeg(), jpeg(), jpeg()]
    const result = await store.addCarNotePhotos('eyad', id, three)
    expect(result.failed).toEqual(three.slice(2))
    expect(result.error).toBe("That's 20 car note photos for today. You can add more tomorrow.")
    clock = new Date('2026-11-29T10:00:00+13:00')
    const next = await store.addCarNote('eyad', 'GBA101', 'Dent tomorrow')
    expect((await store.addCarNotePhotos('eyad', next, [jpeg()])).error).toBeNull()
  })

  it('anyone adds photos to any note, days later, and the note says who added each', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    clock = new Date('2026-12-02T09:00:00+13:00')
    expect(await store.addCarNotePhotos('rosie', id, [jpeg()])).toEqual({ failed: [], error: null })
    expect(await store.addCarNotePhotos('karlos', id, [jpeg()])).toEqual({ failed: [], error: null })
    const [note] = await store.carNotesFor('eyad', 'GBA101')
    expect(note.photoPaths).toHaveLength(2)
    expect(note.photoAddedBy).toEqual(['Rosie', 'Office'])
    expect((await store.carNotesFor('karlos', 'GBA101'))[0].photoAddedBy).toEqual(['Rosie', 'Karlos (KP)'])
  })

  it('3 photos a note in total, whoever adds them', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    await store.addCarNotePhotos('eyad', id, [jpeg(), jpeg()])
    const two = [jpeg(), jpeg()]
    expect(await store.addCarNotePhotos('charlie', id, two)).toEqual({ failed: [two[1]], error: 'Up to 3 photos a note.' })
    expect((await store.carNotesFor('eyad', 'GBA101'))[0].photoAddedBy).toEqual(['Eyad', 'Eyad', 'Charlie'])
  })

  it('counts the 20 a day by who adds them, on anyone\'s notes', async () => {
    for (let i = 0; i < 7; i += 1) {
      const id = await store.addCarNote('eyad', 'GBA101', `Eyad's ${i}`)
      await store.addCarNotePhotos('rosie', id, i < 6 ? [jpeg(), jpeg(), jpeg()] : [jpeg(), jpeg()])
    }
    const id = await store.addCarNote('eyad', 'GBA101', 'One more')
    const x = jpeg()
    expect(await store.addCarNotePhotos('rosie', id, [x])).toEqual({ failed: [x], error: "That's 20 car note photos for today. You can add more tomorrow." })
    expect((await store.addCarNotePhotos('eyad', id, [jpeg()])).error).toBeNull()
  })

  it('refuses a turned-off login', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    await store.setStaffActive('tracy', 'rosie', false)
    await expect(store.addCarNotePhotos('rosie', id, [jpeg()])).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
  })

  it('an unknown note is refused', async () => {
    const x = jpeg()
    expect(await store.addCarNotePhotos('eyad', 'nope', [x])).toEqual({ failed: [x], error: 'Unknown note.' })
  })
})

describe('demo car note deleting', () => {
  it('managers, general managers and the admin delete a note and its photos; others are refused', async () => {
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    await store.addCarNotePhotos('eyad', id, [jpeg()])
    const [{ photoPaths }] = await store.carNotesFor('eyad', 'GBA101')
    for (const who of ['eyad', 'rosie']) await expect(store.deleteCarNote(who, id)).rejects.toThrow('You are not allowed to do that.')
    expect(await store.deleteCarNote('tracy', id)).toEqual({ notRemoved: [] })
    expect(await store.carNotesFor('eyad', 'GBA101')).toEqual([])
    expect(await store.carNotePhotoUrls(photoPaths)).toEqual({})
    for (const who of ['rj', 'karlos']) {
      const next = await store.addCarNote('eyad', 'GBA101', `For ${who}`)
      await expect(store.deleteCarNote(who, next)).resolves.toEqual({ notRemoved: [] })
    }
  })

  it('revokes the preview links of the photos it deletes, and removeCarNoteFiles has nothing left to remove', async () => {
    const revoke = vi.fn()
    URL.createObjectURL = vi.fn(() => 'blob:one')
    URL.revokeObjectURL = revoke
    const id = await store.addCarNote('eyad', 'GBA101', 'Dent')
    await store.addCarNotePhotos('eyad', id, [jpeg()])
    const [{ photoPaths }] = await store.carNotesFor('eyad', 'GBA101')
    await store.carNotePhotoUrls(photoPaths)
    await store.deleteCarNote('tracy', id)
    expect(revoke).toHaveBeenCalledWith('blob:one')
    expect(await store.removeCarNoteFiles(photoPaths)).toEqual([])
  })

  it('an unknown note is refused', async () => {
    await expect(store.deleteCarNote('tracy', 'nope')).rejects.toThrow('Unknown note.')
  })
})
