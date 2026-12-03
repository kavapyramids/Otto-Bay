import { describe, expect, it, vi } from 'vitest'
import { clientIp, envKey, isNewPin, isSignInPin, isWeakPin, keyedHash, LEGACY_RAW_PINS, legacyPin, newSetupCode, PEPPER_MIN, PIN_LENGTH, pinMark, pinPassword, readPepper, readSetupCode, readToken, readWorkEmail, reply, SETUP_CODE_ALPHABET, SETUP_CODE_BYTE_LIMIT, SETUP_CODE_LENGTH, setupCodeHash, SIGN_IN_PIN_MIN, turnstilePassed, UNKNOWN_IP, WEAK_PIN } from './guard.ts'

describe('pinPassword (the Auth password made from a PIN)', () => {
  it('is base64url HMAC-SHA-256: RFC 4231 test case 2', async () => {
    // RFC 4231 4.3: key "Jefe", hex 5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843.
    expect(await pinPassword('what do ya want for nothing?', 'Jefe')).toBe('W9zBRr9gdU5qBCQmCJV1x1oAPwidJzmDnexYuWTsOEM')
  })

  it('known answers for made-up PINs (Node: createHmac(sha256, pepper).update(pin).digest(base64url))', async () => {
    const pepper = 'made-up-test-pepper-0123456789abcdef'
    expect(await pinPassword('12345678', pepper)).toBe('P1I8f7r9R-29ZDiH3_fMhTe4CTg9Xotjk3nM7rdB4oM')
    expect(await pinPassword('123456', pepper)).toBe('0IX1VnJ1A_VBdhSOER63R0XFPlBDWCzpfwieZDgdsRU')
  })

  it('is 43 URL-safe characters, never the PIN, and changes with the pepper', async () => {
    const a = await pinPassword('12345678', 'x'.repeat(PEPPER_MIN))
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/)
    expect(a).not.toContain('12345678')
    expect(await pinPassword('12345678', 'y'.repeat(PEPPER_MIN))).not.toBe(a)
  })

  it('marks the login as derived in app_metadata, and short only below PIN_LENGTH', () => {
    expect(pinMark('12345678')).toEqual({ pin_hmac: true, pin_short: false })
    expect(pinMark('123456')).toEqual({ pin_hmac: true, pin_short: true })
    expect(pinMark('1234567')).toEqual({ pin_hmac: true, pin_short: true })
  })
})

describe('readPepper (fail closed)', () => {
  it('returns a long enough secret', () => {
    expect(readPepper('p'.repeat(PEPPER_MIN), 'test')).toBe('p'.repeat(PEPPER_MIN))
  })

  it('trims spaces and a trailing newline, so a secrets file gives the same pepper as the saved copy', async () => {
    const saved = 'p'.repeat(PEPPER_MIN)
    for (const variant of [`${saved}
`, `${saved}
`, `  ${saved}	`]) expect(readPepper(variant, 'test')).toBe(saved)
    expect(await pinPassword('12345678', readPepper(`${saved}
`, 'test')!)).toBe(await pinPassword('12345678', saved))
  })

  it('counts the length after trimming', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(readPepper(`${'p'.repeat(PEPPER_MIN - 1)}
   `, 'test')).toBeNull()
    expect(readPepper(' '.repeat(PEPPER_MIN + 5), 'test')).toBeNull()
    log.mockRestore()
  })

  it('null and one log line naming the secret (never its value) when missing or short', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    for (const bad of [undefined, '', 'short-secret-value']) expect(readPepper(bad, 'pin-sign-in')).toBeNull()
    expect(log).toHaveBeenCalledTimes(3)
    for (const [line] of log.mock.calls) {
      expect(line).toMatch(/^pin-sign-in: the PIN_PEPPER secret is missing/)
      expect(line).not.toContain('short-secret-value')
    }
    log.mockRestore()
  })
})

