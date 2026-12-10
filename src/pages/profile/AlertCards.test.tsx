// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_ALERT_SETTINGS } from '../../../supabase/functions/_shared/alertRules.ts'
import { ALERT_SETTINGS_CHANGED } from '../../components/Alerts.tsx'
import type { Auth, Backend } from '../../data/backend.ts'
import { STAFF } from '../../data/seed.ts'
import type { AppState, DataStore, MyProfile } from '../../data/store.ts'
import { ADMIN } from '../../domain/fixtures.ts'
import { AppProvider } from '../../state.tsx'
import AlertCards from './AlertCards.tsx'

vi.mock('../../lib/notify.ts', async (original) => ({ ...(await original<typeof import('../../lib/notify.ts')>()), tryTurnOnPush: async () => 'on', needsHomeScreen: () => false }))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

const PROFILE: MyProfile = { workEmail: null, emailReadyAlerts: false, alerts: DEFAULT_ALERT_SETTINGS }

/** Settings' alert cards as `who`, with this device's alerts on or off and the store overridden. */
function show(who: string, { phone = true, profile = PROFILE, store: over = {} }: { phone?: boolean; profile?: MyProfile; store?: Partial<DataStore> } = {}) {
  vi.stubGlobal('Notification', Object.assign(class {}, { permission: phone ? 'granted' : 'default' }))
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {}, myProfile: async () => profile, ...over } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <AlertCards />
    </AppProvider>,
  )
}

const card = (name: string) => screen.getByRole('region', { name })
/** The switches' labels in one card, in order. */
const names = (name: string) => within(card(name)).queryAllByRole('switch').map((s) => s.closest('label')!.firstChild!.textContent)
const sw = (cardName: string, name: string) => within(card(cardName)).getByRole('switch', { name }) as HTMLInputElement

describe('Settings alert cards by role', () => {
  it('a groomer: new jobs and reminders, by phone and email', async () => {
    show('eyad')
    await screen.findAllByRole('switch')
    expect(names('Phone notifications')).toEqual(['New job for me', 'Reminder: jobs booked for tomorrow'])
    expect(names('Email notifications')).toEqual(['New job for me', 'Reminder: jobs booked for tomorrow'])
  })

  it('sales: jobs they asked for and reminders', async () => {
    show('rosie')
    await screen.findAllByRole('switch')
    expect(names('Phone notifications')).toEqual(['Car ready and updates on jobs I asked for', 'Reminder: jobs booked for tomorrow'])
    expect(names('Email notifications')).toEqual(['Car I asked for is ready', 'Reminder: jobs booked for tomorrow'])
  })

  it('a manager and a general manager also hear about flagged jobs', async () => {
    for (const who of ['tracy', 'rj']) {
      show(who)
      await screen.findAllByRole('switch')
      expect(names('Phone notifications')).toEqual(['Car ready and updates on jobs I asked for', 'A job is flagged', 'Reminder: jobs booked for tomorrow'])
      cleanup()
    }
  })

  it('the admin gets phone switches and no email card', async () => {
    show(ADMIN.id)
    await screen.findAllByRole('switch')
    expect(names('Phone notifications')).toEqual(['Car ready and updates on jobs I asked for', 'A job is flagged', 'Reminder: jobs booked for tomorrow'])
    expect(screen.queryByRole('region', { name: 'Email notifications' })).toBeNull()
  })
})

