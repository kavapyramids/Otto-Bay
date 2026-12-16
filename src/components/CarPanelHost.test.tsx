// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useLocation } from 'react-router'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import type { DataStore } from '../data/store.ts'
import { BASE_STATE, fakeDialogs, renderAs } from './carTestKit.tsx'
import { CarPanelProvider } from './CarPanelHost.tsx'
import { useOpenCar } from './carPanelContext.ts'

beforeEach(fakeDialogs)
afterEach(cleanup)

function Page() {
  const openCar = useOpenCar()
  const { pathname } = useLocation()
  return (
    <main>
      <p data-testid="where">{pathname}</p>
      <button type="button" onClick={(e) => openCar?.('GBA202', e.currentTarget)}>
        Open GBA202
      </button>
    </main>
  )
}

const store: Partial<DataStore> = { carPanelNotes: async () => [], carNotePhotoUrls: async () => ({}), photoUrls: async () => ({}) }
const open = (who = 'tracy', more: Partial<DataStore> = {}) =>
  renderAs(
    <CarPanelProvider>
      <Page />
    </CarPanelProvider>,
    who,
    { ...store, ...more },
    '/office',
  )

describe('the car panel from any page (Phase 38)', () => {
  it('opens over the page, closes on Close and gives focus back to what opened it', async () => {
    const user = userEvent.setup()
    open()
    const button = await screen.findByRole('button', { name: 'Open GBA202' })
    await user.click(button)
    const panel = await screen.findByRole('dialog', { name: /GBA202/ })
    expect(screen.getByTestId('where').textContent).toBe('/office')
    // Off the Map the car is not moved from here: See on Map takes you there.
    expect(within(panel).getByRole('link', { name: 'See on Map' })).toBeTruthy()
    expect(within(panel).queryByRole('button', { name: /^Move/ })).toBeNull()
    await user.click(within(panel).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByTestId('where').textContent).toBe('/office')
    expect(document.activeElement).toBe(button)
  })

  it('starts with Edit details folded', async () => {
    const user = userEvent.setup()
    open()
    await user.click(await screen.findByRole('button', { name: 'Open GBA202' }))
    const panel = await screen.findByRole('dialog', { name: /GBA202/ })
    expect((within(panel).getByRole('heading', { name: 'Edit details' }).closest('details') as HTMLDetailsElement).open).toBe(false)
  })

  it('Mark as sold offers the final Groom job, with a Done by time, and sends both together', async () => {
    const user = userEvent.setup()
    const markSold = vi.fn(async () => ({ state: BASE_STATE, taskId: 't1' }))
    open('tracy', { markSold })
    await user.click(await screen.findByRole('button', { name: 'Open GBA202' }))
    const panel = await screen.findByRole('dialog', { name: /GBA202/ })
    await user.click(within(panel).getByRole('switch', { name: 'Sold' }))
    const ask = await screen.findByRole('dialog', { name: 'Mark as sold' })
    expect((within(ask).getByRole('switch', { name: 'Send its final Groom job now' }) as HTMLInputElement).checked).toBe(true)
    expect(within(ask).getByRole('combobox', { name: 'Day' })).toBeTruthy()
    expect(markSold).not.toHaveBeenCalled()
    await user.click(within(ask).getByRole('button', { name: 'Mark as sold' }))
    await waitFor(() => expect(markSold).toHaveBeenCalledWith('tracy', 'GBA202', true, null))
    expect(await screen.findByText(/final Groom job is sent/)).toBeTruthy()
  })

  it('still says the Groom job was sent when the board could not reload after the save', async () => {
    const user = userEvent.setup()
    open('tracy', { markSold: async () => Promise.reject(new SavedNotRefreshed({ taskId: 't1' })) })
    await user.click(await screen.findByRole('button', { name: 'Open GBA202' }))
    await user.click(within(await screen.findByRole('dialog', { name: /GBA202/ })).getByRole('switch', { name: 'Sold' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Mark as sold' })).getByRole('button', { name: 'Mark as sold' }))
    expect(await screen.findByText(/final Groom job is sent/)).toBeTruthy()
  })

  it('Mark as sold with the job switched off sends only the sale', async () => {
    const user = userEvent.setup()
    const markSold = vi.fn(async () => ({ state: BASE_STATE, taskId: null }))
    open('tracy', { markSold })
    await user.click(await screen.findByRole('button', { name: 'Open GBA202' }))
    await user.click(within(await screen.findByRole('dialog', { name: /GBA202/ })).getByRole('switch', { name: 'Sold' }))
    const ask = await screen.findByRole('dialog', { name: 'Mark as sold' })
    await user.click(within(ask).getByRole('switch', { name: 'Send its final Groom job now' }))
    await user.click(within(ask).getByRole('button', { name: 'Mark as sold' }))
    await waitFor(() => expect(markSold).toHaveBeenCalledWith('tracy', 'GBA202', false, null))
  })

  it('Cancel leaves the car unsold', async () => {
    const user = userEvent.setup()
    const markSold = vi.fn()
    open('tracy', { markSold })
    await user.click(await screen.findByRole('button', { name: 'Open GBA202' }))
    await user.click(within(await screen.findByRole('dialog', { name: /GBA202/ })).getByRole('switch', { name: 'Sold' }))
    await user.click(within(await screen.findByRole('dialog', { name: 'Mark as sold' })).getByRole('button', { name: 'Cancel' }))
    expect(markSold).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Mark as sold' })).toBeNull()
  })
})
