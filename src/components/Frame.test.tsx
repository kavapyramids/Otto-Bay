// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes, createMemoryRouter } from 'react-router'
import { RouterProvider } from 'react-router/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'
import { Banner } from './Alerts.tsx'
import Drawer from './Drawer.tsx'
import ErrorScreen from './ErrorScreen.tsx'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('alert banners', () => {
  beforeEach(() => vi.useFakeTimers())

  it('tidy themselves away after 10 seconds, but not while hovered or focused', () => {
    const onDismiss = vi.fn()
    render(<Banner alert={{ id: 'a', text: 'Eyad sent a job', sound: false, notify: true }} onDismiss={onDismiss} />)
    const text = screen.getByText('Eyad sent a job')
    fireEvent.mouseEnter(text.parentElement!)
    act(() => void vi.advanceTimersByTime(30_000))
    expect(onDismiss).not.toHaveBeenCalled()
    fireEvent.mouseLeave(text.parentElement!)
    act(() => void vi.advanceTimersByTime(9_000))
    expect(onDismiss).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1_500))
    expect(onDismiss).toHaveBeenCalledOnce()
  })

  it('stays while the Dismiss button has focus', () => {
    const onDismiss = vi.fn()
    render(<Banner alert={{ id: 'a', text: 'Eyad sent a job', sound: false, notify: true }} onDismiss={onDismiss} />)
    fireEvent.focus(screen.getByRole('button', { name: 'Dismiss alert' }))
    act(() => void vi.advanceTimersByTime(30_000))
    expect(onDismiss).not.toHaveBeenCalled()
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
    const state: AppState = { staff: STAFF, yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
    const auth: Auth = { kind: 'pin', watch: (cb) => (cb('rj'), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, signInWithPassword: async () => 'signed_in', firstTimeStep: async () => {}, changePassword: async () => {}, setPinWithPassword: async () => {}, removeMyPin: async () => {}, resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut }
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
