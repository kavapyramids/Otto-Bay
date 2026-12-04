import { describe, expect, it } from 'vitest'
import { readSignInWay, saveSignInWay, SIGN_IN_WAY_KEY } from './signInWay.ts'

const memory = (start: Record<string, string> = {}) => {
  const items = new Map(Object.entries(start))
  return { getItem: (k: string) => items.get(k) ?? null, setItem: (k: string, v: string) => void items.set(k, v), items }
}
const broken = {
  getItem: (): string | null => {
    throw new Error('blocked')
  },
  setItem: () => {
    throw new Error('blocked')
  },
}

describe('the remembered sign-in way', () => {
  it('starts on email and password', () => {
    expect(readSignInWay(memory())).toBe('password')
  })

  it('remembers PIN, and back again', () => {
    const storage = memory()
    saveSignInWay(storage, 'pin')
    expect(storage.items.get(SIGN_IN_WAY_KEY)).toBe('pin')
    expect(readSignInWay(storage)).toBe('pin')
    saveSignInWay(storage, 'password')
    expect(readSignInWay(storage)).toBe('password')
  })

  it('reads anything else, or blocked storage, as email and password', () => {
    expect(readSignInWay(memory({ [SIGN_IN_WAY_KEY]: 'code' }))).toBe('password')
    expect(readSignInWay(broken)).toBe('password')
    expect(() => saveSignInWay(broken, 'pin')).not.toThrow()
  })
})
