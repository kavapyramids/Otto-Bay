// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CARS, STOCK_CARS } from '../data/seed.ts'
import type { CarDraft } from '../data/store.ts'
import CarForm from './CarForm.tsx'
import { BASE_STATE, fakeDialogs, renderAs } from './carTestKit.tsx'

afterEach(cleanup)
beforeEach(fakeDialogs)

const STATE = BASE_STATE
const car = (rego: string) => [...CARS, ...STOCK_CARS].find((c) => c.rego === rego)!
const user = () => userEvent.setup({ delay: null })

function add(who = 'rosie', store: Record<string, unknown> = {}) {
  const added: CarDraft[] = []
  const onDone = vi.fn()
  const onCancel = vi.fn()
  renderAs(<CarForm mode="add" start={{ yardId: 'moorhouse', slot: 'M1-3' }} onDone={onDone} onCancel={onCancel} />, who, { addCar: async (_id: string, d: CarDraft) => (added.push(d), STATE), addCarNote: async () => 'n1', ...store } as never)
  return { added, onDone, onCancel }
}

describe('Add a car', () => {
  it('starts with New or used unpicked, New first, Registered on and Rego shown with no helper text', async () => {
    add()
    const group = await screen.findByRole('radiogroup', { name: 'New or used' })
    const radios = within(group).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual(['New', 'Used'])
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
    expect((screen.getByRole('switch', { name: 'Registered' }) as HTMLInputElement).checked).toBe(true)
    expect(screen.getByLabelText('Rego')).toBeTruthy()
    expect(screen.getByLabelText('Notes')).toBeTruthy()
    expect(screen.queryByText(/optional/i)).toBeNull()
    expect(screen.queryByLabelText(/reason/i)).toBeNull()
  })

  it('switching Registered off swaps Rego for Stock number', async () => {
    add()
    await user().click(await screen.findByRole('switch', { name: 'Registered' }))
    expect(screen.queryByLabelText('Rego')).toBeNull()
    expect(screen.getByLabelText('Stock number')).toBeTruthy()
  })

  it('moves the choice with the arrow keys and says which is picked', async () => {
    add()
    const u = user()
    const [newBtn, usedBtn] = within(await screen.findByRole('radiogroup', { name: 'New or used' })).getAllByRole('radio')
    newBtn.focus()
    await u.keyboard('{ArrowRight}')
    expect(usedBtn.getAttribute('aria-checked')).toBe('true')
    expect(document.activeElement).toBe(usedBtn)
  })

  it('offers only Needs groom and Ready under Set status', async () => {
    add()
    const select = (await screen.findByLabelText('Set status')) as HTMLSelectElement
    expect([...select.options].map((o) => o.text)).toEqual(['Needs groom', 'Ready'])
  })

  it('refuses a missing New or Used and a colour not in the list, in words', async () => {
    const { added } = add()
    const u = user()
    await u.type(await screen.findByLabelText('Rego'), 'abc123')
    await u.type(screen.getByLabelText('Make and model'), 'Toyota Yaris')
    await u.click(screen.getByRole('button', { name: 'Add car' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Pick New or Used.')
    await u.click(screen.getByRole('radio', { name: 'New' }))
    await u.click(screen.getByRole('button', { name: 'Add car' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Pick a colour from the list.')
    expect(added).toHaveLength(0)
  })

  it('adds a registered car with the first note, the bay and the status', async () => {
    const { added, onDone } = add()
    const u = user()
    await u.click(await screen.findByRole('radio', { name: 'Used' }))
    await u.type(screen.getByLabelText('Rego'), 'abc123')
    await u.type(screen.getByLabelText('Make and model'), 'Toyota Yaris')
    await u.click(screen.getByLabelText('Colour'))
    await u.click(await screen.findByRole('option', { name: 'Blue' }))
    await u.selectOptions(screen.getByLabelText('Set status'), 'Ready')
    await u.type(screen.getByLabelText('Notes'), 'chip on the screen')
    await u.click(screen.getByRole('button', { name: 'Add car' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(added[0]).toMatchObject({ registered: true, rego: 'ABC123', newOrUsed: 'used', make: 'Toyota Yaris', colour: 'Blue', yardId: 'moorhouse', slot: 'M1-3', status: 'ready' })
    expect(onDone.mock.calls[0][0]).toMatchObject({ rego: 'ABC123', colour: 'Blue' })
  })

  it('adds a stock car by its stock number', async () => {
    const { added } = add()
    const u = user()
    await u.click(await screen.findByRole('radio', { name: 'New' }))
    await u.click(screen.getByRole('switch', { name: 'Registered' }))
    await u.type(screen.getByLabelText('Stock number'), '50001')
    await u.type(screen.getByLabelText('Make and model'), 'Toyota Hilux')
    await u.type(screen.getByLabelText('Colour'), 'Gold')
    await u.click(await screen.findByRole('option', { name: 'Gold' }))
    await u.click(screen.getByRole('button', { name: 'Add car' }))
    await waitFor(() => expect(added).toHaveLength(1))
    expect(added[0]).toMatchObject({ registered: false, stockNo: '50001', rego: '' })
  })

  it('a new colour offers Add "X", asks for the closest paint, and adds it for everyone', async () => {
    const addColour = vi.fn(async (_id: string, name: string) => ({ state: STATE, name }))
    add('rosie', { addColour })
    const u = user()
    await u.type(await screen.findByLabelText('Colour'), 'Teal')
    expect(screen.queryByText(/No colour called/)).toBeNull()
    await u.click(await screen.findByRole('option', { name: 'Add "Teal"' }))
    expect(screen.getByText(/Add .Teal. for everyone/)).toBeTruthy()
    const addBtn = screen.getByRole('button', { name: 'Add colour' }) as HTMLButtonElement
    expect(addBtn.disabled).toBe(true)
    await u.click(screen.getByRole('button', { name: 'Blue' }))
    expect(screen.getByRole('button', { name: 'Blue' }).getAttribute('aria-pressed')).toBe('true')
    await u.click(addBtn)
    await waitFor(() => expect(addColour).toHaveBeenCalledWith('rosie', 'Teal', 'Blue'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add colour' })).toBeNull())
    expect((screen.getByLabelText('Colour') as HTMLInputElement).value).toBe('Teal')
  })

  it('shows the database refusal as it comes, and keeps the form open', async () => {
    const { onDone } = add('rosie', { addCar: async () => Promise.reject(new Error('That stock number is already used.')) })
    const u = user()
    await u.click(await screen.findByRole('radio', { name: 'New' }))
    await u.type(screen.getByLabelText('Rego'), 'ABC123')
    await u.type(screen.getByLabelText('Make and model'), 'Toyota')
    await u.type(screen.getByLabelText('Colour'), 'Red')
    await u.click(await screen.findByRole('option', { name: 'Red' }))
    await u.click(screen.getByRole('button', { name: 'Add car' }))
    expect((await screen.findByRole('alert')).textContent).toBe('That stock number is already used.')
    expect(onDone).not.toHaveBeenCalled()
  })

  it('Cancel calls onCancel', async () => {
    const { onCancel } = add()
    await user().click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalled()
  })
})

function edit(rego: string, who: string, store: Record<string, unknown> = {}) {
  const saved: { key: string; draft: CarDraft }[] = []
  const flags: unknown[][] = []
  const onDone = vi.fn()
  renderAs(<CarForm mode="edit" car={car(rego)} onDone={onDone} onCancel={() => {}} />, who, { editCar: async (_i: string, key: string, draft: CarDraft) => (saved.push({ key, draft }), STATE), setCarFlag: async (...a: unknown[]) => (flags.push(a), STATE), ...store } as never)
  return { saved, flags, onDone }
}

describe('Edit a car', () => {
  it('says the place was left alone, and opens the car where it is now if someone moved it meanwhile (Phase 37)', async () => {
    const moved = { ...STATE, cars: STATE.cars.map((c) => (c.rego === 'GBA202' ? { ...c, yardId: 'st-david', slot: 'M1-2' } : c)) }
    const sent: CarDraft[] = []
    const { onDone } = edit('GBA202', 'rosie', { editCar: async (_i: string, _k: string, d: CarDraft) => (sent.push(d), moved) })
    const u = user()
    await u.type(await screen.findByLabelText('Make and model'), ' X')
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(onDone).toHaveBeenCalled())
    expect(sent[0].samePlace).toBe(true)
    expect(onDone.mock.calls[0][0]).toMatchObject({ yardId: 'st-david', slot: 'M1-2' })
  })

  it('has no status picker and no Send a job link: the status and the one Send a job live above, in the pop-up', async () => {
    edit('GBA202', 'rosie')
    await screen.findByLabelText('Make and model')
    expect(screen.queryByLabelText('Set status')).toBeNull()
    expect(screen.queryByRole('link', { name: 'Send a job' })).toBeNull()
  })

  it('leaves New or used blank on a car that has none until someone picks', async () => {
    renderAs(<CarForm mode="edit" car={{ ...car('GBA202'), newOrUsed: null }} onDone={() => {}} onCancel={() => {}} />, 'rosie')
    const radios = within(await screen.findByRole('radiogroup', { name: 'New or used' })).getAllByRole('radio')
    expect(radios.every((r) => r.getAttribute('aria-checked') === 'false')).toBe(true)
  })

  it('a registered car keeps its rego read-only and Registered on and locked', async () => {
    edit('GBA202', 'rosie')
    expect((await screen.findByLabelText('Rego') as HTMLInputElement).readOnly).toBe(true)
    expect((screen.getByRole('switch', { name: 'Registered' }) as HTMLInputElement).disabled).toBe(true)
  })

  it('sales can set and clear Sold and Unavailable: each flip is its own save', async () => {
    const { flags } = edit('GBA202', 'rosie')
    const u = user()
    await u.click(await screen.findByRole('switch', { name: 'Sold' }))
    await u.click(screen.getByRole('switch', { name: 'Unavailable' }))
    expect(flags).toEqual([
      ['rosie', 'GBA202', 'sold', true],
      ['rosie', 'GBA202', 'unavailable', true],
    ])
    cleanup()
    const again = edit('GBA303', 'tracy')
    await u.click(await screen.findByRole('switch', { name: 'Sold' }))
    expect(again.flags).toEqual([['tracy', 'GBA303', 'sold', false]])
  })

  it('a groomer sees both switches greyed, with the one line saying why', async () => {
    const { flags } = edit('GBA303', 'eyad')
    const sold = (await screen.findByRole('switch', { name: 'Sold' })) as HTMLInputElement
    expect(sold.disabled).toBe(true)
    expect(sold.checked).toBe(true)
    expect((screen.getByRole('switch', { name: 'Unavailable' }) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('Only sales and managers can change Sold or Unavailable.')).toBeTruthy()
    await user().click(sold)
    expect(flags).toHaveLength(0)
  })

  it('shows the refusal when flipping a flag is refused', async () => {
    edit('GBA202', 'rosie', { setCarFlag: async () => Promise.reject(new Error('Only sales and managers can change Sold or Unavailable.')) })
    await user().click(await screen.findByRole('switch', { name: 'Sold' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Only sales and managers can change Sold or Unavailable.')
  })

  it('registers a stock car: Registered on, type the rego, the stock number stays read-only', async () => {
    const { saved } = edit('40217', 'rosie')
    const u = user()
    const stock = (await screen.findByLabelText('Stock number')) as HTMLInputElement
    expect(stock.value).toBe('40217')
    const registered = screen.getByRole('switch', { name: 'Registered' }) as HTMLInputElement
    expect(registered.checked).toBe(false)
    expect(registered.disabled).toBe(false)
    await u.click(registered)
    await u.type(screen.getByLabelText('Rego'), 'xyz987')
    expect((screen.getByLabelText('Stock number') as HTMLInputElement).readOnly).toBe(true)
    await u.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(saved).toHaveLength(1))
    expect(saved[0].key).toBe('40217')
    expect(saved[0].draft).toMatchObject({ registered: true, rego: 'XYZ987', stockNo: '40217' })
  })

  it('shows a refused save as the database says it', async () => {
    edit('GBA202', 'rosie', { editCar: async () => Promise.reject(new Error("A car's rego can't be changed.")) })
    await user().click(await screen.findByRole('button', { name: 'Save' }))
    expect((await screen.findByRole('alert')).textContent).toBe("A car's rego can't be changed.")
  })
})
