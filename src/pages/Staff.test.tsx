// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import { ADMIN } from '../domain/fixtures.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import ChangePin from './ChangePin.tsx'
import Staff from './Staff.tsx'

afterEach(cleanup)

const EMPTY: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

/** Real logins (authKind 'pin'), signed in as RJ (or `who`), with a store that hands back a new PIN. */
function pinBackend(changePin: Auth['changePin'] = async () => {}, who = 'rj', extra: Partial<DataStore> = {}): Backend {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    resetPin: async () => ({ state, pin: '482913' }),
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

describe('Staff page PIN hand-over', () => {
  it('shows a new PIN hidden, reveals it on tap, and forgets it on Done', async () => {
    renderPage(<Staff />, pinBackend())
    await userEvent.click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    await userEvent.click(screen.getByRole('button', { name: 'Reset PIN' }))
    expect(await screen.findByText('Give Rosie this PIN:')).toBeTruthy()
    expect(screen.queryByText('482913')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'PIN hidden. Tap to show it.' }))
    expect(screen.getByText('482913')).toBeTruthy()
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText('482913')).toBeNull()
    expect(screen.queryByText('Give Rosie this PIN:')).toBeNull()
  })
})

describe('Reset PIN is confirmed first and one at a time', () => {
  it('asks before resetting, and nothing is reset on Keep', async () => {
    const resetPin = vi.fn(async () => ({ state: EMPTY, pin: '482913' }))
    renderPage(<Staff />, pinBackend(undefined, 'rj', { resetPin }))
    await userEvent.click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    expect(resetPin).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Keep their PIN' }))
    expect(resetPin).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: "Reset Rosie's PIN" }))
    await userEvent.click(screen.getByRole('button', { name: 'Reset PIN' }))
    expect(resetPin).toHaveBeenCalledOnce()
  })

  it('turns the other Reset buttons off while a PIN is showing, and a shown PIN starts hidden for the next person', async () => {
    renderPage(<Staff />, pinBackend())
    await userEvent.click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    await userEvent.click(screen.getByRole('button', { name: 'Reset PIN' }))
    await userEvent.click(await screen.findByRole('button', { name: 'PIN hidden. Tap to show it.' }))
    expect(screen.getByText('482913')).toBeTruthy()
    expect((screen.getByRole('button', { name: "Reset Eyad's PIN" }) as HTMLButtonElement).disabled).toBe(true)
    await userEvent.click(screen.getByRole('button', { name: 'Done' }))
    await userEvent.click(screen.getByRole('button', { name: "Reset Eyad's PIN" }))
    await userEvent.click(screen.getByRole('button', { name: 'Reset PIN' }))
    expect(await screen.findByText('Give Eyad this PIN:')).toBeTruthy()
    expect(screen.queryByText('482913')).toBeNull()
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

    await userEvent.click(screen.getByRole('button', { name: 'Change Rosie' }))
    const input = screen.getByLabelText('Work email')
    expect((input as HTMLInputElement).value).toBe('rosie@example.com')
    await userEvent.clear(input)
    await userEvent.type(input, 'rosie@example')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(screen.getByRole('alert').textContent).toBe("That doesn't look like an email address.")
    expect(setWorkEmail).not.toHaveBeenCalled()

    await userEvent.clear(input)
    await userEvent.type(input, ' Rosie.B@Example.com ')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(setWorkEmail).toHaveBeenCalledWith('tracy', 'rosie', 'rosie.b@example.com')
    expect(await screen.findByText('rosie.b@example.com')).toBeTruthy()
  })

  it("a manager's own row shows the email read-only with the reason; a rename sends no email change", async () => {
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => ({ tracy: 'tracy@example.com' }), setWorkEmail, updateStaff }))
    await screen.findByText('tracy@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Change Tracy' }))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('Ask RJ to change your own work email.')).toBeTruthy()
    await userEvent.type(screen.getAllByLabelText('First name').at(-1)!, 'y')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('a general manager sees the 24-hour note on their own row', async () => {
    renderPage(<Staff />, pinBackend(undefined, 'rj', { workEmails: async () => ({}) }))
    await userEvent.click(await screen.findByRole('button', { name: 'Change RJ' }))
    expect(screen.getByText("Forgot PIN won't use a newly changed email for 24 hours.")).toBeTruthy()
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(false)
  })

  it("won't touch an email it couldn't load: the box is off and a rename leaves it alone", async () => {
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => Promise.reject(new Error('offline')), setWorkEmail, updateStaff }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load work emails")
    await userEvent.click(screen.getByRole('button', { name: 'Change Rosie' }))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
    const name = screen.getAllByLabelText('First name')[1]
    await userEvent.clear(name)
    await userEvent.type(name, 'Rosa')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('an email that arrives after the form opened fills the box, and a rename alone leaves it alone', async () => {
    let arrive: (found: Record<string, string>) => void = () => {}
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    const workEmails = () => new Promise<Record<string, string>>((resolve) => (arrive = resolve))
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails, setWorkEmail, updateStaff }))
    await userEvent.click(await screen.findByRole('button', { name: 'Change Rosie' }))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
    act(() => arrive({ rosie: 'rosie@example.com' }))
    await waitFor(() => expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe('rosie@example.com'))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(false)
    const name = screen.getAllByLabelText('First name')[1]
    await userEvent.clear(name)
    await userEvent.type(name, 'Rosa')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('clearing the box clears the email', async () => {
    const setWorkEmail = vi.fn(async () => ({ staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }))
    renderPage(<Staff />, pinBackend(undefined, 'rj', { workEmails: async () => ({ eyad: 'eyad@example.com' }), setWorkEmail }))
    await screen.findByText('eyad@example.com')
    await userEvent.click(screen.getByRole('button', { name: 'Change Eyad' }))
    await userEvent.clear(screen.getByLabelText('Work email'))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    expect(setWorkEmail).toHaveBeenCalledWith('rj', 'eyad', null)
  })
})

describe('Change PIN', () => {
  const fill = async (old: string, next: string, again: string) => {
    for (const [label, value] of [['Your PIN now', old], ['New PIN', next], ['New PIN again', again]]) {
      const input = await screen.findByLabelText(label)
      await userEvent.clear(input)
      await userEvent.type(input, value)
    }
    await userEvent.click(screen.getByRole('button', { name: 'Change PIN' }))
  }

  it('checks the new PIN first, then changes it', async () => {
    const changePin = vi.fn(async () => {})
    renderPage(<ChangePin />, pinBackend(changePin))
    await fill('111111', '24681357', '24681358')
    expect(screen.getByText("The new PINs don't match.").getAttribute('role')).toBe('status')
    expect(changePin).not.toHaveBeenCalled()
    await fill('111111', '24681357', '24681357')
    expect(changePin).toHaveBeenCalledWith('111111', '24681357', undefined)
    expect((await screen.findByText('Your PIN is changed.')).getAttribute('role')).toBe('status')
  }, 15_000) // types two forms slowly: the default 5 s is too tight when every test file runs at once

  it("shows the server's words when the PIN now is wrong (an old 6-number PIN is still accepted)", async () => {
    renderPage(<ChangePin />, pinBackend(async () => Promise.reject(new Error("Your PIN now didn't match. Try again."))))
    await fill('111111', '24681357', '24681357')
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
    await userEvent.type(await screen.findByLabelText('First name'), 'Sam')
    await userEvent.click(screen.getByRole('button', { name: 'Add' }))
    expect((await screen.findByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})