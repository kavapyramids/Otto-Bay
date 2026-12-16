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
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => (cb(who), () => {}) } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {}, myProfile: async () => profile, ...over } as unknown as DataStore
  const backend: Backend = { source: 'supabase', store, auth }
  render(
    <AppProvider backend={backend}>
      <AlertCards />
    </AppProvider>,
  )
}

/** The grid's rows (their labels), in order. */
const rows = () => screen.getAllByRole('rowheader').map((r) => r.querySelector('span')!.textContent)
const sw = (name: string) => screen.getByRole('switch', { name }) as HTMLInputElement

describe('Settings alert grid by role (Phase 33)', () => {
  it('a groomer: new jobs, cars they moved and reminders, by Email and Phone', async () => {
    show('eyad')
    await screen.findAllByRole('switch')
    expect(rows()).toEqual(['New job for me', 'A car I moved', 'Day-before reminder'])
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Alert', 'Email', 'Phone'])
    expect(sw('New job for me, Email')).toBeTruthy()
    expect(sw('New job for me, Phone')).toBeTruthy()
  })

  it('sales: jobs they asked for, the car being ready, cars they moved and reminders', async () => {
    show('rosie')
    await screen.findAllByRole('switch')
    expect(rows()).toEqual(['A job I asked for is done', 'Car is ready', 'A car I moved', 'Day-before reminder'])
  })

  it('a manager and a general manager also hear about every car moved and flagged jobs', async () => {
    for (const who of ['tracy', 'rj']) {
      show(who)
      await screen.findAllByRole('switch')
      expect(rows()).toEqual(['A job I asked for is done', 'Car is ready', 'A car was moved to a bay', 'Day-before reminder', 'A job is flagged'])
      cleanup()
    }
  })

  it('the admin gets the manager rows, Phone only', async () => {
    show(ADMIN.id)
    await screen.findAllByRole('switch')
    expect(rows()).toEqual(['A job I asked for is done', 'Car is ready', 'A car was moved to a bay', 'Day-before reminder', 'A job is flagged'])
    expect(screen.getAllByRole('columnheader').map((c) => c.textContent)).toEqual(['Alert', 'Phone'])
    expect(screen.queryByRole('switch', { name: /, Email$/ })).toBeNull()
    expect(screen.queryByText(/needs a work email/)).toBeNull()
  })

  it('says phone alerts come from the app, not text messages, with the iPhone steps', async () => {
    show('eyad')
    await screen.findAllByRole('switch')
    expect(screen.getByText(/not text messages\. On an iPhone, add Ottobay to your Home Screen first/)).toBeTruthy()
  })
})

