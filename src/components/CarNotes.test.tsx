// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, CarNotePhotoResult, DataStore } from '../data/store.ts'
import type { CarPanelNote } from '../domain/carNotes.ts'
import { AppProvider } from '../state.tsx'
import CarNotes from './CarNotes.tsx'

// happy-dom cannot decode images: the real shrinking is a canvas redraw (lib/photos.ts).
const shrinking: { active: number; peak: number } = { active: 0, peak: 0 }
vi.mock('../lib/photos.ts', () => ({
  shrinkPhoto: async (f: File) => {
    shrinking.peak = Math.max(shrinking.peak, ++shrinking.active)
    await new Promise((r) => setTimeout(r, 5))
    shrinking.active--
    if (f.name.endsWith('.heic')) throw new Error('nope')
    return new Blob([`shrunk ${f.size}`], { type: 'image/jpeg' })
  },
}))

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const STATE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
const note = (over: Partial<CarPanelNote> = {}): CarPanelNote => ({ source: 'car', id: 'n1', jobId: null, jobType: null, body: 'Dent on rear door', authorName: 'Eyad', at: '2026-11-28T00:00:00Z', mine: true, photoPaths: [], photoAddedBy: [], ...over })

interface Options {
  who?: string
  notes?: CarPanelNote[]
  inYard?: boolean
  hideWhenEmpty?: boolean
  photoResults?: CarNotePhotoResult[]
}

function setup({ who = 'eyad', notes = [], inYard = true, hideWhenEmpty = false, photoResults = [] }: Options = {}) {
  let list = notes
  const results = [...photoResults]
  const store = {
    load: async () => STATE,
    subscribe: () => () => {},
    carPanelNotes: vi.fn(async () => list),
    addCarNote: vi.fn(async (_s: string, _r: string, body: string) => {
      list = [note({ id: 'new', body }), ...list]
      return 'new'
    }),
    addCarNotePhotos: vi.fn(async () => results.shift() ?? { failed: [], error: null }),
    photoUrls: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed-job/${p}`]))),
    carNotePhotoUrls: vi.fn(async (paths: string[]) => Object.fromEntries(paths.map((p) => [p, `https://signed/${p}`]))),
    deleteCarNote: vi.fn(async (_s: string, id: string) => {
      list = list.filter((n) => n.id !== id)
      return { notRemoved: [] as string[] }
    }),
    removeCarNoteFiles: vi.fn(async (_paths: string[]) => [] as string[]),
  }
  const auth = { kind: 'pick', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'demo', store: store as unknown as DataStore, auth } as Backend
  const ui = (rego: string) => (
    <AppProvider backend={backend}>
      <CarNotes rego={rego} inYard={inYard} hideWhenEmpty={hideWhenEmpty} />
    </AppProvider>
  )
  const view = render(ui('GBA101'))
  return { store, ...view, showCar: (rego: string) => view.rerender(ui(rego)) }
}

const jpeg = (name = 'a.jpg') => new File(['x'], name, { type: 'image/jpeg' })

