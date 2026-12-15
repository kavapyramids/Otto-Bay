// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation, useRoutes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../../data/backend.ts'
import { STAFF } from '../../data/seed.ts'
import { ADMIN } from '../../domain/fixtures.ts'
import { DEFAULT_ALERT_SETTINGS } from '../../../supabase/functions/_shared/alertRules.ts'
import type { AppState, DataStore } from '../../data/store.ts'
import { AppProvider } from '../../state.tsx'
import { profileRoute } from './routes.tsx'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

beforeEach(() => {
  window.HTMLElement.prototype.scrollIntoView = () => {}
})

type Kind = 'pin' | 'pick'

type Overrides = Partial<DataStore>

function backend(who: string, kind: Kind, overrides: Overrides = {}): Backend {
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth = { kind, watch: (cb: (id: string | null) => void) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signOut: async () => {} } as unknown as Auth
  const store = { load: async () => state, subscribe: () => () => {}, myProfile: async () => ({ workEmail: null, emailReadyAlerts: false, alerts: DEFAULT_ALERT_SETTINGS }), mySignInWays: async () => ({ hasPassword: true, hasPin: false }), canReadFeedback: async () => false, myFeedback: async () => [], ...overrides } as unknown as DataStore
  return { source: 'supabase', store, auth }
}

function Where() {
  const { pathname, hash } = useLocation()
  return <p data-testid="where">{pathname + hash}</p>
}

function Routes() {
  return useRoutes([profileRoute])
}

/** Renders the Profile pages at `path`, as `who`, on a laptop-wide or phone-wide screen. */
function show(who: string, path = '/profile', size: 'wide' | 'phone' = 'wide', kind: Kind = 'pin', overrides: Overrides = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width') ? size === 'wide' : false, addEventListener: () => {}, removeEventListener: () => {} }))
  return render(
    <AppProvider backend={backend(who, kind, overrides)}>
      <MemoryRouter initialEntries={[path]}>
        <Routes />
        <Where />
      </MemoryRouter>
    </AppProvider>,
  )
}

const where = () => screen.getByTestId('where').textContent

