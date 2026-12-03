// @vitest-environment happy-dom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { ADDED_NO_CODE } from '../../supabase/functions/manage-staff/logic.ts'
import { STAFF } from '../data/seed.ts'
import { SavedNotRefreshed } from '../data/supabaseStore.ts'
import { ADMIN } from '../domain/fixtures.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider, useApp } from '../state.tsx'
import ChangePin from './ChangePin.tsx'
import Staff from './Staff.tsx'

/** No pause between keystrokes: a real timer hop per key made these slow, and over 5 s under a loaded machine. */
const instant = () => userEvent.setup({ delay: null })

afterEach(cleanup)

const EMPTY: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }

/** Real logins (authKind 'pin'), signed in as RJ (or `who`), with a store that hands back a setup code. Everyone has a PIN unless `extra` says otherwise. */
function pinBackend(changePin: Auth['changePin'] = async () => {}, who = 'rj', extra: Partial<DataStore> = {}): Backend {
  const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
  const store = {
    load: async () => state,
    subscribe: () => () => {},
    setupCode: async () => ({ state, code: 'K7QM-3XWP' }),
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

describe('Staff page setup code hand-over', () => {
  it('shows the code large with its 30 minutes and what to tell the person, and forgets it on Done', async () => {
    renderPage(<Staff />, pinBackend())
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    await instant().click(screen.getByRole('button', { name: 'Reset PIN' }))
    expect(await screen.findByText('Give Rosie this setup code:')).toBeTruthy()
    expect(screen.getByRole('img', { name: /^Setup code K 7 Q M, 3 X W P$/ }).textContent).toBe('K7QM-3XWP')
    expect(screen.getByText("Rosie's old PIN has stopped working.")).toBeTruthy()
    expect(screen.getByText(/It works once and lasts 30 minutes\./).textContent).toContain('taps First time here? on the sign-in screen, types this code and chooses their own PIN')
    expect(screen.getByRole('status').textContent).toContain('It shows only now.')
    await instant().click(screen.getByRole('button', { name: 'Done' }))
    expect(screen.queryByText('K7QM-3XWP')).toBeNull()
    expect(screen.queryByText('Give Rosie this setup code:')).toBeNull()
  })

  it('Add someone ends with their code', async () => {
    renderPage(<Staff />, pinBackend(undefined, 'rj', { addStaff: async () => ({ state: EMPTY, code: 'PQ4N-8RTC' }) }))
    await instant().type(await screen.findByLabelText('First name'), 'Ana')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText('Ana is added.')).toBeTruthy()
    expect(screen.getByText('Give Ana this setup code:')).toBeTruthy()
    expect(screen.getByText('PQ4N-8RTC')).toBeTruthy()
  })
})

describe('Setup code the first time, Reset PIN after that', () => {
  const notYet = (ids: string[], extra: Partial<DataStore> = {}) => pinBackend(undefined, 'rj', { notSetUp: async () => ids, ...extra })

  it('a person with no PIN gets a Setup code button and a Not set up marker; a person with a PIN gets Reset PIN', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    const setup = await screen.findByRole('button', { name: 'Give Rosie a setup code' })
    expect(setup.textContent).toBe('Setup code')
    expect(screen.getByText('Not set up')).toBeTruthy()
    expect(screen.getAllByText('Not set up')).toHaveLength(1)
    expect(screen.getByRole('button', { name: "Reset Eyad's PIN" }).textContent).toBe('Reset PIN')
    expect(screen.queryByRole('button', { name: "Reset Rosie's PIN" })).toBeNull()
  })

  it('asks in its own words for each, and gives nothing on Not now or Keep', async () => {
    const setupCode = vi.fn(async () => ({ state: EMPTY, code: 'K7QM-3XWP' }))
    renderPage(<Staff />, notYet(['rosie'], { setupCode }))
    await instant().click(await screen.findByRole('button', { name: 'Give Rosie a setup code' }))
    expect(screen.getByText(/^Give Rosie a setup code\? You'll see it once/)).toBeTruthy()
    await instant().click(screen.getByRole('button', { name: 'Not now' }))
    expect(setupCode).not.toHaveBeenCalled()
    await instant().click(screen.getByRole('button', { name: "Reset Eyad's PIN" }))
    expect(screen.getByText(/^Reset Eyad's PIN\? Their PIN stops working straight away/)).toBeTruthy()
    await instant().click(screen.getByRole('button', { name: 'Keep their PIN' }))
    expect(setupCode).not.toHaveBeenCalled()
    await instant().click(screen.getByRole('button', { name: 'Give Rosie a setup code' }))
    await instant().click(screen.getByRole('button', { name: 'Setup code' }))
    expect(setupCode).toHaveBeenCalledOnce()
    expect(await screen.findByText('Give Rosie this setup code:')).toBeTruthy()
  })

  it('after a Reset PIN the person reads Not set up and the button says Setup code', async () => {
    const waiting: string[] = []
    const next = { ...EMPTY }
    renderPage(<Staff />, notYet([], { notSetUp: async () => [...waiting], setupCode: async () => (waiting.push('rosie'), { state: next, code: 'K7QM-3XWP' }) }))
    await instant().click(await screen.findByRole('button', { name: "Reset Rosie's PIN" }))
    await instant().click(screen.getByRole('button', { name: 'Reset PIN' }))
    await instant().click(await screen.findByRole('button', { name: 'Done' }))
    expect((await screen.findByRole('button', { name: 'Give Rosie a setup code' })).textContent).toBe('Setup code')
    expect(screen.getByText('Not set up')).toBeTruthy()
  })

  it('turns the other buttons off while a code is showing', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    await instant().click(await screen.findByRole('button', { name: 'Give Rosie a setup code' }))
    await instant().click(screen.getByRole('button', { name: 'Setup code' }))
    await screen.findByText('Give Rosie this setup code:')
    expect((screen.getByRole('button', { name: "Reset Eyad's PIN" }) as HTMLButtonElement).disabled).toBe(true)
    await instant().click(screen.getByRole('button', { name: 'Done' }))
    expect((screen.getByRole('button', { name: "Reset Eyad's PIN" }) as HTMLButtonElement).disabled).toBe(false)
  })

  it("says so when it can't tell who is not set up, and the PIN buttons are off with the reason (never 'Reset PIN')", async () => {
    renderPage(<Staff />, notYet([], { notSetUp: async () => Promise.reject(new Error('Nope.')) }))
    expect((await screen.findByText("Couldn't tell who is not set up. Nope.")).getAttribute('role')).toBe('alert')
    const pin = screen.getByRole('button', { name: "Rosie's PIN: can't tell yet whether they are set up" }) as HTMLButtonElement
    expect(pin.disabled).toBe(true)
    expect(pin.textContent).toBe('PIN')
    expect(screen.queryByRole('button', { name: "Reset Rosie's PIN" })).toBeNull()
  })

  it('while it is still finding out who is set up, the PIN buttons are off too', async () => {
    renderPage(<Staff />, notYet([], { notSetUp: () => new Promise<string[]>(() => {}) }))
    const pin = (await screen.findByRole('button', { name: "Rosie's PIN: can't tell yet whether they are set up" })) as HTMLButtonElement
    expect(pin.disabled).toBe(true)
    expect(screen.queryByText(/PIN stops working/)).toBeNull()
  })

  it('Add is off while a code is showing, and the card takes focus', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    await instant().click(await screen.findByRole('button', { name: 'Give Rosie a setup code' }))
    await instant().click(screen.getByRole('button', { name: 'Setup code' }))
    const card = (await screen.findByText('Give Rosie this setup code:')).closest('[role="status"]')
    expect(document.activeElement).toBe(card)
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(true)
    await instant().click(screen.getByRole('button', { name: 'Done' }))
    expect((screen.getByRole('button', { name: 'Add' }) as HTMLButtonElement).disabled).toBe(false)
  })

  it('Done after Copy clears the clipboard too (best effort)', async () => {
    // user-event puts its own clipboard in place for the test, so one setup is used throughout.
    const user = instant()
    renderPage(<Staff />, notYet(['rosie']))
    await user.click(await screen.findByRole('button', { name: 'Give Rosie a setup code' }))
    await user.click(screen.getByRole('button', { name: 'Setup code' }))
    await user.click(await screen.findByRole('button', { name: 'Copy' }))
    await screen.findByText('Copied')
    expect(await navigator.clipboard.readText()).toBe('K7QM-3XWP')
    await user.click(screen.getByRole('button', { name: 'Done' }))
    await waitFor(async () => expect(await navigator.clipboard.readText()).toBe(''))
  })

  it('an add whose code did not come through says the person is added and to tap Setup code', async () => {
    const addStaff = vi.fn(async () => {
      throw new SavedNotRefreshed({}, ADDED_NO_CODE)
    })
    /** The app's banner (App.tsx shows useApp().error). */
    function Banner() {
      return <p>{useApp().error}</p>
    }
    renderPage(
      <>
        <Banner />
        <Staff />
      </>,
      notYet([], { addStaff }),
    )
    const name = await screen.findByLabelText('First name')
    await instant().type(name, 'Ana')
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect(await screen.findByText(ADDED_NO_CODE)).toBeTruthy()
    expect(screen.queryByText('Give Ana this setup code:')).toBeNull()
    expect((name as HTMLInputElement).value).toBe('')
  })

  it('every row action is one size: a 44px-high button filling its column, on a three-column grid', async () => {
    renderPage(<Staff />, notYet(['rosie']))
    await screen.findByRole('button', { name: 'Give Rosie a setup code' })
    const row = screen.getByRole('button', { name: 'Change Rosie' }).parentElement!
    expect(row.classList).toContain('grid-cols-3')
    for (const b of [...screen.getAllByRole('button', { name: /^(Change |Give |Reset |Turn off |Hide )/ }), screen.getByRole('link', { name: 'Change PIN' })]) {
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
    const input = screen.getByLabelText('Work email')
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
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText('Ask RJ to change your own work email.')).toBeTruthy()
    await instant().type(screen.getAllByLabelText('First name').at(-1)!, 'y')
    await instant().click(screen.getByRole('button', { name: 'Save' }))
    expect(updateStaff).toHaveBeenCalled()
    expect(setWorkEmail).not.toHaveBeenCalled()
  })

  it('a general manager sees the 24-hour note on their own row', async () => {
    renderPage(<Staff />, pinBackend(undefined, 'rj', { workEmails: async () => ({}) }))
    await instant().click(await screen.findByRole('button', { name: 'Change RJ' }))
    expect(screen.getByText("Forgot PIN won't use a newly changed email for 24 hours.")).toBeTruthy()
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(false)
  })

  it("won't touch an email it couldn't load: the box is off and a rename leaves it alone", async () => {
    const setWorkEmail = vi.fn()
    const updateStaff = vi.fn(async () => EMPTY)
    renderPage(<Staff />, pinBackend(undefined, 'tracy', { workEmails: async () => Promise.reject(new Error('offline')), setWorkEmail, updateStaff }))
    expect((await screen.findByRole('alert')).textContent).toContain("Couldn't load work emails")
    await instant().click(screen.getByRole('button', { name: 'Change Rosie' }))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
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
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(true)
    act(() => arrive({ rosie: 'rosie@example.com' }))
    await waitFor(() => expect((screen.getByLabelText('Work email') as HTMLInputElement).value).toBe('rosie@example.com'))
    expect((screen.getByLabelText(/Work email/) as HTMLInputElement).disabled).toBe(false)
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
    await instant().clear(screen.getByLabelText('Work email'))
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
    await instant().click(screen.getByRole('button', { name: 'Add' }))
    expect((await screen.findByRole('button', { name: 'Saving…' }) as HTMLButtonElement).disabled).toBe(true)
  })
})