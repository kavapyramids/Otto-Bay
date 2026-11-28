import { act, render } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router'
import type { Auth, Backend } from '../data/backend.ts'
import { createDemoStore } from '../data/demoStore.ts'
import type { DataStore } from '../data/store.ts'
import { AppProvider } from '../state.tsx'

/** Test helper: in-memory storage for the demo store. */
export function memoryStorage() {
  const items = new Map<string, string>()
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  }
}

/** Test helper: one demo store shared by every person, so a test can send as one and read as another. */
export function sharedStore(now: () => Date = () => new Date('2026-11-24T10:00:00'), options: { admin?: boolean } = {}): DataStore {
  return createDemoStore(memoryStorage(), now, options)
}

/**
 * Test helper: renders `ui` signed in as `who`, on `store`, at `path`. `switchTo` signs someone else in on the same
 * screen, as on a shared iPad.
 */
export function renderAs(who: string, store: DataStore, ui: ReactNode, path = '/') {
  let signIn: (id: string | null) => void = () => {}
  const auth = { kind: 'pin', watch: (cb: (id: string | null) => void) => ((signIn = cb), cb(who), () => {}) } as unknown as Auth
  const backend: Backend = { source: 'supabase', store, auth }
  const view = render(
    <AppProvider backend={backend}>
      <MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter>
    </AppProvider>,
  )
  return { ...view, switchTo: (id: string) => act(() => signIn(id)) }
}

/** Test helper: a promise that never settles, for "still loading". */
export const never = <T,>(): Promise<T> => new Promise<T>(() => {})
