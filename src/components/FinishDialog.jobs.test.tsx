// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import type { MoveStop } from '../domain/jobs.ts'
import { AppProvider } from '../state.tsx'
import FinishDialog from './FinishDialog.tsx'

afterEach(cleanup)
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
})

/** The Finish dialog for the Phase 36 jobs, inside the app state (the Bay picker reads the yards). */
function show(props: Partial<React.ComponentProps<typeof FinishDialog>>) {
  const state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string) => void) => (cb('eyad'), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {} } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  const onDone = vi.fn()
  render(
    <AppProvider backend={backend}>
      <FinishDialog title="Test job" onDone={onDone} onClose={() => {}} {...props} />
    </AppProvider>,
  )
  return onDone
}

const stop = (over: Partial<MoveStop> = {}): MoveStop => ({ rego: 'GBA101', label: 'GBA101', yardId: 'moorhouse', yardName: 'Moorhouse', place: null, ...over })

describe('Finish: Fill tank', () => {
  it('asks Filled to, starting on what was asked, and sends the pick', async () => {
    const onDone = show({ fill: { asked: 'half' } })
    const user = userEvent.setup()
    const group = await screen.findByRole('group', { name: 'Filled to' })
    expect(group.querySelector('[aria-pressed="true"]')?.textContent).toBe('Half')
    await user.click(screen.getByRole('button', { name: 'Full' }))
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: '', flagged: false, fuel: 'full' }, [])
  })
})

describe('Finish: Move car', () => {
  it('keeps Done off with the reason until the bay is picked, and flagging does not need a bay', async () => {
    const onDone = show({ moves: [stop()] })
    const user = userEvent.setup()
    expect(await screen.findByText('Bay in Moorhouse for GBA101')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByText('Pick a bay to finish this job.')).toBeTruthy()
    await user.click(screen.getByLabelText(/Flag a problem/))
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(false)
    expect(screen.getByText('A flagged job does not move the car.')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ flagged: true, slot: null }), [])
  })

  it('picks the bay on the yard map, then sends it', async () => {
    const onDone = show({ moves: [stop()] })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Pick a bay' }))
    expect(await screen.findByRole('dialog', { name: 'Pick a bay in Moorhouse' })).toBeTruthy()
    const free = SLOTS.find((s) => s.yardId === 'moorhouse' && !CARS.some((c) => c.yardId === 'moorhouse' && c.slot === s.code))!
    await user.selectOptions(screen.getByLabelText('Choose from a list'), `moorhouse|${free.code}`)
    expect(screen.getByRole('button', { name: 'Change' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Done' }))
    expect(onDone).toHaveBeenCalledWith({ note: '', flagged: false, slot: free.code }, [])
  })

  it('needs no bay for Another place, and asks one for each car of two', async () => {
    show({ moves: [stop({ yardId: null, yardName: null, place: 'the panel shop' })] })
    expect(await screen.findByText('GBA101 goes to the panel shop. No bay needed.')).toBeTruthy()
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(false)
    cleanup()
    show({ moves: [stop(), stop({ rego: 'GBA202', label: 'GBA202', yardId: 'st-david', yardName: 'St David St' })] })
    expect(await screen.findByText('Bay in Moorhouse for GBA101')).toBeTruthy()
    expect(screen.getByText('Bay in St David St for GBA202')).toBeTruthy()
  })
})
