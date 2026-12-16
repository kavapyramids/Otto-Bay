// @vitest-environment happy-dom
import { cleanup, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderApp } from './routeTestKit.tsx'

beforeEach(() => {
  sessionStorage.clear()
  window.HTMLElement.prototype.scrollIntoView = () => {}
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width'), addEventListener: () => {}, removeEventListener: () => {} }))
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('old addresses (signed in)', () => {
  it('/pin goes to Profile at Change PIN', async () => {
    const app = renderApp('/pin', 'rosie')
    await waitFor(() => expect(app.where()).toBe('/profile#change-pin'))
  })

  it('/feedback goes to Profile > Feedback', async () => {
    const app = renderApp('/feedback', 'rosie')
    await waitFor(() => expect(app.where()).toBe('/profile/feedback'))
  })

  it('an unknown address under /profile goes to the start, and on to the person\'s home', async () => {
    const app = renderApp('/profile/x', 'rosie')
    await waitFor(() => expect(app.where()).toBe('/office'))
  })
})

describe('the Forgot PIN page address', () => {
  it('is case-sensitive: /Reset-Pin is just an unknown address, so it is never open signed out', async () => {
    const app = renderApp('/Reset-Pin#abc')
    await screen.findByRole('heading', { name: /Who's using Ottobay/ })
    expect(app.where()).toBe('/')
  })
})

describe('the Office address', () => {
  it('sends a groomer to My jobs, and leaves it open for the office roles', async () => {
    const groomer = renderApp('/office', 'eyad')
    await waitFor(() => expect(groomer.where()).toBe('/groomer'))
    cleanup()
    const office = renderApp('/office', 'rosie')
    await waitFor(() => expect(office.where()).toBe('/office'))
  })

  it('/cars is open to a groomer and to the office', async () => {
    const groomer = renderApp('/cars', 'eyad')
    await screen.findByRole('searchbox', { name: 'Search cars' })
    expect(groomer.where()).toBe('/cars')
    cleanup()
    const office = renderApp('/cars', 'rosie')
    await screen.findByRole('searchbox', { name: 'Search cars' })
    expect(office.where()).toBe('/cars')
  })
})

describe('after a sign-in', () => {
  const pick = async (name: string) => userEvent.setup().click(await screen.findByRole('button', { name: new RegExp(`^${name}`) }))

  it('goes to the address the person asked for while signed out', async () => {
    const app = renderApp('/yards?car=GBA303')
    await pick('Rosie')
    await waitFor(() => expect(app.where()).toBe('/yards?car=GBA303'))
  })

  it('ignores an unsafe address and goes to the role home', async () => {
    const app = renderApp({ pathname: '/', state: { from: '//evil.example' } })
    await pick('Rosie')
    await waitFor(() => expect(app.where()).toBe('/office'))
  })

  it('with no address goes to the role home (groomers to My jobs, the rest to Office)', async () => {
    const app = renderApp('/')
    await pick('Eyad')
    await waitFor(() => expect(app.where()).toBe('/groomer'))
    cleanup()
    const other = renderApp('/')
    await pick('Rosie')
    await waitFor(() => expect(other.where()).toBe('/office'))
  })

  it('a person who signed out is not sent back to the last page, even for the next person', async () => {
    const app = renderApp('/profile/about', 'rosie')
    await screen.findByRole('button', { name: /^Rosie/ })
    await app.signOut()
    await screen.findByRole('heading', { name: /Who's using Ottobay/ })
    expect(sessionStorage.getItem('gb-session-ended')).not.toBeNull()
    await pick('Rosie')
    await waitFor(() => expect(app.where()).toBe('/office'))
    await waitFor(() => expect(sessionStorage.getItem('gb-session-ended')).toBeNull())
  })

  it('records no address while a session has ended on this screen (a reload of a shared tablet), and the next sign-in clears that', async () => {
    sessionStorage.setItem('gb-session-ended', '1')
    const app = renderApp('/yards?car=GBA303')
    await pick('Rosie')
    await waitFor(() => expect(app.where()).toBe('/office'))
    await waitFor(() => expect(sessionStorage.getItem('gb-session-ended')).toBeNull())
  })
})