describe('CarNotes', () => {
  it("loads the car's notes straight away: there is no switch to ask first", async () => {
    const { store } = setup()
    await waitFor(() => expect(store.carPanelNotes).toHaveBeenCalledWith('eyad', 'GBA101'))
    expect(await screen.findByRole('heading', { name: 'Notes and photos' })).toBeTruthy()
  })

  it('lists a car\'s notes with who and when, and photo thumbnails', async () => {
    setup({ notes: [note({ photoPaths: ['n1/a.jpg'] }), note({ id: 'n2', body: 'Scratch on bonnet', authorName: 'Rosie', mine: false })] })
    expect(await screen.findByRole('heading', { name: 'Notes and photos' })).toBeTruthy()
    expect(await screen.findByText('Dent on rear door')).toBeTruthy()
    expect(screen.getByText(/Rosie, /)).toBeTruthy()
    expect(await screen.findByRole('button', { name: /open photo 1 of 1 for note on GBA101/i })).toBeTruthy()
  })

  it('lists car notes, finish notes and handover notes together, each saying where it came from, with job photos from their own bucket', async () => {
    const { store } = setup({
      who: 'tracy',
      notes: [
        note({ source: 'handover', id: 'h1', jobId: 't1', jobType: 'Groom car', body: 'Interior done. Outside still to wash.', authorName: 'Eyad', mine: false, at: '2026-11-30T00:00:00Z' }),
        note({ at: '2026-11-29T00:00:00Z' }),
        note({ source: 'finish', id: 't0', jobId: 't0', jobType: 'Service', body: 'New wiper blades', authorName: 'Hemi', mine: false, photoPaths: ['t0/a.jpg'], at: '2026-11-28T00:00:00Z' }),
      ],
    })
    const items = (await screen.findAllByRole('listitem')).filter((li) => li.parentElement?.tagName === 'UL' && li.querySelector('p'))
    expect(items.map((li) => li.querySelector('p')?.textContent)).toEqual(['Handed over, Groom job', 'Car note', 'From a Service job'])
    expect(screen.getByText('Interior done. Outside still to wash.')).toBeTruthy()
    await waitFor(() => expect(store.photoUrls).toHaveBeenCalledWith(['t0/a.jpg']))
    expect(store.carNotePhotoUrls).not.toHaveBeenCalled()
    // Only the car note can be deleted from here.
    expect(screen.getAllByRole('button', { name: /^Delete note/ })).toHaveLength(1)
  })

  it('says so when a car has no notes', async () => {
    setup()
    expect(await screen.findByText('No notes for this car.')).toBeTruthy()
  })

  it('adds a note without photos, says it is saved and shows it', async () => {
    const user = userEvent.setup()
    const { store } = setup()
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    expect(screen.getByText('For example: dent on rear door, or back from the panel shop. No customer names or phone numbers.')).toBeTruthy()
    await user.type(screen.getByLabelText('Note'), 'Scratch on bonnet')
    expect(screen.getByText('17 of 200')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(store.addCarNote).toHaveBeenCalledWith('eyad', 'GBA101', 'Scratch on bonnet'))
    expect(store.addCarNotePhotos).not.toHaveBeenCalled()
    expect((await screen.findAllByRole('status')).some((s) => s.textContent === 'Note saved.')).toBe(true)
    expect(await screen.findByText('Scratch on bonnet')).toBeTruthy()
    expect(screen.queryByLabelText('Note')).toBeNull()
  })

  it('refuses blank text with the database words and saves nothing', async () => {
    const user = userEvent.setup()
    const { store } = setup()
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), '   ')
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Write something first.')
    expect(store.addCarNote).not.toHaveBeenCalled()
  })

  it('shows the database words when the save is refused, and keeps the form', async () => {
    const user = userEvent.setup()
    const { store } = setup()
    store.addCarNote.mockRejectedValueOnce(new Error("That's 30 car notes for today. You can add more tomorrow."))
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect((await screen.findByRole('alert')).textContent).toBe("That's 30 car notes for today. You can add more tomorrow.")
    expect((screen.getByLabelText('Note') as HTMLTextAreaElement).value).toBe('Dent')
  })

  it('takes up to 3 photos with previews you can remove, then saves the note first and the photos after', async () => {
    const user = userEvent.setup()
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    const { store } = setup()
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    expect(screen.getByLabelText('Take a photo').getAttribute('capture')).toBe('environment')
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.upload(screen.getByLabelText('Take a photo'), jpeg('a.jpg'))
    // Both pickers are disabled while a photo is being shrunk, so wait for the first before the second (else the upload is skipped).
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '1 photo added.')).toBe(true))
    await user.upload(screen.getByLabelText('Choose from gallery'), [jpeg('b.jpg'), jpeg('c.jpg'), jpeg('d.jpg')])
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '3 photos added. Up to 3 photos a note.')).toBe(true))
    expect(screen.getByText("Photos aren't saved in demo mode.")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove photo 2' }))
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'Photo removed. 2 photos left.')).toBe(true)
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalledTimes(1))
    const [who, id, blobs] = store.addCarNotePhotos.mock.calls[0] as unknown as [string, string, Blob[]]
    expect([who, id, blobs.length]).toEqual(['eyad', 'new', 2])
    expect(store.addCarNote.mock.invocationCallOrder[0]).toBeLessThan(store.addCarNotePhotos.mock.invocationCallOrder[0])
    expect((await screen.findAllByRole('status')).some((s) => s.textContent === 'Note saved with 2 photos.')).toBe(true)
  })

  it('keeps the note when a photo fails, and retries or skips just the failed photo', async () => {
    const user = userEvent.setup()
    const failedBlob = new Blob(['f'])
    const { store } = setup({ photoResults: [{ failed: [failedBlob], error: 'Something went wrong. Try again.' }, { failed: [], error: null }] })
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.upload(screen.getByLabelText('Choose from gallery'), jpeg())
    await screen.findByText('1 photo added.') // Save is off while the photo is shrunk
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByText("The note is saved, but 1 photo didn't upload.")).toBeTruthy()
    expect(screen.getByText('Something went wrong. Try again.')).toBeTruthy()
    expect(screen.getByText('Dent')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Retry photos' }))
    await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalledTimes(2))
    expect(store.addCarNotePhotos.mock.calls[1]).toEqual(['eyad', 'new', [failedBlob]])
    await waitFor(() => expect(screen.queryByText(/didn't upload/)).toBeNull())
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'Photos added.')).toBe(true)
  })

  it('skips failed photos on request', async () => {
    const user = userEvent.setup()
    setup({ photoResults: [{ failed: [new Blob(['f'])], error: 'x' }] })
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.upload(screen.getByLabelText('Choose from gallery'), jpeg())
    await screen.findByText('1 photo added.') // Save is off while the photo is shrunk
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    await user.click(await screen.findByRole('button', { name: 'Skip photos' }))
    expect(screen.queryByText(/didn't upload/)).toBeNull()
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'A photo was not added.')).toBe(true)
  })

  it('a manager deletes a note after a confirmation; Keep it changes nothing', async () => {
    const user = userEvent.setup()
    const { store } = setup({ who: 'tracy', notes: [note()] })
    await user.click(await screen.findByRole('button', { name: /^Delete note: Dent/ }))
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(store.deleteCarNote).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: /^Delete note: Dent/ }))
    const group = screen.getByRole('group', { name: 'Delete this note?' })
    await user.click(within(group).getByRole('button', { name: 'Delete note' }))
    await waitFor(() => expect(store.deleteCarNote).toHaveBeenCalledWith('tracy', 'n1'))
    expect(await screen.findByText('No notes for this car.')).toBeTruthy()
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'Note deleted.')).toBe(true)
  })

  it('says when a photo file could not be removed, without failing the delete', async () => {
    const user = userEvent.setup()
    const { store } = setup({ who: 'rj', notes: [note({ photoPaths: ['n1/a.jpg'] })] })
    store.deleteCarNote.mockResolvedValueOnce({ notRemoved: ['n1/a.jpg'] })
    await user.click(await screen.findByRole('button', { name: /^Delete note: Dent/ }))
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    expect(await screen.findByText("Note deleted. 1 photo couldn't be removed from storage.")).toBeTruthy()
  })

  it('offers to try removing the photos again, sending just the paths that stayed', async () => {
    const user = userEvent.setup()
    const { store } = setup({ who: 'rj', notes: [note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg'] })] })
    store.deleteCarNote.mockResolvedValueOnce({ notRemoved: ['n1/a.jpg', 'n1/b.jpg'] })
    store.removeCarNoteFiles.mockResolvedValueOnce(['n1/b.jpg']).mockResolvedValueOnce([])
    await user.click(await screen.findByRole('button', { name: /^Delete note: Dent/ }))
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    await user.click(await screen.findByRole('button', { name: 'Try removing the photos again' }))
    expect(store.removeCarNoteFiles).toHaveBeenLastCalledWith(['n1/a.jpg', 'n1/b.jpg'])
    expect(await screen.findByText("1 photo couldn't be removed from storage.")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Try removing the photos again' }))
    expect(store.removeCarNoteFiles).toHaveBeenLastCalledWith(['n1/b.jpg'])
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Try removing the photos again' })).toBeNull())
    expect(screen.getAllByRole('status').some((s) => s.textContent === 'The photos were removed.')).toBe(true)
  })

  it('takes the note off the screen as soon as the delete works, even when the reload after it fails', async () => {
    const user = userEvent.setup()
    const { store } = setup({ who: 'tracy', notes: [note()] })
    await user.click(await screen.findByRole('button', { name: /^Delete note: Dent/ }))
    store.carPanelNotes.mockRejectedValueOnce(new Error("Couldn't reach Ottobay. Check your connection and try again."))
    await user.click(screen.getByRole('button', { name: 'Delete note' }))
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(screen.queryByText('Dent on rear door')).toBeNull()
  })

  it("moves focus to Keep it when the confirmation opens, and back to that note's Delete button after Keep it", async () => {
    const user = userEvent.setup()
    setup({ who: 'tracy', notes: [note(), note({ id: 'n2', body: 'Scratch on bonnet' })] })
    await user.click(await screen.findByRole('button', { name: /^Delete note: Scratch/ }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Keep it' }))
    await user.click(screen.getByRole('button', { name: 'Keep it' }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: /^Delete note: Scratch/ }))
  })

  it('keeps the status region in the page from the start, so a message is announced when its text changes', async () => {
    const { container } = setup({ notes: [note()] })
    await screen.findByText('Dent on rear door')
    expect(container.querySelector('section > p[role="status"]')).toBeTruthy()
  })

  it('hides Add a note while failed photos wait for Retry or Skip, so a second note cannot discard them', async () => {
    const user = userEvent.setup()
    setup({ photoResults: [{ failed: [new Blob(['f'])], error: 'x' }] })
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.upload(screen.getByLabelText('Choose from gallery'), jpeg())
    await screen.findByText('1 photo added.') // Save is off while the photo is shrunk
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    await screen.findByRole('button', { name: 'Retry photos' })
    expect(screen.queryByRole('button', { name: 'Add a note' })).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Skip photos' }))
    expect(screen.getByRole('button', { name: 'Add a note' })).toBeTruthy()
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add a note' })))
  })

  it('says to keep the panel open while photos upload', async () => {
    const user = userEvent.setup()
    const { store } = setup()
    let finish: (r: CarNotePhotoResult) => void = () => {}
    store.addCarNotePhotos.mockImplementationOnce(() => new Promise<CarNotePhotoResult>((r) => (finish = r)))
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.upload(screen.getByLabelText('Choose from gallery'), jpeg())
    await screen.findByText('1 photo added.') // Save is off while the photo is shrunk
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect(await screen.findByText('Keep this open until the photos finish.')).toBeTruthy()
    finish({ failed: [], error: null })
    await waitFor(() => expect(screen.queryByText('Keep this open until the photos finish.')).toBeNull())
  })

  it('shrinks photos one after another, and refuses one that cannot be read when it is picked, naming it', async () => {
    const user = userEvent.setup()
    URL.createObjectURL = vi.fn(() => 'blob:preview')
    URL.revokeObjectURL = vi.fn()
    shrinking.peak = 0
    const { store } = setup()
    await user.click(await screen.findByRole('button', { name: 'Add a note' }))
    await user.upload(screen.getByLabelText('Choose from gallery'), [jpeg('a.jpg'), jpeg('holiday.heic'), jpeg('c.jpg')])
    await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === "2 photos added. holiday.heic couldn't be read. Try another.")).toBe(true))
    expect(shrinking.peak).toBe(1)
    expect(within(screen.getByRole('list', { name: 'Photos to add' })).getAllByRole('listitem')).toHaveLength(2)
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalled())
    expect((store.addCarNotePhotos.mock.calls[0] as unknown as [string, string, Blob[]])[2]).toHaveLength(2)
  })

  it('shows nothing of the last car while the next car loads, and never when its load fails', async () => {
    const { store, showCar } = setup({ notes: [note({ body: 'Car A dent' })] })
    expect(await screen.findByText('Car A dent')).toBeTruthy()
    store.carPanelNotes.mockRejectedValueOnce(new Error("Couldn't reach Ottobay. Check your connection and try again."))
    showCar('GBB202')
    expect((await screen.findByRole('alert')).textContent).toContain("Notes couldn't load.")
    expect(screen.queryByText('Car A dent')).toBeNull()
  })

  it('ignores a slow answer for a car that was left', async () => {
    const { store, showCar } = setup({ notes: [note({ body: 'Car A dent' })] })
    await screen.findByText('Car A dent')
    let late: (n: CarPanelNote[]) => void = () => {}
    store.carPanelNotes.mockImplementationOnce(() => new Promise<CarPanelNote[]>((r) => (late = r)))
    store.carPanelNotes.mockResolvedValueOnce([note({ id: 'c', body: 'Car C scratch' })])
    showCar('GBB202')
    await new Promise((r) => setTimeout(r, 10))
    showCar('GBC303')
    await screen.findByText('Car C scratch')
    late([note({ id: 'x', body: 'Stale' })])
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText('Stale')).toBeNull()
    expect(screen.getByText('Car C scratch')).toBeTruthy()
  })

  it.each(['eyad', 'rosie'])('%s has no Delete button', async (who) => {
    setup({ who, notes: [note()] })
    await screen.findByText('Dent on rear door')
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull()
  })

  it('a car that has left the yard shows its notes but no Add button', async () => {
    setup({ inYard: false, notes: [note()] })
    expect(await screen.findByText('Dent on rear door')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Add a note' })).toBeNull()
  })

  it('hideWhenEmpty draws nothing for a car with no notes, and the notes when it has some', async () => {
    const empty = setup({ inYard: false, hideWhenEmpty: true })
    await waitFor(() => expect(empty.store.carPanelNotes).toHaveBeenCalled())
    await new Promise((r) => setTimeout(r, 20))
    expect(empty.container.textContent).toBe('')
    cleanup()
    setup({ inYard: false, hideWhenEmpty: true, notes: [note()] })
    expect(await screen.findByText('Dent on rear door')).toBeTruthy()
  })

  describe('Add photo on a saved note', () => {
    it("anyone adds a photo to someone else's note: shrunk, sent straight away, and the list reloads", async () => {
      const user = userEvent.setup()
      const { store } = setup({ who: 'rosie', notes: [note({ mine: false, photoPaths: ['n1/a.jpg'], photoAddedBy: ['Eyad'] })] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg('b.jpg'))
      await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalledTimes(1))
      const [who, id, blobs] = store.addCarNotePhotos.mock.calls[0] as unknown as [string, string, Blob[]]
      expect([who, id, blobs.length]).toEqual(['rosie', 'n1', 1])
      expect(await blobs[0].text()).toBe('shrunk 1')
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '1 photo added.')).toBe(true))
      expect(store.carPanelNotes).toHaveBeenCalledTimes(2)
    })

    it('sends only as many as the note has room for, and says so', async () => {
      const user = userEvent.setup()
      const { store } = setup({ notes: [note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg'], photoAddedBy: ['Eyad', 'Eyad'] })] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), [jpeg('c.jpg'), jpeg('d.jpg')])
      await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalledTimes(1))
      expect((store.addCarNotePhotos.mock.calls[0] as unknown as [string, string, Blob[]])[2]).toHaveLength(1)
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '1 photo added. Up to 3 photos a note.')).toBe(true))
    })

    it('a full note has no Add photo, and a short line says it is full', async () => {
      setup({ notes: [note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg', 'n1/c.jpg'], photoAddedBy: ['Eyad', 'Rosie', 'Eyad'] })] })
      expect(await screen.findByText('This note has 3 photos, the most it takes.')).toBeTruthy()
      expect(screen.queryByLabelText(/^Add photo to note/)).toBeNull()
    })

    it('names who added the photos, each once', async () => {
      setup({ notes: [note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg', 'n1/c.jpg'], photoAddedBy: ['Eyad', 'Office', 'Eyad'] })] })
      expect(await screen.findByText('Photos by Eyad, Office')).toBeTruthy()
    })

    it('a photo that fails waits for Retry or Skip, in words that fit a saved note', async () => {
      const user = userEvent.setup()
      const failedBlob = new Blob(['f'])
      const { store } = setup({ notes: [note()], photoResults: [{ failed: [failedBlob], error: 'Up to 3 photos a note.' }, { failed: [], error: null }] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg())
      expect(await screen.findByText("1 photo didn't upload.")).toBeTruthy()
      expect(screen.getByText('Up to 3 photos a note.')).toBeTruthy()
      expect(screen.queryByLabelText(/^Add photo to note/)).toBeNull()
      await user.click(screen.getByRole('button', { name: 'Retry photos' }))
      await waitFor(() => expect(store.addCarNotePhotos.mock.calls[1]).toEqual(['eyad', 'n1', [failedBlob]]))
    })

    it('a second failure on Retry keeps the saved-note words, and focus moves to Retry each time', async () => {
      const user = userEvent.setup()
      const fail = { failed: [new Blob(['f'])], error: 'Something went wrong. Try again.' }
      setup({ notes: [note()], photoResults: [fail, fail] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg())
      const retry = await screen.findByRole('button', { name: 'Retry photos' })
      await waitFor(() => expect(document.activeElement).toBe(retry))
      await user.click(retry)
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === "1 photo didn't upload.")).toBe(true))
      expect(screen.queryByText(/The note is saved/)).toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Retry photos' })))
    })

    it('offers no Retry when the reload shows the note filled up meanwhile, and says it is full', async () => {
      const user = userEvent.setup()
      const { store } = setup({ notes: [note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg'], photoAddedBy: ['Eyad', 'Eyad'] })], photoResults: [{ failed: [new Blob(['f'])], error: 'Something went wrong. Try again.' }] })
      const input = await screen.findByLabelText('Add photo to note: Dent on rear door')
      // Someone else's photo landed meanwhile: the reload after the failure shows the note full.
      store.carPanelNotes.mockResolvedValueOnce([note({ photoPaths: ['n1/a.jpg', 'n1/b.jpg', 'n1/c.jpg'], photoAddedBy: ['Eyad', 'Eyad', 'Rosie'] })])
      await user.upload(input, jpeg())
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === "1 photo didn't upload. This note has 3 photos, the most it takes.")).toBe(true))
      expect(screen.queryByRole('button', { name: 'Retry photos' })).toBeNull()
      expect(screen.queryByText('Something went wrong. Try again.')).toBeNull()
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Notes and photos' })))
    })

    it('gives focus back to that note\'s Add photo after a photo goes in', async () => {
      const user = userEvent.setup()
      setup({ notes: [note()] })
      const input = await screen.findByLabelText('Add photo to note: Dent on rear door')
      await user.upload(input, jpeg())
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === '1 photo added.')).toBe(true))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Add photo to note: Dent on rear door')))
    })

    it('Skip on a car that has left the yard (no Add a note) puts focus on the heading', async () => {
      const user = userEvent.setup()
      setup({ inYard: false, notes: [note()], photoResults: [{ failed: [new Blob(['f'])], error: 'x' }] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg())
      await user.click(await screen.findByRole('button', { name: 'Skip photos' }))
      await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Notes and photos' })))
    })

    it('Add a note is disabled while a photo uploads', async () => {
      const user = userEvent.setup()
      const { store } = setup({ notes: [note()] })
      let finish: (r: CarNotePhotoResult) => void = () => {}
      store.addCarNotePhotos.mockImplementationOnce(() => new Promise<CarNotePhotoResult>((r) => (finish = r)))
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg())
      await waitFor(() => expect((screen.getByRole('button', { name: 'Add a note' }) as HTMLButtonElement).disabled).toBe(true))
      // The photo is shrunk first, so the upload starts a moment after the button goes off: finish only once it has started.
      await waitFor(() => expect(store.addCarNotePhotos).toHaveBeenCalledTimes(1))
      finish({ failed: [], error: null })
      await waitFor(() => expect((screen.getByRole('button', { name: 'Add a note' }) as HTMLButtonElement).disabled).toBe(false))
    })

    it('is there on a car that has left the yard too: a note takes photos at any time', async () => {
      setup({ inYard: false, notes: [note()] })
      expect(await screen.findByLabelText('Add photo to note: Dent on rear door')).toBeTruthy()
    })

    it('a photo that cannot be read sends nothing and names it', async () => {
      const user = userEvent.setup()
      const { store } = setup({ notes: [note()] })
      await user.upload(await screen.findByLabelText('Add photo to note: Dent on rear door'), jpeg('holiday.heic'))
      await waitFor(() => expect(screen.getAllByRole('status').some((s) => s.textContent === "holiday.heic couldn't be read. Try another.")).toBe(true))
      expect(store.addCarNotePhotos).not.toHaveBeenCalled()
    })
  })

  it('says when the list could not load', async () => {
    const user = userEvent.setup()
    const { store } = setup()
    // The first load must be done, or it takes the refusal meant for the reload after Save.
    await screen.findByText('No notes for this car.')
    store.carPanelNotes.mockRejectedValueOnce(new Error("Couldn't reach Ottobay. Check your connection and try again."))
    await user.click(screen.getByRole('button', { name: 'Add a note' }))
    await user.type(screen.getByLabelText('Note'), 'Dent')
    await user.click(screen.getByRole('button', { name: 'Save note' }))
    expect((await screen.findByRole('alert')).textContent).toContain("Notes couldn't load.")
  })
})