describe('legacyPin (the raw-PIN changeover is over)', () => {
  it('never sends the raw PIN: every PIN was cleared at the Phase 24 release', () => {
    expect(LEGACY_RAW_PINS).toBe(false)
    expect(legacyPin('12345678')).toBeNull()
  })
})

describe('PIN shapes (one place for the app and the functions)', () => {
  it('every new, reset or changed PIN is exactly 8 numbers', () => {
    expect(PIN_LENGTH).toBe(8)
    expect(isNewPin('12345678')).toBe(true)
    expect(isNewPin('00000000')).toBe(true)
    for (const pin of ['123456', '1234567', '123456789', '1234567a', ' 12345678', '１２３４５６７８', 12345678, null]) expect(isNewPin(pin)).toBe(false)
  })

  it('sign-in takes exactly 8 numbers: no 6-number PIN is left after the Phase 24 release', () => {
    expect(SIGN_IN_PIN_MIN).toBe(8)
    expect(isSignInPin('12345678')).toBe(true)
    for (const pin of ['123456', '1234567', '12345', '123456789', '1234567a', '', undefined]) expect(isSignInPin(pin)).toBe(false)
  })
})

describe('isWeakPin (the one copy for the app, the functions and create-admin.mjs)', () => {
  it('refuses dates, repeats and runs', () => {
    const weak = [
      '25121999', '01012000', '31122099', // DDMMYYYY
      '12251999', '02292000', // MMDDYYYY
      '19991225', '20000101', '19000131', // YYYYMMDD
      '00000000', '77777777', // one digit
      '12341234', '90019001', // a 4-number block twice
      '12121212', '09090909', // a 2-number block four times
      '12345678', '23456789', '87654321', '90123456', '89012345', '32109876', // runs up or down, wrapping too
    ]
    for (const pin of weak) expect(isWeakPin(pin), pin).toBe(true)
  })

  it('refuses few digits, palindromes, pairs, keypad walks and common PINs', () => {
    const weak = [
      '11112222', '12312312', '11122233', '90909099', // 3 or fewer different digits (AAAABBBB too)
      '12344321', '48299284', '10233201', // palindromes
      '11223344', '99887766', '55110033', // pairs (AABBCCDD)
      '12369874', '14789632', '25852585', '58963214', // every step to a keypad neighbour
      '14725836', '36925814', '32165498', '78945612', '47258369', // keypad rows or columns one after another
      '13572468', '24681357', '13579246', '31415926', '11235813', '19283746', // common
    ]
    for (const pin of weak) expect(isWeakPin(pin), pin).toBe(true)
  })

  it('takes PINs that only look weak', () => {
    const ok = [
      '10293847', '13141999', '25121899', '01012109', '12341235', '12345679', // no real date, not a repeat or a run
      '48261975', '59372816', '58203917', '73920461', '20571938', // ordinary random-looking PINs
      '11223345', '12344320', '12369870', '14725830', '11122234', // one digit away from a pattern
    ]
    for (const pin of ok) expect(isWeakPin(pin), pin).toBe(false)
  })

  it('refuses only a small share of random PINs (measured over all 100,000,000: 927,409, 0.93%)', () => {
    // A fixed sample of 20,000 spread across the space; the full count is in the comment on isWeakPin.
    let weak = 0
    for (let i = 0; i < 20_000; i++) if (isWeakPin(String((i * 4_999_963) % 100_000_000).padStart(8, '0'))) weak++
    expect(weak / 20_000).toBeLessThan(0.03)
  })

  it('has words that never repeat the PIN', () => {
    expect(WEAK_PIN).toBe('Pick a random 8-number PIN, not a date, a repeat or a run.')
  })
})

