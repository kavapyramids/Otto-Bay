// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { base64UrlToBytes, deviceLabel } from './notify.ts'

describe('turning push off and on (Phase 11)', () => {
  /** A device with a push subscription; `import()` after the stubs so the module sees the VAPID key. */
  async function device(sub: object) {
    vi.resetModules()
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', 'AQID')
    vi.stubGlobal('PushManager', class {})
    const pushManager = { getSubscription: async () => sub, subscribe: async () => sub }
    Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { getRegistration: async () => ({ pushManager }) } })
    return import('./notify.ts')
  }
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('signing out unsubscribes this browser even when the server call never answers', async () => {
    const unsubscribe = vi.fn(async () => true)
    const { turnOffPush } = await device({ endpoint: 'https://push/x', unsubscribe })
    void turnOffPush({ removePushDevice: () => new Promise(() => {}) }, 'rj')
    await new Promise((r) => setTimeout(r, 20))
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('and when the server call fails', async () => {
    const unsubscribe = vi.fn(async () => true)
    const { turnOffPush } = await device({ endpoint: 'https://push/x', unsubscribe })
    await turnOffPush({ removePushDevice: async () => Promise.reject(new Error('offline')) }, 'rj')
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('tells "failed" from "not available here", so alerts are not claimed on after a failed registration', async () => {
    const good = { endpoint: 'https://push/x', toJSON: () => ({ endpoint: 'https://push/x', keys: { p256dh: 'a', auth: 'b' } }) }
    const { tryTurnOnPush } = await device(good)
    expect(await tryTurnOnPush({ savePushDevice: async () => {} }, 'rj')).toBe('on')
    expect(await tryTurnOnPush({ savePushDevice: async () => Promise.reject(new Error('refused')) }, 'rj')).toBe('failed')
    vi.stubEnv('VITE_VAPID_PUBLIC_KEY', '')
    vi.resetModules()
    expect(await (await import('./notify.ts')).tryTurnOnPush({ savePushDevice: async () => {} }, 'rj')).toBe('unavailable')
  })
})

describe('base64UrlToBytes: the VAPID public key for PushManager.subscribe', () => {
  it('decodes base64url without padding, including - and _', () => {
    expect([...base64UrlToBytes('AQID')]).toEqual([1, 2, 3])
    expect([...base64UrlToBytes('-_8')]).toEqual([251, 255])
    expect([...base64UrlToBytes('AQ')]).toEqual([1])
  })

  it('a real-shaped key is the 65-byte uncompressed point', () => {
    const key = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'
    const bytes = base64UrlToBytes(key)
    expect(bytes).toHaveLength(65)
    expect(bytes[0]).toBe(4)
  })
})

describe('deviceLabel', () => {
  it('names phones, tablets and computers plainly', () => {
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15')).toBe('iPhone')
    expect(deviceLabel('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)')).toBe('iPad')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile Safari/537.36')).toBe('Android phone')
    expect(deviceLabel('Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 Chrome/131.0 Safari/537.36')).toBe('Android tablet')
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0')).toBe('Computer')
  })
})
