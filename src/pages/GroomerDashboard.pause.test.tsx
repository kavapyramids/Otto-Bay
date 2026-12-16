// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { makeTask } from '../domain/fixtures.ts'
import type { Handover } from '../domain/types.ts'
import { AppProvider } from '../state.tsx'
import GroomerDashboard from './GroomerDashboard.tsx'

afterEach(cleanup)

const NOW = new Date().toISOString()
const onTheGo = makeTask({ id: 'go', rego: 'GBA202', status: 'in_progress', startedAt: NOW })
const waiting = makeTask({ id: 'next', rego: 'QWE509' })
const paused = makeTask({ id: 'held', rego: 'KPZ482', pausedAt: NOW, startedAt: NOW })
const base: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }

function open(state: Partial<AppState>, store: Partial<DataStore> = {}, who = 'eyad') {
  const full = { ...base, ...state }
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store: { load: async () => full, subscribe: () => () => {}, ...store } as unknown as DataStore, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <GroomerDashboard />
      </MemoryRouter>
    </AppProvider>,
  )
}

describe('pausing on My jobs (Phase 38)', () => {
  it('offers Start on a waiting job while one is on the go, and says which one paused', async () => {
    const startTask = vi.fn(async () => base)
    open({ tasks: [onTheGo, waiting] }, { startTask })
    await userEvent.click(await screen.findByRole('button', { name: 'Start: Groom car QWE509' }))
    expect(startTask).toHaveBeenCalledWith('eyad', 'next')
    expect((await screen.findAllByText("GBA202 paused. You're on QWE509.")).length).toBeGreaterThan(0)
  })

  it('lists a paused job under Paused with Resume, marked Paused, and Resume starts it', async () => {
    const startTask = vi.fn(async () => base)
    open({ tasks: [onTheGo, paused] }, { startTask })
    const section = await screen.findByRole('region', { name: /^Paused/ })
    const card = within(section).getByRole('article', { name: 'Groom car KPZ482' })
    expect(card.textContent).toContain('Paused')
    expect(card.textContent).toContain('Still yours. The clock keeps running while it is paused.')
    await userEvent.click(within(card).getByRole('button', { name: 'Resume: Groom car KPZ482' }))
    expect(startTask).toHaveBeenCalledWith('eyad', 'held')
  })
})

describe("Can't finish (Phase 38)", () => {
  it('offers only groomers for a Groom job, takes a note and hands the job over', async () => {
    const handOverTask = vi.fn(async () => base)
    open({ tasks: [onTheGo] }, { handOverTask })
    await userEvent.click(await screen.findByRole('button', { name: /^Can't finish/ }))
    const dialog = screen.getByRole('dialog', { name: /Can't finish/ })
    const names = within(dialog).getAllByRole('radio').map((r) => r.closest('label')!.textContent)
    expect(names.some((n) => n!.includes('Charlie'))).toBe(true)
    expect(names.some((n) => n!.includes('Hemi'))).toBe(false)
    expect(names.some((n) => n!.includes('Eyad'))).toBe(false)
    await userEvent.click(within(dialog).getByRole('radio', { name: /Charlie/ }))
    await userEvent.type(within(dialog).getByRole('textbox', { name: /Note/ }), 'Interior done')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hand over' }))
    expect(handOverTask).toHaveBeenCalledWith('eyad', 'go', 'charlie', 'Interior done')
  })

  it('sends Any as null, offers both teams for a Move car job and shows the store refusal inside the dialog', async () => {
    const handOverTask = vi.fn(async () => {
      throw new Error('That job is already theirs.')
    })
    open({ tasks: [makeTask({ id: 'move', type: 'Move car', rego: 'GBA202', status: 'in_progress', startedAt: NOW })] }, { handOverTask })
    await userEvent.click(await screen.findByRole('button', { name: /^Can't finish/ }))
    const dialog = screen.getByRole('dialog', { name: /Can't finish/ })
    expect(within(dialog).getByRole('radio', { name: /Hemi/ })).toBeTruthy()
    expect(within(dialog).getByRole('radio', { name: /Anyone/ })).toBeTruthy()
    await userEvent.click(within(dialog).getByRole('button', { name: 'Hand over' }))
    expect(handOverTask).toHaveBeenCalledWith('eyad', 'move', null, null)
    expect((await within(dialog).findByRole('alert')).textContent).toBe('That job is already theirs.')
  })

  it("names the manager on a note they wrote when handing over someone else's job", async () => {
    const handover: Handover = { taskId: 'next', byId: 'tracy', fromId: 'charlie', toId: 'eyad', startedAt: NOW, at: NOW, note: 'Outside still to wash' }
    open({ tasks: [waiting], handovers: [handover] })
    const card = await screen.findByRole('article', { name: 'Groom car QWE509' })
    expect(card.textContent).toContain('From Charlie')
    expect(card.textContent).toContain('Tracy: Outside still to wash')
  })

  it('shows a handed over job as Part done, from whom, with the note and when their time starts', async () => {
    const handover: Handover = { taskId: 'next', byId: 'charlie', fromId: 'charlie', toId: 'eyad', startedAt: NOW, at: NOW, note: 'Outside still to wash' }
    open({ tasks: [waiting], handovers: [handover] })
    const card = await screen.findByRole('article', { name: 'Groom car QWE509' })
    expect(card.textContent).toContain('Part done')
    expect(card.textContent).toContain('From Charlie')
    expect(card.textContent).toContain('Outside still to wash')
    expect(card.textContent).toContain('Your time starts when you tap Start.')
  })
})
