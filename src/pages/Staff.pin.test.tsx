// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import Staff from './Staff.tsx'

/** No pause between keystrokes: a real timer hop per key made these slow, and over 5 s under a loaded machine. */
const instant = () => userEvent.setup({ delay: null })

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

const STATE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }

function open(extra: Partial<DataStore>) {
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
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

describe('focus around the confirm question', () => {
  it('lands on Cancel when the question opens, and goes back to the person on Cancel', async () => {
    open({})
    await instant().click(await screen.findByRole('button', { name: 'Manage Rosie' }))
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Cancel' }))
    await instant().click(screen.getByRole('button', { name: 'Cancel' }))
    expect(document.activeElement?.textContent).toContain('Rosie')
    expect(document.activeElement?.tagName).toBe('P')
  })
})
