// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import FinishDialog from './FinishDialog.tsx'

afterEach(cleanup)

describe('FinishDialog', () => {
  it('finishes with a note and a flag', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    render(<FinishDialog title="Groom car GBA101" onDone={onDone} onClose={() => {}} />)
    expect(screen.getByRole('dialog', { name: 'Finish: Groom car GBA101' })).toBeTruthy()
    await user.type(screen.getByLabelText('Done. Anything to add? (optional)'), 'Car was in L-2')
    await user.click(screen.getByLabelText(/Flag a problem/))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: 'Car was in L-2', flagged: true }, [])
  })

  it('finishes with nothing added when the groomer just taps Done', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    render(<FinishDialog title="Groom car" onDone={onDone} onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: '', flagged: false }, [])
  })

  it('adds up to 3 photos from the camera or the gallery', async () => {
    const onDone = vi.fn()
    const user = userEvent.setup()
    const jpeg = (name: string) => new File(['x'], name, { type: 'image/jpeg' })
    render(<FinishDialog title="Groom car GBA202" onDone={onDone} onClose={() => {}} />)
    const camera = screen.getByLabelText('Take a photo')
    expect(camera.getAttribute('capture')).toBe('environment')
    expect(camera.getAttribute('accept')).toBe('image/*')
    await user.upload(camera, jpeg('a.jpg'))
    await user.upload(screen.getByLabelText('Choose from gallery'), [jpeg('b.jpg'), jpeg('c.jpg'), jpeg('d.jpg')])
    expect(screen.getByRole('status').textContent).toBe('3 photos added. Up to 3 photos a job.')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone.mock.calls[0][1].map((f: File) => f.name)).toEqual(['a.jpg', 'b.jpg', 'c.jpg'])
  })

  it('caps the note at 500 characters and shows Saving… (disabled) while a write is in flight', () => {
    render(<FinishDialog title="Groom car" busy onDone={() => {}} onClose={() => {}} />)
    expect(screen.getByLabelText('Done. Anything to add? (optional)').getAttribute('maxlength')).toBe('500')
    const button = screen.getByRole('button', { name: 'Saving…' }) as HTMLButtonElement
    expect(button.disabled).toBe(true)
  })

  it('after a finish whose photos did not upload, offers Retry photos or Skip photos', async () => {
    const onRetry = vi.fn()
    const onSkip = vi.fn()
    const user = userEvent.setup()
    render(<FinishDialog title="Groom car GBA101" retryPhotos={{ count: 2, onRetry, onSkip }} onDone={() => {}} onClose={() => {}} />)
    expect(screen.getByText("The job is finished, but 2 photos didn't upload.")).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Retry photos' }))
    await user.click(screen.getByRole('button', { name: 'Skip photos' }))
    expect(onRetry).toHaveBeenCalledOnce()
    expect(onSkip).toHaveBeenCalledOnce()
  })

  it('Esc does nothing while a save is in flight, so the upload loop is never left running behind a closed box', () => {
    const retry = { count: 1, onRetry: () => {}, onSkip: () => {} }
    const { rerender } = render(<FinishDialog title="Groom car" busy retryPhotos={retry} onDone={() => {}} onClose={() => {}} />)
    const dialog = document.querySelector('dialog')!
    const stopped = !dialog.dispatchEvent(new Event('cancel', { cancelable: true }))
    expect(stopped).toBe(true)
    rerender(<FinishDialog title="Groom car" retryPhotos={retry} onDone={() => {}} onClose={() => {}} />)
    expect(dialog.dispatchEvent(new Event('cancel', { cancelable: true }))).toBe(true)
  })

  it("says photos aren't saved in demo mode", () => {
    render(<FinishDialog title="Groom car" onDone={() => {}} onClose={() => {}} demo />)
    expect(screen.getByText("Photos aren't saved in demo mode.")).toBeTruthy()
  })
})
