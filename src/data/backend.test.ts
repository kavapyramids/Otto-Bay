import { describe, expect, it } from 'vitest'
import { TOO_MANY_TRIES, USE_EMAIL, WRONG_PIN, demoAdmin, loginEmail, pickDataSource, signInError } from './backend.ts'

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

  it('in a production build, missing settings stop the app instead of showing the demo; an asked-for demo still works', () => {
    expect(() => pickDataSource({ PROD: true })).toThrow(/missing its Supabase settings/)
    expect(pickDataSource({ ...keys, PROD: true })).toBe('supabase')
    expect(pickDataSource({ PROD: true, VITE_DATA_SOURCE: 'demo' })).toBe('demo')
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

describe('signInError', () => {
  it('turns Supabase refusals into plain words', () => {
    expect(signInError({ code: 'invalid_credentials', message: 'Invalid login credentials' })).toBe(WRONG_PIN)
    expect(signInError({ code: 'over_request_rate_limit', message: 'Request rate limit reached' })).toBe(TOO_MANY_TRIES)
    expect(signInError({ status: 429, message: 'Too many requests' })).toBe(TOO_MANY_TRIES)
    expect(signInError({ code: 'user_banned', message: 'User is banned' })).toMatch(/turned off/)
    expect(signInError({ code: 'captcha_failed', message: 'captcha protection: request disallowed' })).toMatch(/robot check/)
    expect(signInError({ code: 'pin_only_closed', status: 403, message: 'x' })).toBe(USE_EMAIL)
  })

  it('passes anything else through', () => {
    expect(signInError({ message: 'Network down' })).toBe('Network down')
  })
})

describe('demoAdmin (?admin, Phase 13)', () => {
  it('adds the demo admin only when asked for, and never in a production build', () => {
    expect(demoAdmin({}, '?admin')).toBe(true)
    expect(demoAdmin({}, '')).toBe(false)
    expect(demoAdmin({ PROD: true }, '?admin')).toBe(false)
  })
})