describe('setup codes', () => {
  it('the alphabet has no 0, O, 1, I or L and no repeats', () => {
    expect(SETUP_CODE_ALPHABET).toBe('ABCDEFGHJKMNPQRSTUVWXYZ23456789')
    expect(new Set(SETUP_CODE_ALPHABET).size).toBe(SETUP_CODE_ALPHABET.length)
    for (const ch of '0O1IL') expect(SETUP_CODE_ALPHABET).not.toContain(ch)
    expect(SETUP_CODE_LENGTH).toBe(8)
  })

  it('newSetupCode is XXXX-XXXX from the alphabet', () => {
    for (let i = 0; i < 50; i++) expect(newSetupCode()).toMatch(/^[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/)
    expect(new Set(Array.from({ length: 20 }, () => newSetupCode())).size).toBeGreaterThan(1)
  })

  it('maps each kept byte to one symbol (byte % 31): 0 is A, 30 is 9, 31 is A again', () => {
    expect(newSetupCode((b) => b.fill(0))).toBe('AAAA-AAAA')
    expect(newSetupCode((b) => b.fill(30))).toBe('9999-9999')
    expect(newSetupCode((b) => b.fill(31))).toBe('AAAA-AAAA')
  })

  it('throws away bytes from 248 up, so every symbol is equally likely', () => {
    expect(SETUP_CODE_BYTE_LIMIT).toBe(248)
    // Every kept byte value: each symbol comes up exactly 8 times.
    const counts = new Map<string, number>()
    for (let v = 0; v < SETUP_CODE_BYTE_LIMIT; v++) {
      const ch = newSetupCode((b) => b.fill(v))[0]
      counts.set(ch, (counts.get(ch) ?? 0) + 1)
    }
    expect([...counts.values()].every((n) => n === 8)).toBe(true)
    expect(counts.size).toBe(31)
    // Bytes 248 to 255 are skipped: the first batch is all thrown away, the next is used.
    const batches = [255, 248, 5]
    expect(newSetupCode((b) => {
      const v = batches.shift()!
      return b.fill(v)
    })).toBe('FFFF-FFFF')
  })

  it('readSetupCode takes lower case, spaces and the hyphen', () => {
    expect(readSetupCode('K7QM-3XWP')).toBe('K7QM3XWP')
    expect(readSetupCode(' k7qm 3xwp ')).toBe('K7QM3XWP')
    expect(readSetupCode('k7-qm-3x-wp')).toBe('K7QM3XWP')
  })

  it('readSetupCode refuses a wrong length, a symbol outside the alphabet and anything not a string', () => {
    for (const bad of ['', 'K7QM-3XW', 'K7QM-3XWPA', 'K7QM-3XW0', 'K7QM-3XWO', 'K7QM-3XW1', 'K7QM-3XWI', 'K7QM-3XWL', 'K7QM_3XWP', 'K7QM-3XWÉ', `${'A'.repeat(8)}${' '.repeat(100)}`, 12345678, null, undefined, {}])
      expect(readSetupCode(bad), String(bad)).toBeNull()
  })

  it('setupCodeHash is the keyed hash of "setup:" and the read code, so a typed and an issued code match', async () => {
    const key = 'made-up-key'
    const hash = await setupCodeHash('K7QM3XWP', key)
    expect(hash).toBe(await keyedHash('setup:K7QM3XWP', key))
    expect(hash).toMatch(/^[0-9a-f]{64}$/)
    expect(await setupCodeHash('k7qm-3xwp', key)).toBe(hash)
    expect(await setupCodeHash('K7QM3XWP', 'another-key')).not.toBe(hash)
    await expect(setupCodeHash('not a code', key)).rejects.toThrow()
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
    expect(clientIp(new Headers({ 'cf-connecting-ip': '2001:db8:0:1::5' }))).toBe('2001:db8:0:1::/64')
    expect(await turnstilePassed('secret', 'token', yes)).toBe(true)
    expect([...(sent?.keys() ?? [])].sort()).toEqual(['response', 'secret'])
  })

  it('checks the hostname against TURNSTILE_HOSTNAMES when it is set, and not when it is unset', async () => {
    const from = (hostname: unknown) => answer(200, { success: true, hostname })
    expect(await turnstilePassed('secret', 'token', from('groomers-bay.vercel.app'), ' Groomers-Bay.vercel.app , other.test')).toBe(true)
    expect(await turnstilePassed('secret', 'token', from('evil.example'), 'groomers-bay.vercel.app')).toBe(false)
    expect(await turnstilePassed('secret', 'token', from(undefined), 'groomers-bay.vercel.app')).toBe(false)
    expect(await turnstilePassed('secret', 'token', from('example.com'), undefined)).toBe(true)
    expect(await turnstilePassed('secret', 'token', from('example.com'), ' , ')).toBe(true)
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
  const ipOf = (cf: string) => clientIp(new Headers({ 'cf-connecting-ip': cf }))

  it('takes a public cf-connecting-ip as the caller', () => {
    expect(ipOf('203.0.113.9')).toBe('203.0.113.9')
    expect(ipOf('203.0.113.009')).toBe('203.0.113.9')
    expect(ipOf('::ffff:203.0.113.9')).toBe('203.0.113.9')
    for (const ip of ['172.32.0.1', '100.128.0.1', '11.0.0.1', '223.255.255.255']) expect(ipOf(ip), ip).toBe(ip)
  })

  it('groups IPv6 addresses by their /64, so changing the last half gives no fresh bucket', () => {
    expect(ipOf('2001:DB8:0:1::1')).toBe('2001:db8:0:1::/64')
    expect(ipOf('2001:db8:0:1:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:0:1::/64')
    expect(ipOf('2001:0db8:0000:0001:ffff:0:0:2')).toBe('2001:db8:0:1::/64')
    expect(ipOf('2001:db8:0:2::1')).toBe('2001:db8:0:2::/64')
    expect(ipOf('2001:db8::1')).toBe('2001:db8:0:0::/64')
  })

  it('ignores X-Forwarded-For and X-Real-IP entirely', () => {
    const forged = { 'x-forwarded-for': '198.51.100.1, 8.8.8.8', 'x-real-ip': '8.8.8.8' }
    expect(clientIp(new Headers({ ...forged, 'cf-connecting-ip': '203.0.113.9' }))).toBe('203.0.113.9')
    expect(clientIp(new Headers({ 'x-forwarded-for': '203.0.113.9' }))).toBe(UNKNOWN_IP)
    expect(clientIp(new Headers({ 'x-real-ip': '203.0.113.9' }))).toBe(UNKNOWN_IP)
  })

  it('a missing header, or one with no address in it, is the shared bucket', () => {
    expect(clientIp(new Headers())).toBe(UNKNOWN_IP)
    for (const bad of ['', 'unknown', 'not-an-ip', '203.0.113.9, 198.51.100.1', '203.0.113.9,', '256.1.1.1', '1.2.3', '2001:db8::1::2', '2001:db8:0:1:2:3:4:5:6', '1:2:3:4:5:6:7:8::', 'fe80::1%eth0', 'gggg::1'])
      expect(ipOf(bad), bad).toBe(UNKNOWN_IP)
  })

  it('a private, loopback or other non-public address is the shared bucket', () => {
    const notPublic: Record<string, string[]> = {
      private: ['10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '::ffff:10.0.0.1'],
      loopback: ['127.0.0.1', '::1', '::ffff:127.0.0.1'],
      'link-local': ['169.254.10.10', 'fe80::1', 'febf::1'],
      'carrier-grade NAT': ['100.64.0.1', '100.127.255.255'],
      'unique-local IPv6': ['fc00::1', 'fd12:3456::1'],
      'unspecified, multicast and reserved': ['0.0.0.0', '224.0.0.1', '255.255.255.255', '::', 'ff02::1'],
    }
    for (const [kind, ips] of Object.entries(notPublic)) for (const ip of ips) expect(ipOf(ip), `${kind} ${ip}`).toBe(UNKNOWN_IP)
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
