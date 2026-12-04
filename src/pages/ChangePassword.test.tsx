// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import ChangePassword, { PinWithPassword } from './ChangePassword.tsx'

afterEach(cleanup)

const instant = () => userEvent.setup({ delay: null })
const STATE: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

function show(ui: ReactNode, auth: Partial<Auth>) {
  const backend: Backend = {
    source: 'supabase',
    store: { load: async () => STATE, subscribe: () => () => {} } as unknown as DataStore,
    auth: { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb('rosie'), () => {}), ...auth } as Auth,
  }
  render(<AppProvider backend={backend}>{ui}</AppProvider>)
}

describe('Change password on Profile', () => {
  it("checks the two new passwords match before asking, then changes it and clears every box", async () => {
    const changePassword = vi.fn(async () => {})
    show(<ChangePassword email="rosie@example.com" />, { changePassword })
    const user = instant()
    await user.type(await screen.findByLabelText('Your password now'), 'kowhai-tide-41')
    await user.type(screen.getByLabelText('New password'), 'pohutukawa-77')
    await user.type(screen.getByLabelText('New password again'), 'pohutukawa-78')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText("The new passwords don't match.")).toBeTruthy()
    expect(changePassword).not.toHaveBeenCalled()
    await user.clear(screen.getByLabelText('New password again'))
    await user.type(screen.getByLabelText('New password again'), 'pohutukawa-77')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText('Your password is changed.')).toBeTruthy()
    expect(changePassword).toHaveBeenCalledWith('kowhai-tide-41', 'pohutukawa-77', undefined)
    expect((screen.getByLabelText('Your password now') as HTMLInputElement).value).toBe('')
  })

  it("shows the server's words when the password now is wrong", async () => {
    show(<ChangePassword email={null} />, { changePassword: async () => Promise.reject(new Error("That password isn't right.")) })
    const user = instant()
    await user.type(await screen.findByLabelText('Your password now'), 'not-mine-99')
    await user.type(screen.getByLabelText('New password'), 'pohutukawa-77')
    await user.type(screen.getByLabelText('New password again'), 'pohutukawa-77')
    await user.click(screen.getByRole('button', { name: 'Change password' }))
    expect(await screen.findByText("That password isn't right.")).toBeTruthy()
  })

  it('Show reveals the password and the form reset hides it again', async () => {
    show(<ChangePassword email={null} />, { changePassword: async () => {} })
    const box = (await screen.findByLabelText('Your password now')) as HTMLInputElement
    await instant().click(screen.getByRole('button', { name: 'Show your password now' }))
    expect(box.type).toBe('text')
    expect(box.autocomplete).toBe('current-password')
    box.form!.reset()
    expect(await screen.findByRole('button', { name: 'Show your password now' })).toBeTruthy()
  })
})

describe('Set a PIN with the password', () => {
  it('sends the password and the new PIN, then says it is set', async () => {
    const setPinWithPassword = vi.fn(async () => {})
    const onDone = vi.fn()
    show(<PinWithPassword hasPin={false} onDone={onDone} />, { setPinWithPassword })
    const user = instant()
    await user.type(await screen.findByLabelText('Your password'), 'kowhai-tide-41')
    const [pin, again] = screen.getAllByLabelText(/new PIN/i)
    await user.type(pin, '58203917')
    await user.type(again, '58203917')
    await user.click(screen.getByRole('button', { name: 'Set PIN' }))
    expect(await screen.findByText('Your PIN is set.')).toBeTruthy()
    expect(setPinWithPassword).toHaveBeenCalledWith('kowhai-tide-41', '58203917', undefined)
    expect(onDone).toHaveBeenCalledOnce()
  })
})
