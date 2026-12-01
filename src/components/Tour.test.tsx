// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Auth, Backend } from '../data/backend.ts'
import { STAFF } from '../data/seed.ts'
import type { AppState, DataStore } from '../data/store.ts'
import { ADMIN } from '../domain/fixtures.ts'
import { replayTour } from '../lib/tours.ts'
import { AppProvider } from '../state.tsx'
import Tour from './Tour.tsx'

function backend(who: string): Backend {
  const state: AppState = { staff: [...STAFF, ADMIN], yards: [], sections: [], slots: [], cars: [], tasks: [], log: [], photos: [] }
  const auth: Auth = { kind: 'pin', watch: (cb) => (cb(who), () => {}), signIn: async () => {}, signInList: async () => [], changePin: async () => {}, forgotPin: async () => 'sent', resetPin: async () => {}, askCode: async () => 'sent', codeSignIn: async () => {}, signOut: async () => {} }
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
afterEach(cleanup)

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
    expect(await screen.findByRole('heading', { name: 'Your status' }, { timeout: 3000 })).toBeTruthy()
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
})
