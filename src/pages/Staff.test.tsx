// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { TempPasswordLive, type AppState, type DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import ChangePin from './ChangePin.tsx'
import Staff from './Staff.tsx'

/** No pause between keystrokes: a real timer hop per key made these slow, and over 5 s under a loaded machine. */
const instant = () => userEvent.setup({ delay: null })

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

const EMPTY: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

/** Real logins (authKind 'pin'), signed in as RJ (or `who`), with a store that makes temporary passwords. Everyone is set up unless `extra` says otherwise. */
function pinBackend(changePin: Auth['changePin'] = async () => {}, who = 'rj', extra: Partial<DataStore> = {}): Backend {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    clearPin: async () => state,
    unlockSignIn: async () => state,
    makeTempPassword: async () => ({ temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T02:00:00Z' }),
    notSetUp: async () => [],
    askCode: async () => 'sent',
    codeSignIn: async () => {},
    workEmails: async () => ({}),
    ...extra,
  } as unknown as DataStore
  return { source: 'supabase', store, auth }
}

const renderPage = (page: ReactNode, backend: Backend) =>
  render(
    <AppProvider backend={backend}>
      <MemoryRouter>{page}</MemoryRouter>
    </AppProvider>,
  )

describe('the admin on the Staff page', () => {
  const withAdmin = (who: string) => pinBackend(undefined, who, { load: async () => ({ ...EMPTY, staff: [...STAFF, ADMIN] }) })

  it('never appears in the list, for a general manager or for the admin', async () => {
    renderPage(<Staff />, withAdmin('rj'))
    await screen.findByRole('button', { name: "Reset Rosie's PIN" })
    expect(screen.queryByText('Karlos')).toBeNull()
    expect(screen.queryByText(/Admin \(KP\)/)).toBeNull()
    cleanup()
    renderPage(<Staff />, withAdmin('karlos'))
    await screen.findByRole('button', { name: "Reset Rosie's PIN" })
    expect(screen.queryByText('Karlos')).toBeNull()
    expect(screen.getByRole('button', { name: "Reset RJ's PIN" })).toBeTruthy()
  })

  it('never offers the admin role, even to the admin', async () => {
    renderPage(<Staff />, withAdmin('karlos'))
    const role = await screen.findByLabelText('Role')
    expect([...role.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['Groomer', 'Sales', 'Branch manager', 'General manager'])
  })
})

describe('Add someone (Phase 27)', () => {
  it('takes a name, a work email and a role, and says to make a temporary password next', async () => {
    const addStaff = vi.fn(async () => ({ state: EMPTY, notice: null }))
    renderPage(<Staff />, pinBackend(undefined, 'rj', { addStaff }))
    await instant().type(await screen.findByLabelText('First name'), 'Ana')
    await instant().type(screen.getAllByLabelText('Work email')[0], ' Ana@Example.com ')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Ana is added. Make them a temporary password on their row below so they can sign in.')).toBeTruthy()
    expect(addStaff).toHaveBeenCalledWith('rj', { name: 'Ana', role: 'sales', email: 'ana@example.com' })
  })

  it('refuses a bad email before asking the store', async () => {
    const addStaff = vi.fn()
    renderPage(<Staff />, pinBackend(undefined, 'rj', { addStaff }))
    await instant().type(await screen.findByLabelText('First name'), 'Ana')
    await instant().type(screen.getAllByLabelText('Work email')[0], 'not an email')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(addStaff).not.toHaveBeenCalled()
  })

  it("shows the server's notice when it sends one", async () => {
    renderPage(<Staff />, pinBackend(undefined, 'rj', { addStaff: async () => ({ state: EMPTY, notice: 'Ana is added, but something else.' }) }))
    await instant().type(await screen.findByLabelText('First name'), 'Ana')
    await instant().type(screen.getAllByLabelText('Work email')[0], 'ana@example.com')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Ana is added, but something else.')).toBeTruthy()
  })
})

describe('Make temporary password for Not set up, Reset PIN for everyone else (Phase 27)', () => {
  const notYet = (ids: string[], extra: Partial<DataStore> = {}) =>
    pinBackend(undefined, 'rj', { notSetUp: async () => ids, workEmails: async () => ({ rosie: 'rosie@example.com' }), ...extra })

  it('a person with no password gets Make temporary password and a Not set up marker; a set-up person gets Reset PIN', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    const make = await screen.findByRole('button', { name: 'Make a temporary password for Rosie' })
    expect(make.textContent).toBe('Make temporary password')
    expect(screen.getAllByText('Not set up')).toHaveLength(1)
    expect(screen.getByRole('button', { name: "Reset Eyad's PIN" }).textContent).toBe('Reset PIN')
    expect(screen.queryByRole('button', { name: "Reset Rosie's PIN" })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Make a temporary password for Eyad' })).toBeNull()
  })

  it('shows the temporary password once, with its expiry and translate off, and forgets it on Done', async () => {
    const makeTempPassword = vi.fn(async () => ({ temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T02:00:00Z' }))
    renderPage(<Staff />, notYet(['rosie'], { makeTempPassword }))
    await instant().click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    const dialog = await screen.findByRole('dialog', { name: 'Temporary password for Rosie' })
    expect(makeTempPassword).toHaveBeenCalledWith('rj', 'rosie', 'new')
    const shown = screen.getByText('feijoa4821')
    expect(shown.getAttribute('translate')).toBe('no')
    // 02:00 UTC is 3:00 pm in the yard (NZDT).
    expect(dialog.textContent).toContain('It lasts 48 hours, until Sun 6 Dec at 3:00 pm.')
    expect(dialog.textContent).toContain("It won't be shown again.")
    expect(dialog.textContent).toContain('Read it out to Rosie or show them this screen, rather than sending it in a message.')
    await instant().click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText('feijoa4821')).toBeNull()
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Rosie'))
  })

  it('over a still-usable temporary password it asks first, with until when; Make a new one replaces it', async () => {
    const words = 'Rosie already has a temporary password. It lasts until Sun 6 Dec at 3:00 pm.'
    const makeTempPassword = vi.fn(async (_me: string, _who: string, kind: string) => {
      if (kind === 'new') throw new TempPasswordLive(words)
      return { temporaryPassword: 'guava7310', expiresAt: '2026-12-06T02:00:00Z' }
    })
    renderPage(<Staff />, notYet(['rosie'], { makeTempPassword }))
    await instant().click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    expect(await screen.findByText(words)).toBeTruthy()
    expect(screen.getByText('Make a new temporary password for Rosie? The one they have now stops working.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await instant().click(screen.getByRole('button', { name: 'Keep the one they have' }))
    expect(screen.queryByText(words)).toBeNull()
    expect(makeTempPassword).toHaveBeenCalledTimes(1)
    await instant().click(screen.getByRole('button', { name: 'Make a temporary password for Rosie' }))
    await instant().click(await screen.findByRole('button', { name: 'Make a new temporary password' }))
    await screen.findByRole('dialog', { name: 'Temporary password for Rosie' })
    expect(makeTempPassword).toHaveBeenLastCalledWith('rj', 'rosie', 'replace')
    expect(screen.getByText('guava7310')).toBeTruthy()
  })

  it('a set-up person gets Reset password, behind a question; Yes shows the temporary password once', async () => {
    const makeTempPassword = vi.fn(async () => ({ temporaryPassword: 'feijoa4821', expiresAt: '2026-12-06T02:00:00Z' }))
    renderPage(<Staff />, notYet([], { makeTempPassword, workEmails: async () => ({ rosie: 'rosie@example.com' }) }))
    expect(screen.queryByRole('button', { name: "Reset RJ's password" })).toBeNull()
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's password" }))
    const ask = await screen.findByRole('dialog', { name: "Reset Rosie's password?" })
    expect(ask.textContent).toContain("This removes Rosie's password and PIN and signs them out everywhere.")
    expect(ask.textContent).toContain('picks a new PIN there or later in Profile')
    expect(ask.textContent).toContain('temporary password to pass on')
    expect(makeTempPassword).not.toHaveBeenCalled()
    await instant().click(screen.getByRole('button', { name: 'Reset password' }))
    await screen.findByRole('dialog', { name: 'Temporary password for Rosie' })
    expect(makeTempPassword).toHaveBeenCalledWith('rj', 'rosie', 'reset')
    expect(screen.getByText('feijoa4821')).toBeTruthy()
  })

  it('Cancel on the Reset password question changes nothing', async () => {
    const makeTempPassword = vi.fn()
    renderPage(<Staff />, notYet([], { makeTempPassword }))
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's password" }))
    await instant().click(await screen.findByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(makeTempPassword).not.toHaveBeenCalled()
  })

  it('says to add a work email first, without asking the store', async () => {
    const makeTempPassword = vi.fn()
    renderPage(<Staff />, notYet(['rosie'], { makeTempPassword, workEmails: async () => ({}) }))
    await instant().click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    expect(await screen.findByText('Rosie has no work email yet. Add their work email first.')).toBeTruthy()
    expect(makeTempPassword).not.toHaveBeenCalled()
  })

  it("shows the server's words when it refuses", async () => {
    renderPage(<Staff />, notYet(['rosie'], { makeTempPassword: async () => Promise.reject(new Error('Rosie has set their own password.')) }))
    await instant().click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    expect(await screen.findByText('Rosie has set their own password.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('a refused Reset password closes the question and puts focus back on the name', async () => {
    renderPage(<Staff />, notYet([], { makeTempPassword: async () => Promise.reject(new Error('Rosie has no password of their own to reset. Use Make temporary password.')) }))
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's password" }))
    await instant().click(await screen.findByRole('button', { name: 'Reset password' }))
    expect(await screen.findByText('Rosie has no password of their own to reset. Use Make temporary password.')).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Rosie'))
  })

  it('Esc on the temporary password clears a copied one from the clipboard too', async () => {
    const user = instant()
    renderPage(<Staff />, notYet(['rosie']))
    await user.click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    await user.click(await screen.findByRole('button', { name: 'Copy' }))
    await screen.findByText('Copied')
    act(() => screen.getByRole('dialog', { name: 'Temporary password for Rosie' }).dispatchEvent(new Event('close')))
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe(''))
    expect(screen.queryByText('feijoa4821')).toBeNull()
  })

  it('Done after Copy clears the clipboard too (best effort)', async () => {
    // user-event puts its own clipboard in place for the test, so one setup is used throughout.
    const user = instant()
    renderPage(<Staff />, notYet(['rosie']))
    await user.click(await screen.findByRole('button', { name: 'Make a temporary password for Rosie' }))
    await user.click(await screen.findByRole('button', { name: 'Copy' }))
    await screen.findByText('Copied')
    expect(await navigator.clipboard.readText()).toBe('feijoa4821')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe(''))
  })

  it('Reset PIN asks first; Cancel removes nothing, Remove PIN clears it and says so', async () => {
    const clearPin = vi.fn(async () => EMPTY)
    renderPage(<Staff />, notYet([], { clearPin }))
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    const dialog = screen.getByRole('dialog', { name: "Reset Rosie's PIN?" })
    expect(dialog.textContent).toContain("This removes Rosie's PIN.")
    await instant().click(screen.getByRole('button', { name: 'Cancel' }))
    expect(clearPin).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
    await instant().click(screen.getByRole('button', { name: "Reset Rosie's PIN" }))
    await instant().click(screen.getByRole('button', { name: 'Remove PIN' }))
    expect(clearPin).toHaveBeenCalledWith('rj', 'rosie')
    expect(await screen.findByText("Rosie's PIN is removed.")).toBeTruthy()
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Rosie'))
  })

  it('Unlock sign-in asks first; Cancel changes nothing, Unlock sign-in clears the wrong tries and says so', async () => {
    const unlockSignIn = vi.fn(async () => EMPTY)
    renderPage(<Staff />, notYet([], { unlockSignIn }))
    await instant().click(await screen.findByRole('button', { name: "Unlock Rosie's sign-in" }))
    expect(screen.getByText(/This clears their wrong tries so they can sign in again\. It changes no password or PIN\./)).toBeTruthy()
    await instant().click(screen.getByRole('button', { name: 'Cancel' }))
    expect(unlockSignIn).not.toHaveBeenCalled()
    await instant().click(screen.getByRole('button', { name: "Unlock Rosie's sign-in" }))
    await instant().click(screen.getByRole('button', { name: 'Unlock sign-in' }))
    expect(unlockSignIn).toHaveBeenCalledWith('rj', 'rosie')
    expect(await screen.findByText("Rosie's wrong tries are cleared.")).toBeTruthy()
    expect(screen.queryByRole('button', { name: "Unlock RJ's sign-in" })).toBeNull()
  })

  it("says so when it can't tell who is not set up, and Reset PIN is off with the reason", async () => {
    renderPage(<Staff />, notYet([], { notSetUp: async () => Promise.reject(new Error('Nope.')) }))
    expect((await screen.findByText("Couldn't tell who is not set up. Nope.")).getAttribute('role')).toBe('alert')
    const pin = screen.getByRole('button', { name: "Reset Rosie's PIN: can't tell yet whether they are set up" }) as HTMLButtonElement
    expect(pin.disabled).toBe(true)
  })

  it('while it is still finding out who is set up, Reset PIN is off too', async () => {
    renderPage(<Staff />, notYet([], { notSetUp: () => new Promise<string[]>(() => {}) }))
    const pin = (await screen.findByRole('button', { name: "Reset Rosie's PIN: can't tell yet whether they are set up" })) as HTMLButtonElement
    expect(pin.disabled).toBe(true)
  })

  it('every row action is a 44px-high button filling its column, on a three-column grid', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    await screen.findByRole('button', { name: 'Make a temporary password for Rosie' })
    const row = screen.getByRole('button', { name: 'Change Rosie' }).parentElement!
    expect(row.classList).toContain('grid-cols-3')
    for (const b of [...screen.getAllByRole('button', { name: /^(Change |Make |Reset |Turn off |Hide )/ }), screen.getByRole('link', { name: 'Change PIN' })]) {
      if (b.closest('form')) continue
      expect(b.classList, b.textContent ?? '').toContain('min-h-11')
      expect(b.classList, b.textContent ?? '').toContain('w-full')
    }
  })
})

describe('only a GM manages managers', () => {
  it('Tracy gets buttons for sales and the groomer, not for RJ, and can only add sales or a groomer', async () => {
    renderPage(<Staff />, pinBackend(undefined, 'tracy'))
    expect(await screen.findByRole('button', { name: 'Change Rosie' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change Eyad' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change Tracy' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Change RJ' })).toBeNull()
    const roles = [...(screen.getByLabelText('Role') as HTMLSelectElement).options].map((o) => o.value)
    expect(roles).toEqual(['groomer', 'sales'])
  })
})

describe('work emails (Phase 10)', () => {
  it('Tracy sees an email, changes it (tidied) and the rule refuses a bad one before asking the store', async () => {
    let emails: Record<string, string> = { rosie: 'rosie@example.com' }
    const setWorkEmail = vi.fn(async (_me: string, id: string, email: string | null) => {
      emails = { ...emails, [id]: email! }
      return { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
    })
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => emails, setWorkEmail }))
    expect(await screen.findByText('rosie@example.com')).toBeTruthy()

    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    const input = screen.getAllByLabelText('Work email')[1]
    expect((input as HTMLInputElement).value).toBe('rosie@example.com')
    await instant().clear(input)
    await instant().type(input, 'rosie@example')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert').textContent).toBe("That doesn't look like an email address.")
    expect(setWorkEmail).not.toHaveBeenCalled()

    await instant().clear(input)
    await instant().type(input, ' Rosie.B@Example.com ')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(setWorkEmail).toHaveBeenCalledWith('tracy', 'rosie', 'rosie.b@example.com')
    expect(await screen.findByText('rosie.b@example.com')).toBeTruthy()
  })

  it("a manager's own row shows the email read-only with the reason; a rename sends no email change", async () => {
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => ({ tracy: 'tracy@example.com' }), setWorkEmail, updateStaff }))
    await screen.findByText('tracy@example.com')
    await instant().click(screen.getByRole('button', { name: 'Change Tracy' }))
    expect((screen.getAllByLabelText(/Work email/)[1] as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('Ask RJ to change your own work email.')).toBeTruthy()
    await instant().type(screen.getAllByLabelText('First name').at(-1)!, 'y')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it("won't touch an email it couldn't load: the box is off and a rename leaves it alone", async () => {
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => Promise.reject(new Error('offline')), setWorkEmail, updateStaff }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load work emails")
    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    expect((screen.getAllByLabelText(/Work email/)[1] as HTMLInputElement).disabled).toBe(true)
    const name = screen.getAllByLabelText('First name')[1]
    await instant().clear(name)
    await instant().type(name, 'Rosa')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('an email that arrives after the form opened fills the box, and a rename alone leaves it alone', async () => {
    let arrive: (found: Record<string, string>) => void = () => {}
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    const workEmails = () => new Promise<Record<string, string>>((resolve) => (arrive = resolve))
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails, setWorkEmail, updateStaff }))
    await instant().click(await screen.findByRole('button', { name: 'Change Rosie' }))
    expect((screen.getAllByLabelText(/Work email/)[1] as HTMLInputElement).disabled).toBe(true)
    act(() => arrive({ rosie: 'rosie@example.com' }))
    await waitFor(() => expect((screen.getAllByLabelText('Work email')[1] as HTMLInputElement).value).toBe('rosie@example.com'))
    expect((screen.getAllByLabelText(/Work email/)[1] as HTMLInputElement).disabled).toBe(false)
    const name = screen.getAllByLabelText('First name')[1]
    await instant().clear(name)
    await instant().type(name, 'Rosa')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('clearing the box clears the email', async () => {
    const setWorkEmail = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }))
    renderPage(<Staff />, pinBackend(undefined, 'rj', { workEmails: async () => ({ eyad: 'eyad@example.com' }), setWorkEmail }))
    await screen.findByText('eyad@example.com')
    await instant().click(screen.getByRole('button', { name: 'Change Eyad' }))
    await instant().clear(screen.getAllByLabelText('Work email')[1])
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(setWorkEmail).toHaveBeenCalledWith('rj', 'eyad', null)
  })
})

describe('Change PIN', () => {
  const fill = async (old: string, next: string, again: string) => {
    for (const [label, value] of [['Your PIN now', old], ['New PIN', next], ['New PIN again', again]]) {
      const input = await screen.findByLabelText(label)
      await instant().clear(input)
      await instant().type(input, value)
    }
    await instant().click(screen.getByRole('button', { name: 'Change PIN' }))
  }

  it('checks the new PIN first, then changes it', async () => {
    const changePin = vi.fn(async () => {})
    renderPage(<ChangePin />, pinBackend(changePin))
    await fill('58203917', '59372816', '59372817')
    expect(screen.getByText("The new PINs don't match.").getAttribute('role')).toBe('status')
    expect(changePin).not.toHaveBeenCalled()
    await fill('58203917', '59372816', '59372816')
    expect(changePin).toHaveBeenCalledWith('58203917', '59372816', undefined)
    expect((await screen.findByText('Your PIN is changed.')).getAttribute('role')).toBe('status')
  }, 15_000) // types two forms slowly: the default 5 s is too tight when every test file runs at once

  it('Suggest a PIN fills the two new boxes, never the PIN now', async () => {
    const changePin = vi.fn(async () => {})
    renderPage(<ChangePin />, pinBackend(changePin))
    const user = instant()
    await user.type(await screen.findByLabelText('Your PIN now'), '58203917')
    await user.click(screen.getByRole('button', { name: 'Suggest a PIN' }))
    const pin = (screen.getByLabelText('New PIN', { exact: true }) as HTMLInputElement).value
    expect((screen.getByLabelText('New PIN again') as HTMLInputElement).value).toBe(pin)
    expect((screen.getByLabelText('Your PIN now') as HTMLInputElement).value).toBe('58203917')
    await user.click(screen.getByRole('button', { name: 'Change PIN' }))
    expect(changePin).toHaveBeenCalledWith('58203917', pin, undefined)
  })

  it("shows the server's words when the PIN now is wrong", async () => {
    renderPage(<ChangePin />, pinBackend(async () => Promise.reject(new Error("Your PIN now didn't match. Try again."))))
    await fill('58203917', '59372816', '59372816')
    const line = await screen.findByText("Your PIN now didn't match. Try again.")
    expect(line.getAttribute('role')).toBe('status')
    expect(document.activeElement).toBe(line)
  })
})

describe('own row and busy buttons (Phase 11)', () => {
  it('your own row has a Change PIN link to your profile instead of Reset PIN; others keep Reset PIN', async () => {
    renderPage(<Staff />, pinBackend())
    expect(await screen.findByRole('button', { name: "Reset Rosie's PIN" })).toBeTruthy()
    expect(screen.queryByRole('button', { name: "Reset RJ's PIN" })).toBeNull()
    expect(screen.getByRole('link', { name: 'Change PIN' }).getAttribute('href')).toBe('/profile#change-pin')
  })

  it('Add says Saving… and is off while the new person is being saved', async () => {
    renderPage(<Staff />, pinBackend(undefined, 'rj', { addStaff: () => new Promise(() => {}) }))
    await instant().type(await screen.findByLabelText('First name'), 'Sam')
    await instant().type(screen.getAllByLabelText('Work email')[0], 'sam@example.com')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect((await screen.findByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})