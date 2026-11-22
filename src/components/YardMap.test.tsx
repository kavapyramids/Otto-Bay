// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { CARS, SECTIONS, SLOTS, STAFF, YARDS } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import YardMap from './YardMap.tsx'

afterEach(cleanup)

function open(entry: string) {
  let state: AppState = { staff: STAFF, yards: YARDS, sections: SECTIONS, slots: SLOTS, cars: CARS, tasks: [], log: [], photos: [] }
  let changed: () => void = () => {}
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('eyad'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, signOut: async () => {} }
  const store = { load: async () => state, subscribe: (cb: () => void) => ((changed = cb), () => {}) } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[entry]}>
        <YardMap />
      </MemoryRouter>
    </AppProvider>,
  )
  return {
    someoneElseSets: (rego: string, change: Partial<AppState['cars'][number]>) => {
      state = { ...state, cars: state.cars.map((c) => (c.rego === rego ? { ...c, ...change } : c)) }
      changed()
    },
  }
}

describe('the car panel on the yard map', () => {
  it('takes focus after a bay is picked', async () => {
    open('/yards?yard=main')
    await userEvent.click(await screen.findByRole('button', { name: /^GBA202, / }))
    const heading = await screen.findByRole('heading', { name: 'Edit or move GBA202' })
    await waitFor(() => expect(heading.closest('div[tabindex="-1"]')).toBe(document.activeElement))
  })

  it('resets its form when someone else changes the car', async () => {
    const other = open('/yards?yard=main&car=GBA202')
    const colour = (await screen.findByLabelText('Colour')) as HTMLSelectElement
    expect(colour.value).toBe('Red')
    act(() => other.someoneElseSets('GBA202', { colour: 'Blue' }))
    await waitFor(() => expect((screen.getByLabelText('Colour') as HTMLSelectElement).value).toBe('Blue'))
  })
})