describe('Settings alert switches', () => {
  it('Phone switches are on by default and Email ones off', async () => {
    show('eyad', { profile: { ...PROFILE, workEmail: 'eyad@example.com' } })
    await screen.findAllByRole('switch')
    expect(sw('New job for me, Phone').checked).toBe(true)
    expect(sw('New job for me, Email').checked).toBe(false)
    expect(sw('New job for me, Email').disabled).toBe(false)
  })

  it('Phone switches are disabled with a note while alerts are off on this device', async () => {
    show('eyad', { phone: false })
    await screen.findAllByRole('switch')
    const box = sw('New job for me, Phone')
    expect(box.disabled).toBe(true)
    const note = screen.getByText('Turn on alerts for this device to choose which ones you get.')
    expect(box.getAttribute('aria-describedby')).toBe(note.id)
  })

  it('Email switches are disabled without a work email, with the note', async () => {
    show('tracy')
    await screen.findAllByRole('switch')
    expect(sw('Day-before reminder, Email').disabled).toBe(true)
    expect(sw('A job is flagged, Email').disabled).toBe(true)
    // Everyone adds their own work email on Profile now (Phase 34), a branch manager too.
    expect(screen.getByText('Email needs a work email. Add yours in Profile.')).toBeTruthy()
    cleanup()
    show('rosie')
    await screen.findAllByRole('switch')
    expect(screen.getByText('Email needs a work email. Add yours in Profile.')).toBeTruthy()
  })

  it('a tap saves that switch, says so and tells the open app', async () => {
    const setAlertSetting = vi.fn(async () => ({ ...PROFILE, alerts: { ...DEFAULT_ALERT_SETTINGS, push_new_job: false } }))
    const told = vi.fn()
    window.addEventListener(ALERT_SETTINGS_CHANGED, told)
    show('eyad', { store: { setAlertSetting } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('New job for me, Phone'))
    expect(setAlertSetting).toHaveBeenCalledWith('eyad', 'push_new_job', false, 'groomer')
    expect(await screen.findByText('New job for me: Phone is off.')).toBeTruthy()
    expect(sw('New job for me, Phone').checked).toBe(false)
    expect(told).toHaveBeenCalledOnce()
    window.removeEventListener(ALERT_SETTINGS_CHANGED, told)
  })

  it('a new Email switch saves under its own key', async () => {
    const setAlertSetting = vi.fn(async () => ({ ...PROFILE, workEmail: 'tracy@example.com', alerts: { ...DEFAULT_ALERT_SETTINGS, email_car_moved: true } }))
    show('tracy', { profile: { ...PROFILE, workEmail: 'tracy@example.com' }, store: { setAlertSetting } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('A car was moved to a bay, Email'))
    expect(setAlertSetting).toHaveBeenCalledWith('tracy', 'email_car_moved', true, 'manager')
    expect(await screen.findByText('A car was moved to a bay: Email is on.')).toBeTruthy()
  })

  it('the Car is ready Email switch still uses its own save', async () => {
    const setEmailReadyAlerts = vi.fn(async () => ({ ...PROFILE, workEmail: 'rosie@example.com', emailReadyAlerts: true }))
    show('rosie', { profile: { ...PROFILE, workEmail: 'rosie@example.com' }, store: { setEmailReadyAlerts } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('Car is ready, Email'))
    expect(setEmailReadyAlerts).toHaveBeenCalledWith('rosie', true, 'sales')
    expect(await screen.findByText('Car is ready: Email is on.')).toBeTruthy()
  })

  it('a failed save puts the switch back and says why in plain words', async () => {
    let fail: (e: Error) => void = () => {}
    const setAlertSetting = vi.fn(() => new Promise<MyProfile>((_, reject) => (fail = reject)))
    show('eyad', { store: { setAlertSetting } })
    await screen.findAllByRole('switch')
    await userEvent.setup().click(sw('Day-before reminder, Phone'))
    // It follows the tap straight away, and ignores more taps until the save lands (it keeps focus: aria-disabled).
    const box = sw('Day-before reminder, Phone')
    expect(box.checked).toBe(false)
    expect(box.getAttribute('aria-disabled')).toBe('true')
    expect(box.disabled).toBe(false)
    await userEvent.setup().click(box)
    expect(setAlertSetting).toHaveBeenCalledOnce()
    fail(new Error('This login is turned off. Ask Tracy or RJ.'))
    expect((await screen.findByRole('alert')).textContent).toBe('This login is turned off. Ask Tracy or RJ.')
    await waitFor(() => expect(sw('Day-before reminder, Phone').checked).toBe(true))
    expect(sw('Day-before reminder, Phone').hasAttribute('aria-disabled')).toBe(false)
  })

  it('says it is getting the switches until they arrive, with no empty grid and no "turn on" note', async () => {
    let arrive: (p: MyProfile) => void = () => {}
    const myProfile = vi.fn(() => new Promise<MyProfile>((done) => (arrive = done)))
    show('eyad', { phone: false, store: { myProfile } })
    await waitFor(() => expect(within(screen.getByRole('region', { name: 'Alerts' })).getByText('Getting your switches.')).toBeTruthy())
    // The text can show a beat before the load effect runs; arrive() is only real once the store has been asked.
    await waitFor(() => expect(myProfile).toHaveBeenCalled())
    expect(screen.queryByRole('switch')).toBeNull()
    expect(screen.queryByText(/Turn on alerts for this device/)).toBeNull()
    arrive(PROFILE)
    await screen.findAllByRole('switch')
    expect(screen.queryByText('Getting your switches.')).toBeNull()
    expect(screen.getByText('Turn on alerts for this device to choose which ones you get.')).toBeTruthy()
  })

  it('says the banners always show in the app', async () => {
    show('eyad')
    await screen.findAllByRole('switch')
    expect(screen.getByText(/alerts always show on the board/)).toBeTruthy()
  })
})
