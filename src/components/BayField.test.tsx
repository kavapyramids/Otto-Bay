// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import BayField from './BayField.tsx'
import Drawer from './Drawer.tsx'

afterEach(cleanup)

// happy-dom has no modal dialogs: showModal just opens it, and close() fires the close event like the browser does.
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

/** GBA202 sits in Moorhouse M1-2; GBA101 in Moorhouse L-1. Pass `value: null` for a car in no yard. */
function show({ own = 'GBA202', value = { yardId: 'moorhouse', slot: 'M1-2' } as { yardId: string; slot: string } | null, inDrawer = false, onOuterClose = vi.fn() } = {}) {
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string) => void) => (cb('eyad'), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  const field = (
    <form>
      <BayField value={value} own={own} />
    </form>
  )
  render(<AppProvider backend={backend}>{inDrawer ? <Drawer labelledBy="t" onClose={onOuterClose}><h3 id="t">Car</h3>{field}</Drawer> : field}</AppProvider>)
  return { onOuterClose }
}

const placeValue = () => (document.querySelector('input[name="place"]') as HTMLInputElement).value
const openPicker = async () => {
  await userEvent.click(await screen.findByRole('button', { name: 'Choose on a map' }))
  return screen.findByRole('dialog', { name: 'Choose a bay' })
}

describe('the Bay picker', () => {
  it('shows the current bay in plain words with a button to choose on a map, and "Not in a yard" for a car with none', async () => {
    show()
    expect(await screen.findByText('Moorhouse, middle row 1, bay 2')).toBeTruthy()
    expect(placeValue()).toBe('moorhouse|M1-2')
    cleanup()
    show({ own: 'NEW', value: null })
    expect(await screen.findByText('Not in a yard')).toBeTruthy()
    expect(placeValue()).toBe('')
  })

  it('a free bay is named "<yard>, <bay>, free"; tapping it chooses it, closes the picker and shows it in the form', async () => {
    show()
    const picker = await openPicker()
    const bay = within(picker).getByRole('button', { name: 'Moorhouse, fence, bay 2, free' })
    await userEvent.click(bay)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(placeValue()).toBe('moorhouse|L-2')
    expect(screen.getByText('Moorhouse, fence, bay 2')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose on a map' }))
  })

  it("a bay with another car in it is not a choice, and this car's own bay is marked", async () => {
    show()
    const picker = await openPicker()
    const taken = within(picker).getByRole('button', { name: 'Moorhouse, fence, bay 1, taken by GBA101' })
    expect(taken.getAttribute('aria-disabled')).toBe('true')
    await userEvent.click(taken)
    expect(screen.getByRole('dialog', { name: 'Choose a bay' })).toBeTruthy()
    expect(placeValue()).toBe('moorhouse|M1-2')
    const own = within(picker).getByRole('button', { name: "Moorhouse, middle row 1, bay 2, this car's bay" })
    expect(own.getAttribute('aria-pressed')).toBe('true')
    // Its own bay can be chosen again (it changes nothing).
    await userEvent.click(own)
    expect(placeValue()).toBe('moorhouse|M1-2')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Not in a yard clears the choice', async () => {
    show()
    const picker = await openPicker()
    await userEvent.click(within(picker).getByRole('button', { name: 'Not in a yard' }))
    expect(placeValue()).toBe('')
    expect(screen.getByText('Not in a yard')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('has the yard tabs, and a bay in the other yard can be chosen', async () => {
    show()
    const picker = await openPicker()
    await userEvent.click(within(picker).getByRole('button', { name: 'St David St' }))
    expect(within(picker).getByRole('group', { name: 'St David St yard map, choose a bay' })).toBeTruthy()
    const free = within(picker).getAllByRole('button', { name: /^St David St, .*, free$/ })[0]
    await userEvent.click(free)
    expect(placeValue()).toMatch(/^st-david\|/)
  })

  it('the list fallback chooses a bay without the drawing, and lists only free bays and this car\'s own', async () => {
    show()
    const picker = await openPicker()
    const list = within(picker).getByLabelText('Choose from a list') as HTMLSelectElement
    const names = [...list.options].map((o) => o.textContent)
    expect(names).toContain('Moorhouse, middle row 1, bay 2')
    expect(names).not.toContain('Moorhouse, fence, bay 1')
    await userEvent.selectOptions(list, 'Moorhouse, fence, bay 2')
    expect(placeValue()).toBe('moorhouse|L-2')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('Escape closes only the picker, not the car pop-up under it, and focus goes back to the Bay button', async () => {
    const { onOuterClose } = show({ inDrawer: true })
    const picker = await openPicker()
    // What Escape does to a modal dialog: it closes, firing close.
    act(() => picker.dispatchEvent(new Event('close')))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Choose a bay' })).toBeNull())
    expect(screen.getByRole('dialog', { name: 'Car' })).toBeTruthy()
    expect(onOuterClose).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Choose on a map' }))
    expect(placeValue()).toBe('moorhouse|M1-2')
  })
})
