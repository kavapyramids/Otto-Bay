import { afterEach, describe, expect, it, vi } from 'vitest'
import { emailSetUp, sendEmail } from './email.ts'

const email = { subject: 'GBA202 is ready', text: 'GBA202 is ready.', html: '<p>GBA202 is ready.</p>' }

function setUp(secrets: Record<string, string>, response = new Response('{}', { status: 200 })) {
  vi.stubGlobal('Deno', { env: { get: (name: string) => secrets[name] } })
  const fetchMock = vi.fn(async () => response)
  vi.stubGlobal('fetch', fetchMock)
  const logs = [vi.spyOn(console, 'warn').mockImplementation(() => {}), vi.spyOn(console, 'error').mockImplementation(() => {})]
  const logged = () => logs.flatMap((l) => l.mock.calls.flat()).join(' ')
  return { fetchMock, logged }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('sendEmail: one email through the Resend REST API', () => {
  const secrets = { RESEND_API_KEY: 're_test_key', EMAIL_FROM: 'Groomers Bay <alerts@groomersbay.com>' }

  it('posts the subject, text and HTML to the one address, with the key as a bearer token', async () => {
    const { fetchMock } = setUp(secrets)
    expect(await sendEmail('rosie@example.com', email)).toBe(true)
    expect(fetchMock).toHaveBeenCalledOnce()
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer re_test_key')
    expect(JSON.parse(String(init.body))).toEqual({ from: secrets.EMAIL_FROM, to: ['rosie@example.com'], ...email })
  })

  it('sends nothing and logs one line without values when a secret is missing', async () => {
    for (const missing of ['RESEND_API_KEY', 'EMAIL_FROM']) {
      const { fetchMock, logged } = setUp({ ...secrets, [missing]: '' })
      expect(await sendEmail('rosie@example.com', email)).toBe(false)
      expect(fetchMock).not.toHaveBeenCalled()
      expect(logged()).toContain('not set')
      expect(logged()).not.toMatch(/re_test_key|alerts@groomersbay/)
      vi.restoreAllMocks()
    }
  })

  it('returns false when Resend says no, and never logs the key, the address or the body', async () => {
    const { logged } = setUp(secrets, new Response('{"message":"bad"}', { status: 422 }))
    expect(await sendEmail('rosie@example.com', email)).toBe(false)
    expect(logged()).toContain('422')
    expect(logged()).not.toMatch(/re_test_key|rosie@example\.com|GBA202/)
  })

  it('emailSetUp is true only with both secrets', () => {
    setUp(secrets)
    expect(emailSetUp()).toBe(true)
    for (const missing of ['RESEND_API_KEY', 'EMAIL_FROM']) {
      setUp({ ...secrets, [missing]: '' })
      expect(emailSetUp()).toBe(false)
    }
  })

  it('returns false when Resend cannot be reached', async () => {
    const { fetchMock, logged } = setUp(secrets)
    fetchMock.mockRejectedValueOnce(new TypeError('network down rosie@example.com'))
    expect(await sendEmail('rosie@example.com', email)).toBe(false)
    expect(logged()).not.toContain('rosie@example.com')
  })
})
