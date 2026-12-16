// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { StrictMode, useState } from 'react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { replayTour } from '../lib/tours.ts'
import { AppProvider } from '../state.tsx'
import Tour from './Tour.tsx'

function backend(who: string): Backend {
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut: async () => {} }
  return { source: 'supabase', store: { load: async () => state, subscribe: () => () => {} } as unknown as DataStore, auth }
}

const show = (who: string) =>
  render(
    <AppProvider backend={backend(who)}>
      <MemoryRouter>
        <Tour />
      </MemoryRouter>
    </AppProvider>,
  )

beforeEach(() => {
  localStorage.clear()
  HTMLDialogElement.prototype.showModal = function () {
    this.setAttribute('open', '')
  }
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute('open')
    this.dispatchEvent(new Event('close'))
  }
  Element.prototype.scrollIntoView = () => {}
  // The groomer tour's targets that live outside the Now page; Now itself is left out to prove a missing target is skipped.
  document.body.innerHTML = ['tab-my-jobs', 'tab-map', 'search', 'account'].map((id) => `<button data-tour="${id}">x</button>`).join('')
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const tourHeading = (name: string) => screen.findByRole('heading', { name })

describe('the tour', () => {
  it('starts by itself for a groomer, once, and marks it seen', async () => {
    show('eyad')
    expect(await tourHeading('My jobs')).toBeTruthy()
    expect(screen.getByText('Step 1 of 6')).toBeTruthy()
    expect(JSON.parse(localStorage.getItem('gb-tours')!)).toEqual({ eyad: true })
    cleanup()
    show('eyad')
    await act(async () => {})
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull()
  })

  it('stays away for the admin and when switched off', async () => {
    show('karlos')
    await act(async () => {})
    expect(document.querySelector('dialog')).toBeNull()
    cleanup()
    localStorage.setItem('gb-tour-off', '1')
    show('eyad')
    await act(async () => {})
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('replays on request even when seen, and Skip closes it', async () => {
    localStorage.setItem('gb-tours', JSON.stringify({ eyad: true }))
    show('eyad')
    await act(async () => {})
    expect(document.querySelector('dialog')).toBeNull()
    act(() => replayTour())
    expect(await tourHeading('My jobs')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('skips a step whose button is missing, and ends with Done', async () => {
    show('eyad')
    await tourHeading('My jobs')
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Step 2 (Now) has no button on this page, so it waits a moment and moves on to step 3.
    expect(await screen.findByRole('heading', { name: 'Your status' }, { timeout: 6000 })).toBeTruthy()
    for (const next of ['Map', 'Find a rego', 'Your profile']) {
      fireEvent.click(screen.getByRole('button', { name: 'Next' }))
      expect(await tourHeading(next)).toBeTruthy()
    }
    expect(screen.queryByRole('button', { name: 'Skip' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('closes when the dialog closes itself (Escape)', async () => {
    show('eyad')
    await tourHeading('My jobs')
    act(() => void document.querySelector('dialog')!.dispatchEvent(new Event('close')))
    expect(document.querySelector('dialog')).toBeNull()
  })

  it('under StrictMode opens once, and is marked seen only after a step shows', async () => {
    document.body.innerHTML = ''
    render(
      <StrictMode>
        <AppProvider backend={backend('eyad')}>
          <MemoryRouter>
            <Tour />
          </MemoryRouter>
        </AppProvider>
      </StrictMode>,
    )
    await act(async () => {})
    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    expect(localStorage.getItem('gb-tours')).toBeNull()
    document.body.insertAdjacentHTML('beforeend', '<button data-tour="tab-my-jobs">x</button>')
    expect(await tourHeading('My jobs')).toBeTruthy()
    expect(document.querySelectorAll('dialog')).toHaveLength(1)
    expect(JSON.parse(localStorage.getItem('gb-tours')!)).toEqual({ eyad: true })
  })

  it('closes without marking it seen when no step has a target', async () => {
    document.body.innerHTML = ''
    vi.useFakeTimers()
    show('eyad')
    // Each skipped step starts its wait only after the last one re-rendered, so advance in small acts.
    for (let i = 0; i < 400; i++) await act(async () => void (await vi.advanceTimersByTimeAsync(50)))
    expect(document.querySelector('dialog')).toBeNull()
    expect(localStorage.getItem('gb-tours')).toBeNull()
  })

  it('a parent re-render while a step waits does not restart the wait', async () => {
    let bump = () => {}
    function Parent() {
      const [, set] = useState(0)
      bump = () => set((n) => n + 1)
      return <Tour />
    }
    render(
      <AppProvider backend={backend('eyad')}>
        <MemoryRouter>
          <Parent />
        </MemoryRouter>
      </AppProvider>,
    )
    await tourHeading('My jobs')
    vi.useFakeTimers()
    fireEvent.click(screen.getByRole('button', { name: 'Next' }))
    // Step 2 (Now) goes to another page and has no button: it waits up to 4 seconds, then moves on.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(3000)
    })
    expect(screen.getByText('One moment')).toBeTruthy()
    act(() => bump())
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200)
    })
    expect(screen.getByRole('heading', { name: 'Your status' })).toBeTruthy()
  })

  it('Skip on the "One moment" card closes the tour without marking it seen', async () => {
    document.body.innerHTML = ''
    show('eyad')
    await screen.findByText('One moment')
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }))
    expect(document.querySelector('dialog')).toBeNull()
    expect(localStorage.getItem('gb-tours')).toBeNull()
  })
})
