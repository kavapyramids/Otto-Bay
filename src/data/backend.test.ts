import { describe, expect, it } from 'vitest'
import { loginEmail, pickDataSource } from './backend.ts'

const keys = { VITE_SUPABASE_URL: 'https://x.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_x' }

describe('pickDataSource (VITE_DATA_SOURCE)', () => {
  it('defaults to Supabase when its settings are there', () => {
    expect(pickDataSource(keys)).toBe('supabase')
  })

  it('defaults to the demo store when they are not', () => {
    expect(pickDataSource({})).toBe('demo')
  })

  it('demo wins when asked for, even with Supabase settings (the offline fallback)', () => {
    expect(pickDataSource({ ...keys, VITE_DATA_SOURCE: 'demo' })).toBe('demo')
  })

  it('refuses supabase without its settings, and unknown values', () => {
    expect(() => pickDataSource({ VITE_DATA_SOURCE: 'supabase' })).toThrow(/needs VITE_SUPABASE_URL/)
    expect(() => pickDataSource({ ...keys, VITE_DATA_SOURCE: 'firebase' })).toThrow(/Unknown VITE_DATA_SOURCE/)
  })
})

describe('loginEmail', () => {
  it('uses the reserved .test domain so no real email is ever sent', () => {
    expect(loginEmail('rosie')).toBe('rosie@groomersbay.test')
  })
})
