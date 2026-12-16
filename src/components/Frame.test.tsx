// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useState } from 'react'
import { MemoryRouter, Route, Routes, createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import { AlertQueue, Banner } from './Alerts.tsx'
import Drawer from './Drawer.tsx'
import ErrorScreen from './ErrorScreen.tsx'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('alert banners', () => {
  beforeEach(() => vi.useFakeTimers())
  const alert = (id: string, text: string) => ({ id, text, sound: false, notify: true })

  it('tidy themselves away after 5 seconds, pausing while hovered and carrying on from where they were', () => {
    const onDismiss = vi.fn()
    render(<Banner alert={alert('a', 'Eyad sent a job')} onDismiss={onDismiss} />)
    const banner = screen.getByText('Eyad sent a job').parentElement!
    act(() => void vi.advanceTimersByTime(2_000))
    fireEvent.mouseEnter(banner)
    act(() => void vi.advanceTimersByTime(30_000))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.mouseLeave(banner)
    act(() => void vi.advanceTimersByTime(2_900))
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(200))
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('stays while the Dismiss button has focus or a finger is on it', () => {
    const onDismiss = vi.fn()
    render(<Banner alert={alert('a', 'Eyad sent a job')} onDismiss={onDismiss} />)
    const button = screen.getByRole('button', { name: 'Dismiss alert' })
    fireEvent.focus(button)
    act(() => void vi.advanceTimersByTime(30_000))
    fireEvent.blur(button)
    fireEvent.touchStart(button)
    act(() => void vi.advanceTimersByTime(30_000))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.touchEnd(button)
    act(() => void vi.advanceTimersByTime(5_000))
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('shows one at a time, the newest on top with the edge of those waiting behind, then the next with its own 5 seconds', () => {
    function Queue() {
      const [alerts, setAlerts] = useState([alert('a', 'Eyad is on GBB616'), alert('b', 'Eyad finished GBB616')])
      return <AlertQueue alerts={alerts} onDismiss={(id) => setAlerts((old) => old.filter((x) => x.id !== id))} />
    }
    render(<Queue />)
    const live = document.querySelector('[aria-live="polite"]')!
    expect(live.textContent).toContain('Eyad finished GBB616')
    expect(live.querySelector('[data-waiting]')?.getAttribute('data-waiting')).toBe('1')
    expect(screen.queryByText('Eyad is on GBB616')).toBeNull()
    expect(screen.getAllByRole('button', { name: 'Dismiss alert' })).toHaveLength(1)

    act(() => void vi.advanceTimersByTime(5_000))
    expect(screen.queryByText('Eyad finished GBB616')).toBeNull()
    expect(screen.getByText('Eyad is on GBB616')).toBeTruthy()
    expect(live.querySelector('[data-waiting]')).toBeNull()
    act(() => void vi.advanceTimersByTime(4_900))
    expect(screen.getByText('Eyad is on GBB616')).toBeTruthy()
    act(() => void vi.advanceTimersByTime(100))
    expect(live.textContent).toBe('')
  })

  it('Dismiss goes at once and brings up the one waiting', () => {
    function Queue() {
      const [alerts, setAlerts] = useState([alert('a', 'First'), alert('b', 'Second')])
      return <AlertQueue alerts={alerts} onDismiss={(id) => setAlerts((old) => old.filter((x) => x.id !== id))} />
    }
    render(<Queue />)
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss alert' }))
    expect(screen.queryByText('Second')).toBeNull()
    expect(screen.getByText('First')).toBeTruthy()
  })
})

describe('the Send a job panel', () => {
  it('closes on a click on the backdrop only when the press started there too', () => {
    HTMLDialogElement.prototype.showModal ??= function () {
      this.setAttribute('open', '')
    }
    const close = vi.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open')
    })
    HTMLDialogElement.prototype.close = close
    render(
      <Drawer labelledBy="h" onClose={() => {}}>
        <h2 id="h">Panel</h2>
      </Drawer>,
    )
    const dialog = document.querySelector('dialog')!
    // A drag that began on the panel and ended on the backdrop.
    fireEvent.mouseDown(screen.getByText('Panel'))
    fireEvent.click(dialog)
    expect(close).not.toHaveBeenCalled()
    fireEvent.mouseDown(dialog)
    fireEvent.click(dialog)
    expect(close).toHaveBeenCalledOnce()
  })
})

describe('the root error screen', () => {
  const backend = (signOut: Auth['signOut']): Backend => {
    const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [], blocks: [], goneCars: [], handovers: [], colours: [] }
    const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, askResetCode: async () => 'sent', resetPassword: async () => {}, emailChangeSend: async () => '', emailChangeConfirm: async () => '', signOut }
    return { source: 'supabase', store: { load: async () => state, subscribe: () => () => {} } as unknown as DataStore, auth }
  }
  function Broken(): never {
    throw new Error('boom')
  }

  it('replaces the default page with what happened, Try again and Sign out', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const signOut = vi.fn(async () => {})
    const router = createMemoryRouter([{ path: '/', Component: Broken, ErrorBoundary: ErrorScreen }])
    render(
      <AppProvider backend={backend(signOut)}>
        <RouterProvider router={router} />
      </AppProvider>,
    )
    expect(await screen.findByRole('heading', { name: 'That page broke' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    await waitFor(() => expect(signOut).toHaveBeenCalled())
  })
})

describe('unknown addresses', () => {
  it('go to the start', async () => {
    const { Navigate } = await import('react-router')
    render(
      <MemoryRouter initialEntries={['/nope/at/all']}>
        <Routes>
          <Route path="/" element={<p>start</p>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('start')).toBeTruthy()
  })
})
