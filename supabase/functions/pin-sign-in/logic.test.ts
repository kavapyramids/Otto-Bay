import { describe, expect, it } from 'vitest'
import { clientIp, envKey, isNewPin, isSignInPin, keyedHash, PIN_LENGTH, readSignIn, readToken, refusalFor, SIGN_IN_PIN_MIN, TOO_MANY, turnstilePassed, UNKNOWN_IP, WRONG } from './logic.ts'

describe('PIN shapes (one place for the app and the functions)', () => {
  it('every new, reset or changed PIN is exactly 8 numbers', () => {
    expect(PIN_LENGTH).toBe(8)
    expect(isNewPin('12345678')).toBe(true)
    expect(isNewPin('00000000')).toBe(true)
    for (const pin of ['123456', '1234567', '123456789', '1234567a', ' 12345678', '１２３４５６７８', 12345678, null]) expect(isNewPin(pin)).toBe(false)
  })

  it('sign-in takes 6 to 8 numbers during the changeover', () => {
    expect(SIGN_IN_PIN_MIN).toBe(6)
    for (const pin of ['123456', '1234567', '12345678']) expect(isSignInPin(pin)).toBe(true)
    for (const pin of ['12345', '123456789', '12345a', '', undefined]) expect(isSignInPin(pin)).toBe(false)
  })
})

describe('readSignIn', () => {
  it('PIN only when no email is given', () => {
    expect(readSignIn({ pin: '12345678' })).toEqual({ pin: '12345678', email: null })
    expect(readSignIn({ pin: '123456', email: null })).toEqual({ pin: '123456', email: null })
  })

  it('trims and lower-cases the work email, as staff_emails stores it', () => {
    expect(readSignIn({ pin: '12345678', email: '  Rosie@Example.CO.NZ ' })).toEqual({ pin: '12345678', email: 'rosie@example.co.nz' })
  })

  it('the 6-to-8 rule applies with an email too', () => {
    expect(readSignIn({ pin: '123456', email: 'a@b.nz' })).toEqual({ pin: '123456', email: 'a@b.nz' })
    expect(readSignIn({ pin: '12345', email: 'a@b.nz' })).toBe('wrong')
  })

  it('a PIN or email that cannot be anyone\'s gets the same answer as a wrong PIN', () => {
    expect(readSignIn(null)).toBe('wrong')
    expect(readSignIn({})).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: '' })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: 'rosie' })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: 42 })).toBe('wrong')
    expect(readSignIn({ pin: '12345678', email: `${'x'.repeat(250)}@b.nz` })).toBe('wrong')
  })
})

describe('refusalFor', () => {
  it('every failure the database reports as wrong (unknown email, no email, turned off, wrong PIN) is one reply', () => {
    // The database gives these all the same outcome; this is the one reply for it, the same as a malformed request.
    expect(refusalFor('wrong')).toEqual({ status: 400, code: 'invalid_credentials' })
    expect(WRONG).toBe(refusalFor('wrong'))
  })

  it('a PIN two logins share gets exactly the wrong-PIN reply, so a guesser learns nothing', () => {
    expect(refusalFor('shared')).toEqual(refusalFor('wrong'))
  })

  it('only the rate limit has its own reply', () => {
    expect(refusalFor('too_many')).toEqual({ status: 429, code: 'over_request_rate_limit' })
    expect(TOO_MANY).not.toEqual(WRONG)
  })
})

describe('readToken', () => {
  it('takes a token of up to 2048 characters', () => {
    expect(readToken('abc')).toBe('abc')
    expect(readToken('')).toBeNull()
    expect(readToken('x'.repeat(2049))).toBeNull()
    expect(readToken(undefined)).toBeNull()
  })
})

describe('turnstilePassed', () => {
  const answer = (status: number, body: unknown) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

  it('passes only on a clear yes from Cloudflare', async () => {
    let sent: URLSearchParams | undefined
    const yes = (async (_url: unknown, init?: RequestInit) => {
      sent = init?.body as URLSearchParams
      return new Response(JSON.stringify({ success: true }))
    }) as unknown as typeof fetch
    expect(await turnstilePassed('secret', 'token', '203.0.113.9', yes)).toBe(true)
    expect(sent?.get('response')).toBe('token')
    expect(sent?.get('remoteip')).toBe('203.0.113.9')
  })

  it('fails without a secret or token, on a no, a replayed token, an error or a strange reply', async () => {
    const yes = answer(200, { success: true })
    expect(await turnstilePassed('', 'token', '', yes)).toBe(false)
    expect(await turnstilePassed('secret', null, '', yes)).toBe(false)
    expect(await turnstilePassed('secret', 'token', '', answer(200, { success: false, 'error-codes': ['timeout-or-duplicate'] }))).toBe(false)
    expect(await turnstilePassed('secret', 'token', '', answer(500, { success: true }))).toBe(false)
    expect(await turnstilePassed('secret', 'token', '', answer(200, { success: 'true' }))).toBe(false)
    const down = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch
    expect(await turnstilePassed('secret', 'token', '', down)).toBe(false)
  })
})

describe('clientIp and keyedHash', () => {
  it("takes the last X-Forwarded-For hop (the gateway's), never an address the caller put first", () => {
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(new Headers({ 'x-forwarded-for': '198.51.100.1, 203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(new Headers({ 'x-forwarded-for': 'spoofed,203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(new Headers({ 'x-forwarded-for': '2001:DB8::1' }))).toBe('2001:db8::1')
  })

  it('puts a missing or unreadable address in one shared bucket', () => {
    expect(clientIp(new Headers())).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9, not-an-ip' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9,' }))).toBe(UNKNOWN_IP)
  })

  it('hashes with a key: the same value and key match, another key does not, and the value is not in it', async () => {
    const a = await keyedHash('ip:203.0.113.9', 'key-one')
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await keyedHash('ip:203.0.113.9', 'key-one')).toBe(a)
    expect(await keyedHash('ip:203.0.113.9', 'key-two')).not.toBe(a)
    expect(a).not.toContain('203')
  })
})

describe('envKey', () => {
  it('reads a key from its own setting, or the default of the JSON list', () => {
    const env = (vars: Record<string, string>) => (n: string) => vars[n]
    expect(envKey(env({ ONE: 'k1' }), 'ONE', 'LIST')).toBe('k1')
    expect(envKey(env({ LIST: '{"default":"k2"}' }), 'ONE', 'LIST')).toBe('k2')
    expect(envKey(env({ LIST: 'not json' }), 'ONE', 'LIST')).toBeUndefined()
  })
})
