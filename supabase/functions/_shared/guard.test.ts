import { describe, expect, it } from 'vitest'
import { clientIp, envKey, isNewPin, isSignInPin, keyedHash, PIN_LENGTH, readToken, readWorkEmail, reply, SIGN_IN_PIN_MIN, turnstilePassed, UNKNOWN_IP } from './guard.ts'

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

describe('readWorkEmail', () => {
  it('trims and lower-cases, as staff_emails stores it', () => {
    expect(readWorkEmail('  Rosie@Example.CO.NZ ')).toBe('rosie@example.co.nz')
  })

  it('null for anything that cannot be a work email', () => {
    for (const bad of ['', '   ', 'rosie', 'rosie@', 'ro sie@b.nz', 'a@b', `${'x'.repeat(250)}@b.nz`, 42, null, undefined, {}])
      expect(readWorkEmail(bad), String(bad)).toBeNull()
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
    expect(await turnstilePassed('secret', 'token', yes)).toBe(true)
    expect(sent?.get('response')).toBe('token')
  })

  it('never sends remoteip: an IPv6 caller is keyed by a /64 range, which is not an address', async () => {
    let sent: URLSearchParams | undefined
    const yes = (async (_url: unknown, init?: RequestInit) => {
      sent = init?.body as URLSearchParams
      return new Response(JSON.stringify({ success: true }))
    }) as unknown as typeof fetch
    expect(clientIp(new Headers({ 'x-forwarded-for': '2001:db8:0:1::5' }))).toBe('2001:db8:0:1::/64')
    expect(await turnstilePassed('secret', 'token', yes)).toBe(true)
    expect([...(sent?.keys() ?? [])].sort()).toEqual(['response', 'secret'])
  })

  it('fails without a secret or token, on a no, a replayed token, an error or a strange reply', async () => {
    const yes = answer(200, { success: true })
    expect(await turnstilePassed('', 'token', yes)).toBe(false)
    expect(await turnstilePassed('secret', null, yes)).toBe(false)
    expect(await turnstilePassed('secret', 'token', answer(200, { success: false, 'error-codes': ['timeout-or-duplicate'] }))).toBe(false)
    expect(await turnstilePassed('secret', 'token', answer(500, { success: true }))).toBe(false)
    expect(await turnstilePassed('secret', 'token', answer(200, { success: 'true' }))).toBe(false)
    const down = (async () => {
      throw new Error('network down')
    }) as unknown as typeof fetch
    expect(await turnstilePassed('secret', 'token', down)).toBe(false)
  })
})

describe('clientIp and keyedHash', () => {
  const ipOf = (xff: string) => clientIp(new Headers({ 'x-forwarded-for': xff }))

  it('takes the right-most public hop, never an address the caller put first', () => {
    expect(ipOf('203.0.113.9')).toBe('203.0.113.9')
    expect(ipOf('198.51.100.1, 203.0.113.9')).toBe('203.0.113.9')
    expect(ipOf('203.0.113.009')).toBe('203.0.113.9')
  })

  it('a forged left-most entry is never used while a real caller is to its right', () => {
    expect(ipOf('8.8.8.8, 203.0.113.9')).toBe('203.0.113.9')
    expect(ipOf('8.8.8.8, 203.0.113.9, 10.0.0.1, 172.64.1.1')).toBe('203.0.113.9')
    expect(ipOf('spoofed, 203.0.113.9, 10.0.0.1')).toBe('203.0.113.9')
  })

  it('skips each kind of hop that is never the caller', () => {
    const skipped: Record<string, string[]> = {
      private: ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1'],
      loopback: ['127.0.0.1', '::1'],
      'link-local': ['169.254.10.10', 'fe80::1', 'febf::1'],
      'carrier-grade NAT': ['100.64.0.1', '100.127.255.255'],
      'unique-local IPv6': ['fc00::1', 'fd12:3456::1'],
      'IPv4-mapped private': ['::ffff:10.0.0.1'],
      Cloudflare: ['173.245.48.1', '104.16.0.1', '104.27.255.255', '172.64.0.1', '162.159.1.1', '131.0.72.1', '2606:4700::1', '2a06:98c7::1', '2400:cb00:1::1'],
    }
    for (const [kind, hops] of Object.entries(skipped))
      for (const hop of hops) {
        expect(ipOf(`203.0.113.9, ${hop}`), `${kind} ${hop}`).toBe('203.0.113.9')
        expect(ipOf(hop), `${kind} ${hop} alone`).toBe(UNKNOWN_IP)
      }
  })

  it('keeps public addresses just outside the skipped ranges', () => {
    for (const hop of ['172.32.0.1', '100.128.0.1', '11.0.0.1', '104.28.0.1', '172.72.0.1', '2606:4701::1', '2a06:98c8::1'])
      expect(ipOf(`203.0.113.9, ${hop}`), hop).toBe(hop.includes(':') ? `${hop.split('::')[0]}:0:0::/64` : hop)
  })

  it('groups IPv6 addresses by their /64, so changing the last half gives no fresh bucket', () => {
    const net = (ip: string) => clientIp(new Headers({ 'x-forwarded-for': ip }))
    expect(net('2001:DB8:0:1::1')).toBe('2001:db8:0:1::/64')
    expect(net('2001:db8:0:1:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1::/64')
    expect(net('2001:0db8:0000:0001:ffff:0:0:2')).toBe('2001:db8:0:1::/64')
    expect(net('2001:db8:0:2::1')).toBe('2001:db8:0:2::/64')
    expect(net('2001:db8::1')).toBe('2001:db8:0:0::/64')
    expect(net('::ffff:203.0.113.9')).toBe('203.0.113.9')
  })

  it('puts a missing or unreadable address in one shared bucket', () => {
    expect(clientIp(new Headers())).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9, not-an-ip' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9,' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9, garbage, 10.0.0.1' }))).toBe(UNKNOWN_IP)
    for (const bad of ['256.1.1.1', '1.2.3', '2001:db8::1::2', '2001:db8:0:1:2:3:4:5:6', '1:2:3:4:5:6:7:8::', 'fe80::1%eth0', 'gggg::1'])
      expect(clientIp(new Headers({ 'x-forwarded-for': bad })), bad).toBe(UNKNOWN_IP)
  })

  it('the unknown bucket never collides with a real address', () => {
    expect(UNKNOWN_IP).not.toMatch(/^[0-9a-f.:]+$/i)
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

describe('reply', () => {
  it('is JSON that is never cached, open to any origin', async () => {
    const res = reply(400, { code: 'x' })
    expect(res.status).toBe(400)
    expect(res.headers.get('cache-control')).toBe('no-store')
    expect(res.headers.get('access-control-allow-origin')).toBe('*')
    expect(await res.json()).toEqual({ code: 'x' })
  })
})
