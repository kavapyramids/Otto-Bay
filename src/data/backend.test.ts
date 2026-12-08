import { describe, expect, it, vi } from 'vitest'
import { TOO_MANY_TRIES, USE_EMAIL, WRONG_PIN, apiUrl, demoAdmin, pickDataSource, pinAuth, signInError } from './backend.ts'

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

describe('apiUrl (VITE_SUPABASE_URL=same-origin)', () => {
  const origin = 'http://192.0.2.10:3200'

  it('same-origin means the address the page was opened on', () => {
    expect(apiUrl('same-origin', origin)).toBe(origin)
  })

  it('any other value is returned unchanged', () => {
    expect(apiUrl('https://x.supabase.co', origin)).toBe('https://x.supabase.co')
    expect(apiUrl('http://127.0.0.1:54321', origin)).toBe('http://127.0.0.1:54321')
    expect(apiUrl('Same-Origin', origin)).toBe('Same-Origin')
  })

  it('empty stays empty, so the demo store is still picked exactly as before', () => {
    expect(apiUrl('', origin)).toBe('')
    expect(pickDataSource({ VITE_SUPABASE_URL: apiUrl('', origin), VITE_SUPABASE_PUBLISHABLE_KEY: 'k' })).toBe('demo')
  })

  it('same-origin still counts as a Supabase setting', () => {
    expect(pickDataSource({ VITE_SUPABASE_URL: 'same-origin', VITE_SUPABASE_PUBLISHABLE_KEY: 'k' })).toBe('supabase')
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

describe('codeSignIn (real logins)', () => {
  /** Just the two calls codeSignIn makes, on a stand-in Supabase client. */
  const fakeDb = (data: unknown, otpError: { code?: string; message: string } | null = null) => {
    const invoke = vi.fn(async () => ({ data, error: null }))
    const verifyOtp = vi.fn(async () => ({ data: {}, error: otpError }))
    return { db: { functions: { invoke }, auth: { verifyOtp } } as unknown as Parameters<typeof pinAuth>[0], invoke, verifyOtp }
  }

  it('says sign-in is not working when no token hash comes back', async () => {
    const { db, verifyOtp } = fakeDb({})
    await expect(pinAuth(db).codeSignIn('rosie@example.test', '12345678', 'tok')).rejects.toThrow("Sign-in isn't working right now. Try again soon.")
    expect(verifyOtp).not.toHaveBeenCalled()
  })

  it('swaps the token hash for a session, and shows a verifyOtp failure in plain words', async () => {
    const { db, invoke, verifyOtp } = fakeDb({ token_hash: 'th' }, { code: 'user_banned', message: 'User is banned' })
    await expect(pinAuth(db).codeSignIn('rosie@example.test', '12345678', 'tok')).rejects.toThrow('This login is turned off. Ask Tracy or RJ.')
    expect(invoke).toHaveBeenCalledWith('forgot-pin', { body: { action: 'code_sign_in', email: 'rosie@example.test', code: '12345678', captchaToken: 'tok' } })
    expect(verifyOtp).toHaveBeenCalledWith({ token_hash: 'th', type: 'magiclink' })
  })
})

describe('demoAdmin (?admin, Phase 13)', () => {
  it('adds the demo admin only when asked for, and never in a production build', () => {
    expect(demoAdmin({}, '?admin')).toBe(true)
    expect(demoAdmin({}, '')).toBe(false)
    expect(demoAdmin({ PROD: true }, '?admin')).toBe(false)
    expect(demoAdmin({ PROD: true, VITE_DEMO_ADMIN: 'no' }, '?admin')).toBe(false)
    // Only the end-to-end build sets this flag; without ?admin it still adds nothing.
    expect(demoAdmin({ PROD: true, VITE_DEMO_ADMIN: 'yes' }, '?admin')).toBe(true)
    expect(demoAdmin({ PROD: true, VITE_DEMO_ADMIN: 'yes' }, '')).toBe(false)
    // A stray value is not the flag: only the exact 'yes' counts.
    expect(demoAdmin({ PROD: true, VITE_DEMO_ADMIN: 'true' }, '?admin')).toBe(false)
    expect(demoAdmin({ PROD: true, VITE_DEMO_ADMIN: 'YES' }, '?admin')).toBe(false)
  })
})
