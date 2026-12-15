// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BASE_STATE, fakeDialogs, renderAs } from './carTestKit.tsx'
import YardMap from './YardMap.tsx'

afterEach(cleanup)
beforeEach(() => {
  fakeDialogs()
  localStorage.clear()
})

const STATE = BASE_STATE
const user = () => userEvent.setup({ delay: null })
const pop = (rego: string, who: string, store: Record<string, unknown> = {}, name?: RegExp | string) => {
  renderAs(<YardMap />, who, store as never, `/yards?yard=moorhouse&car=${rego}`)
  return screen.findByRole('dialog', { name: name ?? new RegExp(`^${rego}, `) }, { timeout: 5000 })
}

describe("a car's Map pop-up", () => {
  it('has the Needs groom and Ready pair, and Ready sets the status', async () => {
    const setCarStatus = vi.fn(async () => STATE)
    const popup = await pop('GBA202', 'eyad', { setCarStatus })
    const pair = within(popup).getByRole('group', { name: 'Status of GBA202' })
    expect(within(pair).getByRole('button', { name: 'Needs groom' }).getAttribute('aria-pressed')).toBe('true')
    await user().click(within(pair).getByRole('button', { name: 'Ready' }))
    expect(setCarStatus).toHaveBeenCalledWith('eyad', 'GBA202', 'ready')
  })

  it('shows Sold and Unavailable tags beside the status, with words', async () => {
    // Each word shows twice: as the tag beside the status and as the name of its switch.
    const popup = await pop('GBA303', 'rosie')
    expect(within(popup).getAllByText(/^Sold/)).toHaveLength(2)
    cleanup()
    const other = await pop('GBA525', 'rosie')
    expect(within(other).getAllByText('Unavailable')).toHaveLength(2)
  })

  it('an unsold car has Remove car and no Picked up', async () => {
    const popup = await pop('GBA202', 'rosie')
    expect(within(popup).getByRole('button', { name: 'Remove car' })).toBeTruthy()
    expect(within(popup).queryByRole('button', { name: 'Picked up' })).toBeNull()
  })

  it('a sold car has Picked up, which asks first and then marks it picked up', async () => {
    const markPickedUp = vi.fn(async () => STATE)
    const popup = await pop('GBA303', 'rosie', { markPickedUp })
    const u = user()
    expect(within(popup).queryByRole('button', { name: 'Remove car' })).toBeNull()
    await u.click(within(popup).getByRole('button', { name: 'Picked up' }))
    const ask = within(popup).getByRole('alertdialog')
    expect(ask.textContent).toContain('Mark GBA303 as picked up?')
    expect(ask.textContent).toContain('It leaves the yard and stays on the Cars page for 30 days.')
    expect(markPickedUp).not.toHaveBeenCalled()
    await u.click(within(ask).getByRole('button', { name: 'Picked up' }))
    await waitFor(() => expect(markPickedUp).toHaveBeenCalledWith('rosie', 'GBA303'))
  })

  it('Cancel on the confirm leaves the car alone', async () => {
    const markPickedUp = vi.fn(async () => STATE)
    const popup = await pop('GBA303', 'rosie', { markPickedUp })
    const u = user()
    await u.click(within(popup).getByRole('button', { name: 'Picked up' }))
    await u.click(within(within(popup).getByRole('alertdialog')).getByRole('button', { name: 'Cancel' }))
    expect(within(popup).queryByRole('alertdialog')).toBeNull()
    expect(markPickedUp).not.toHaveBeenCalled()
  })

  it('shows the refusal when the car still has a job waiting', async () => {
    const popup = await pop('GBA303', 'rosie', { markPickedUp: async () => Promise.reject(new Error('GBA303 still has a job waiting. Finish or remove it first.')) })
    const u = user()
    await u.click(within(popup).getByRole('button', { name: 'Picked up' }))
    await u.click(within(within(popup).getByRole('alertdialog')).getByRole('button', { name: 'Picked up' }))
    expect(await within(popup).findByText('GBA303 still has a job waiting. Finish or remove it first.')).toBeTruthy()
  })

  it('shows the refusal when a groomer removes an Unavailable car', async () => {
    const words = 'GBA525 is unavailable. Ask sales or a manager to remove it.'
    const popup = await pop('GBA525', 'eyad', { removeCar: async () => Promise.reject(new Error(words)) })
    await user().click(within(popup).getByRole('button', { name: 'Remove car' }))
    expect(await screen.findByText(words)).toBeTruthy()
  })

  it('a stock car is named "Stock 40217" in its heading and the picked-up question', async () => {
    const popup = await pop('40217', 'rosie', {}, /^Stock 40217, /)
    expect(within(popup).getByRole('heading', { name: /^Stock 40217, / })).toBeTruthy()
    expect(within(popup).getByRole('group', { name: 'Status of Stock 40217' })).toBeTruthy()
  })

  it('has an Edit details fold with the car form, and the History link', async () => {
    const popup = await pop('GBA202', 'rosie')
    const fold = within(popup).getByRole('heading', { name: 'Edit details' }).closest('details')!
    expect(fold.contains(within(popup).getByRole('form', { name: 'Edit GBA202' }))).toBe(true)
    expect(within(popup).getByRole('link', { name: 'History' })).toBeTruthy()
  })
})

describe('an empty bay', () => {
  it('opens the Add a car form with New first and focus on it', async () => {
    renderAs(<YardMap />, 'rosie', {} as never)
    await user().click((await screen.findAllByRole('button', { name: /^Empty, / }))[0])
    const popup = await screen.findByRole('dialog', { name: /^Add a car, / })
    await waitFor(() => expect(document.activeElement).toBe(within(popup).getByRole('radio', { name: 'New' })))
    expect(within(popup).getByRole('form', { name: 'Add a car' })).toBeTruthy()
  })
})