describe('Settings alert switches', () => {
  it('phone switches are on by default and email ones off', async () => {
    show('eyad', { profile: { ...PROFILE, workEmail: 'eyad@example.com' } })
    await screen.findAllByRole('switch')
    expect(sw('Phone notifications', 'New job for me').checked).toBe(true)
    expect(sw('Email notifications', 'New job for me').checked).toBe(false)
    expect(sw('Email notifications', 'New job for me').disabled).toBe(false)
  })

  it('phone switches are disabled with a note while alerts are off on this device', async () => {
    show('eyad', { phone: false })
    await screen.findAllByRole('switch')
    const box = sw('Phone notifications', 'New job for me')
    expect(box.disabled).toBe(true)
    const note = screen.getByText('Turn on alerts for this device to choose which ones you get.')
    expect(box.getAttribute('aria-describedby')).toBe(note.id)
  })

  it('email switches are disabled without a work email, with the note', async () => {
    show('tracy')
    await screen.findAllByRole('switch')
    expect(sw('Email notifications', 'Reminder: jobs booked for tomorrow').disabled).toBe(true)
    expect(screen.getByText('This needs a work email. Ask RJ to add yours.')).toBeTruthy()
  })

  it('a tap saves that switch, says so and tells the open app', async () => {
    const setAlertSetting = vi.fn(async () => ({ ...PROFILE, alerts: { ...DEFAULT_ALERT_SETTINGS, push_new_job: false } }))
    const told = vi.fn()
    window.addEventListener(ALERT_SETTINGS_CHANGED, told)
    show('eyad', { store: { setAlertSetting } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('Phone notifications', 'New job for me'))
    expect(setAlertSetting).toHaveBeenCalledWith('eyad', 'push_new_job', false)
    expect(await screen.findByText('Phone alerts for new jobs are off.')).toBeTruthy()
    expect(sw('Phone notifications', 'New job for me').checked).toBe(false)
    expect(told).toHaveBeenCalledOnce()
    window.removeEventListener(ALERT_SETTINGS_CHANGED, told)
  })

  it('the car-ready switch still uses its own save', async () => {
    const setEmailReadyAlerts = vi.fn(async () => ({ ...PROFILE, workEmail: 'rosie@example.com', emailReadyAlerts: true }))
    show('rosie', { profile: { ...PROFILE, workEmail: 'rosie@example.com' }, store: { setEmailReadyAlerts } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('Email notifications', 'Car I asked for is ready'))
    expect(setEmailReadyAlerts).toHaveBeenCalledWith('rosie', true)
    expect(await screen.findByText('Car-ready emails are on.')).toBeTruthy()
  })

  it('a failed save puts the switch back and says why in plain words', async () => {
    let fail: (e: Error) => void = () => {}
    const setAlertSetting = vi.fn(() => new Promise<MyProfile>((_, reject) => (fail = reject)))
    show('eyad', { store: { setAlertSetting } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('Phone notifications', 'Reminder: jobs booked for tomorrow'))
    // It follows the tap straight away, and ignores more taps until the save lands (it keeps focus: aria-disabled).
    const box = sw('Phone notifications', 'Reminder: jobs booked for tomorrow')
    expect(box.checked).toBe(false)
    expect(box.getAttribute('aria-disabled')).toBe('true')
    expect(box.disabled).toBe(false)
    await userEvent.setup().click(box)
    expect(setAlertSetting).toHaveBeenCalledOnce()
    fail(new Error('This login is turned off. Ask Tracy or RJ.'))
    expect((await screen.findByRole('alert')).textContent).toBe('This login is turned off. Ask Tracy or RJ.')
    await waitFor(() => expect(sw('Phone notifications', 'Reminder: jobs booked for tomorrow').checked).toBe(true))
    expect(sw('Phone notifications', 'Reminder: jobs booked for tomorrow').hasAttribute('aria-disabled')).toBe(false)
  })

  it('says it is getting the switches until they arrive, with no empty box and no "turn on" note', async () => {
    let arrive: (p: MyProfile) => void = () => {}
    const myProfile = vi.fn(() => new Promise<MyProfile>((done) => (arrive = done)))
    show('eyad', { phone: false, store: { myProfile } })
    await waitFor(() => expect(within(card('Phone notifications')).getByText('Getting your switches.')).toBeTruthy())
    // The text can show a beat before the load effect runs; arrive() is only real once the store has been asked.
    await waitFor(() => expect(myProfile).toHaveBeenCalled())
    expect(within(card('Email notifications')).getByText('Getting your switches.')).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByText(/Turn on alerts for this device/)).toBeNull()
    arrive(PROFILE)
    await screen.findAllByRole('switch')
    expect(screen.queryByText('Getting your switches.')).toBeNull()
    expect(screen.getByText('Turn on alerts for this device to choose which ones you get.')).toBeTruthy()
  })

  it('says the banners always show in the app and the switches set sound and phone notifications', async () => {
    show('eyad')
    await screen.findAllByRole('switch')
    expect(within(card('Phone notifications')).getByText(/alerts always show on the board; these switches set the sound and the phone notifications/)).toBeTruthy()
  })
})