describe('Profile for the admin', () => {
  it('has no work email, says who manages the login, and keeps Change PIN', async () => {
    show('karlos')
    expect(await screen.findByText('This login is managed by KP Enterprise. Change your PIN below.')).toBeTruthy()
    expect(screen.getByText('Admin (KP)')).toBeTruthy()
    expect(screen.queryByText('Work email')).toBeNull()
    expect(screen.queryByText(/Ask Tracy or RJ/)).toBeNull()
    expect(screen.getByRole('heading', { name: 'Change PIN' })).toBeTruthy()
  })

  it('has the alerts grid with no Email column, and no tutorial on Settings', async () => {
    show('karlos', '/profile/settings')
    await screen.findByRole('heading', { name: 'Appearance' })
    expect(screen.getByRole('heading', { name: 'Alerts' })).toBeTruthy()
    await screen.findAllByRole('switch')
    expect(screen.queryByRole('columnheader', { name: 'Email' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show me around again' })).toBeNull()
  })
})

describe('Profile work email note', () => {
  it('a branch manager is told to ask RJ', async () => {
    show('tracy')
    expect((await screen.findAllByText(/No work email yet/))[0].textContent).toBe('No work email yet. Ask RJ.')
  })

  it('everyone else can ask Tracy or RJ', async () => {
    show('rosie')
    expect((await screen.findAllByText(/No work email yet/))[0].textContent).toBe('No work email yet. Ask Tracy or RJ.')
  })

  it('a demo (pick a person) sign-in keeps the password and PIN cards, for people made in the demo', async () => {
    show('rosie', '/profile', 'wide', 'pick')
    await screen.findAllByText(/No work email yet/)
    expect(await screen.findByRole('heading', { name: 'Change password' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Set a PIN' })).toBeTruthy()
  })
})

describe('Profile passwords and PINs (Phase 27)', () => {
  it('Set a PIN when there is none, Change PIN when there is, both with the password', async () => {
    show('rosie')
    expect(await screen.findByRole('heading', { name: 'Set a PIN' })).toBeTruthy()
    expect(screen.getByText('Add a PIN for quicker sign-in.')).toBeTruthy()
    expect(screen.getByLabelText('Your password')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Set PIN' })).toBeTruthy()
    cleanup()
    show('rosie', '/profile', 'wide', 'pin', { mySignInWays: async () => ({ hasPassword: true, hasPin: true }) })
    expect(await screen.findByRole('heading', { name: 'Change PIN' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Change PIN' })).toBeTruthy()
  })

  it('with no password of their own yet, both cards say to ask for a first-time password', async () => {
    show('rosie', '/profile', 'wide', 'pin', { mySignInWays: async () => ({ hasPassword: false, hasPin: false }) })
    expect(await screen.findAllByText('You have no password of your own yet. Ask Tracy or RJ for a first-time password.')).toHaveLength(2)
    expect(screen.queryByLabelText('Your password now')).toBeNull()
  })

  it("the admin has no password card, only the old Change PIN", async () => {
    show('karlos')
    await screen.findByRole('heading', { name: 'Change PIN' })
    expect(screen.queryByRole('heading', { name: 'Change password' })).toBeNull()
    expect(screen.getByLabelText('Your PIN now')).toBeTruthy()
  })
})

describe('Settings', () => {
  it('shows the alerts grid, appearance and a tutorial card; the button starts the tour', async () => {
    const heard = vi.fn()
    window.addEventListener('gb-tour', heard)
    show('eyad', '/profile/settings')
    expect(await screen.findByRole('heading', { name: 'Alerts' })).toBeTruthy()
    expect(await screen.findByRole('columnheader', { name: 'Email' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Appearance' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Tutorial' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Show me around again' }))
    window.removeEventListener('gb-tour', heard)
    expect(heard).toHaveBeenCalledOnce()
  })

  it('the Car is ready Email switch is off and disabled without a work email', async () => {
    show('rosie', '/profile/settings')
    const box = await screen.findByRole('switch', { name: 'Car is ready, Email' })
    expect((box as HTMLInputElement).checked).toBe(false)
    expect(box.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('Email needs a work email. Ask Tracy or RJ to add yours.')).toBeTruthy()
  })
})

describe('Settings when your details will not load', () => {
  it('shows the error line with Try again instead of the switches', async () => {
    show('rosie', '/profile/settings', 'wide', 'pin', { myProfile: () => Promise.reject(new Error('offline')) })
    expect((await screen.findByRole('alert')).textContent).toMatch(/^Couldn't load your details\./)
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    expect(screen.queryByRole('switch')).toBeNull()
  })
})

describe('About', () => {
  it('says what the app is, its major.minor version and who made it', async () => {
    show('rosie', '/profile/about')
    expect(await screen.findByText(/^Ottobay is a job board/)).toBeTruthy()
    expect(screen.getByText(/^Version \d+\.\d+$/)).toBeTruthy()
    expect(screen.getByText('Made by KP Enterprise')).toBeTruthy()
    expect(screen.getByText('Need help? Ask Tracy or RJ.')).toBeTruthy()
    expect(document.body.textContent).not.toMatch(/Groomers Bay|Miles/)
  })

  it('the help line is for groomers and sales only, not for managers, general managers or the admin', async () => {
    show('eyad', '/profile/about')
    expect(await screen.findByText('Need help? Ask Tracy or RJ.')).toBeTruthy()
    cleanup()
    for (const who of ['tracy', 'rj', 'karlos']) {
      show(who, '/profile/about')
      await screen.findByText(/^Version/)
      expect(screen.queryByText(/Need help/), who).toBeNull()
      cleanup()
    }
  })
})

describe('the laptop nav', () => {
  it('lists the four pages, marks the current one, and sets Sign out apart', async () => {
    show('rosie', '/profile/settings')
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Profile', 'Settings', 'Feedback', 'About'])
    expect(within(nav).getByRole('link', { name: 'Settings' }).getAttribute('aria-current')).toBe('page')
    expect(within(nav).getByRole('link', { name: 'Profile' }).getAttribute('aria-current')).toBeNull()
    expect(within(nav).queryByRole('button')).toBeNull()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy()
  })

  it('the page title is the page name on every page, with or without a trailing slash', async () => {
    for (const [path, title] of [['/profile/feedback', 'Feedback'], ['/profile/about/', 'About'], ['/profile/', 'Profile']]) {
      show('rosie', path)
      expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(title)
      cleanup()
    }
  })

  it('Profile is current on /profile, and /profile/you goes back to /profile', async () => {
    show('rosie', '/profile/you')
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    await waitFor(() => expect(where()).toBe('/profile'))
    expect(within(nav).getByRole('link', { name: 'Profile' }).getAttribute('aria-current')).toBe('page')
  })

  it('says Switch person for a demo sign-in', async () => {
    show('rosie', '/profile', 'wide', 'pick')
    expect(await screen.findByRole('button', { name: 'Switch person' })).toBeTruthy()
  })
})

describe('moving between Profile pages', () => {
  it('puts focus on the new page title and scrolls to the top, but not on the first draw or a #section link', async () => {
    const scrolled = vi.fn()
    vi.stubGlobal('scrollTo', scrolled)
    show('rosie', '/profile')
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    expect(document.activeElement).toBe(document.body)
    await userEvent.setup().click(within(nav).getByRole('link', { name: 'Settings' }))
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Settings' })))
    expect(scrolled).toHaveBeenCalledWith(0, 0)
    cleanup()
    scrolled.mockClear()
    show('rosie', '/profile#my-feedback')
    await screen.findByRole('heading', { name: 'My feedback' })
    expect(document.activeElement).toBe(document.body)
    expect(scrolled).not.toHaveBeenCalled()
  })
})

describe('the unseen-reply count', () => {
  it('is loaded once for the whole Profile area on each page change, not once per piece', async () => {
    const myFeedback = vi.fn(async () => [])
    show('rosie', '/profile', 'wide', 'pin', { myFeedback })
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    await waitFor(() => expect(myFeedback).toHaveBeenCalled())
    const before = myFeedback.mock.calls.length
    await userEvent.setup().click(within(nav).getByRole('link', { name: 'Settings' }))
    await screen.findByRole('heading', { name: 'Appearance' })
    await waitFor(() => expect(myFeedback.mock.calls.length).toBe(before + 1))
  })
})

describe('Feedback inbox on Profile', () => {
  const reader = { canReadFeedback: async () => true }

  it('is a row in the laptop nav and the phone list only for someone who reads feedback', async () => {
    show('karlos', '/profile', 'wide', 'pin', reader)
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    expect((await within(nav).findByRole('link', { name: 'Feedback inbox' })).getAttribute('href')).toBe('/feedback/inbox')
    cleanup()
    show('karlos', '/profile', 'phone', 'pin', reader)
    const phone = await screen.findByRole('navigation', { name: 'Profile' })
    expect((await within(phone).findByRole('link', { name: /Feedback inbox/ })).getAttribute('href')).toBe('/feedback/inbox')
  })

  it('is not there for anyone else', async () => {
    show('rosie')
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    await within(nav).findByRole('link', { name: 'About' })
    expect(within(nav).queryByRole('link', { name: 'Feedback inbox' })).toBeNull()
  })
})

describe('the phone list', () => {
  it('/profile is a list of four big rows with Sign out under it, and no page content', async () => {
    show('jean', '/profile', 'phone')
    const nav = await screen.findByRole('navigation', { name: 'Profile' })
    const rows = within(nav).getAllByRole('link')
    expect(rows.map((r) => r.getAttribute('href'))).toEqual(['/profile/you', '/profile/settings', '/profile/feedback', '/profile/about'])
    expect(rows.every((r) => r.className.includes('min-h-16'))).toBe(true)
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.queryByRole('heading', { name: 'Change PIN' })).toBeNull()
  })

  it('a page has a Profile back link and its own title, and no list', async () => {
    show('jean', '/profile/settings', 'phone')
    expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Profile' }).getAttribute('href')).toBe('/profile')
    expect(screen.queryByRole('navigation', { name: 'Profile' })).toBeNull()
  })
})

describe('old Profile links', () => {
  it('#my-feedback goes to Feedback', async () => {
    show('rosie', '/profile#my-feedback')
    await screen.findByRole('heading', { name: 'My feedback' })
    expect(where()).toBe('/profile/feedback#my-feedback')
  })

  it('#alerts, #appearance and #tour go to Settings', async () => {
    for (const id of ['alerts', 'appearance', 'tour']) {
      show('rosie', `/profile#${id}`)
      await screen.findByRole('heading', { name: 'Appearance' })
      expect(where()).toBe(`/profile/settings#${id}`)
      cleanup()
    }
  })

  it('#change-pin stays on Profile on a laptop and goes to the Profile page on a phone', async () => {
    show('rosie', '/profile#change-pin')
    expect(await screen.findByRole('heading', { name: 'Set a PIN' })).toBeTruthy()
    expect(where()).toBe('/profile#change-pin')
    cleanup()
    show('rosie', '/profile#change-pin', 'phone')
    expect(await screen.findByRole('heading', { name: 'Set a PIN' })).toBeTruthy()
    expect(where()).toBe('/profile/you#change-pin')
  })
})
