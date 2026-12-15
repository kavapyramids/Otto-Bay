// @vitest-environment happy-dom
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CODE_WRONG, type Auth, type Backend } from '../../data/backend.ts'
import type { DataStore } from '../../data/store.ts'
import { AppProvider } from '../../state.tsx'
import YourEmail from './YourEmail.tsx'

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

type Over = Partial<Pick<Auth, 'emailChangeSend' | 'emailChangeConfirm'>>

function show(email: string | null | undefined, hasPassword: boolean | undefined, over: Over = {}, onSaved = vi.fn()) {
  const auth = {
    kind: 'pin',
    watch: (cb: (id: string | null) => void) => (cb(null), () => {}),
    signInList: async () => [],
    emailChangeSend: over.emailChangeSend ?? (async () => 'We sent a code to new@example.com.'),
    emailChangeConfirm: over.emailChangeConfirm ?? (async () => 'new@example.com'),
  } as unknown as Auth
  const backend: Backend = { source: 'supabase', store: {} as DataStore, auth }
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>
        <YourEmail email={email} hasPassword={hasPassword} onSaved={onSaved} />
      </MemoryRouter>
    </AppProvider>,
  )
  return { onSaved }
}

describe('Your email card', () => {
  it('shows the address with Change email', () => {
    show('jo@example.com', true)
    expect(screen.getByText('jo@example.com')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change email' })).toBeTruthy()
  })

  it('with no email yet offers Add email', () => {
    show(null, true)
    expect(screen.getByText('No work email yet')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Add email' })).toBeTruthy()
  })

  it('with no password of their own points to Set a password first and offers no button', () => {
    show('jo@example.com', false)
    expect(screen.queryByRole('button', { name: 'Change email' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Set a password first' }).getAttribute('href')).toBe('#change-password')
  })

  it('shows nothing to act on while it loads', () => {
    show(undefined, undefined)
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('sends the code, then confirms it, then says Email saved and hands the address up', async () => {
    const emailChangeSend = vi.fn<Auth['emailChangeSend']>(async () => 'We sent a code to new@example.com.')
    const emailChangeConfirm = vi.fn<Auth['emailChangeConfirm']>(async () => 'new@example.com')
    const { onSaved } = show('jo@example.com', true, { emailChangeSend, emailChangeConfirm })
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Change email' }))
    const sheet = screen.getByRole('dialog')
    await u.type(within(sheet).getByLabelText('New work email'), 'new@example.com')
    await u.type(within(sheet).getByLabelText('Your password'), 'tui-and-kiwi-77')
    await u.click(within(sheet).getByRole('button', { name: 'Send code' }))
    expect(emailChangeSend).toHaveBeenCalledWith('new@example.com', 'tui-and-kiwi-77', undefined)
    await u.type(await within(sheet).findByLabelText('Code'), '12345678')
    await u.click(within(sheet).getByRole('button', { name: 'Confirm' }))
    expect(emailChangeConfirm).toHaveBeenCalledWith('12345678')
    expect(onSaved).toHaveBeenCalledWith('new@example.com')
    expect(await screen.findByText('Email saved. Other devices are signed out.')).toBeTruthy()
  })

  it('shows a refused password as it is, and a wrong code with its words', async () => {
    const emailChangeSend = vi.fn<Auth['emailChangeSend']>().mockRejectedValueOnce(new Error("That email and password didn't match. Try again.")).mockResolvedValue('Sent.')
    const emailChangeConfirm = vi.fn<Auth['emailChangeConfirm']>(async () => {
      throw new Error(CODE_WRONG)
    })
    show(null, true, { emailChangeSend, emailChangeConfirm })
    const u = userEvent.setup()
    await u.click(screen.getByRole('button', { name: 'Add email' }))
    const sheet = screen.getByRole('dialog')
    await u.type(within(sheet).getByLabelText('New work email'), 'new@example.com')
    await u.type(within(sheet).getByLabelText('Your password'), 'wrong-one-1')
    await u.click(within(sheet).getByRole('button', { name: 'Send code' }))
    expect((await within(sheet).findByRole('alert')).textContent).toBe("That email and password didn't match. Try again.")
    await u.type(within(sheet).getByLabelText('Your password'), 'tui-and-kiwi-77')
    await u.click(within(sheet).getByRole('button', { name: 'Send code' }))
    await u.type(await within(sheet).findByLabelText('Code'), '12345678')
    await u.click(within(sheet).getByRole('button', { name: 'Confirm' }))
    expect((await within(sheet).findByRole('alert')).textContent).toBe(CODE_WRONG)
  })
})
