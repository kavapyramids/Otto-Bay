// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { AppProvider } from '../state.tsx'
import Staff from './Staff.tsx'

/** No pause between keystrokes: a real timer hop per key made these slow, and over 5 s under a loaded machine. */
const instant = () => userEvent.setup({ delay: null })

afterEach(cleanup)

const STATE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

function open(extra: Partial<DataStore>) {
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const store = { load: async () => STATE, subscribe: () => () => {}, workEmails: async () => ({}), notSetUp: async () => [], ...extra } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <Staff />
      </MemoryRouter>
    </AppProvider>,
  )
}

describe('a setup code is never lost to a failed reload', () => {
  it('Reset PIN shows the new code even when only the reload after it failed', async () => {
    open({ setupCode: async () => Promise.reject(new SavedNotRefreshed({ code: 'K7QM-3XWP' })) })
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    await instant().click(screen.getByRole('button', { name: 'Reset PIN' }))
    expect(await screen.findByText('Give Rosie this setup code:')).toBeTruthy()
    expect(screen.getByText('K7QM-3XWP')).toBeTruthy()
  })

  it('Add someone shows the new code the same way', async () => {
    open({ addStaff: async () => Promise.reject(new SavedNotRefreshed({ code: 'PQ4N-8RTC' })) })
    await instant().type(await screen.findByLabelText('First name'), 'Ana')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Give Ana this setup code:')).toBeTruthy()
  })
})

describe('focus around the confirm question', () => {
  it('lands on the first button when the question opens, and goes back to the person on Keep', async () => {
    open({})
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Reset PIN' }))
    await instant().click(screen.getByRole('button', { name: 'Keep their PIN' }))
    expect(document.activeElement?.textContent).toContain('Rosie')
    expect(document.activeElement?.tagName).toBe('P')
  })
})
