// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useStatus } from './useStatus.ts'

afterEach(() => vi.useRealTimers())

describe('useStatus', () => {
  it('clears before it says, so the same message twice changes the text twice', () => {
    vi.useFakeTimers()
    const { result } = renderHook(() => useStatus())
    act(() => result.current[1]('Cancelled Groom car GBA202.'))
    act(() => void vi.advanceTimersByTime(100))
    expect(result.current[0]).toBe('Cancelled Groom car GBA202.')
    act(() => result.current[1]('Cancelled Groom car GBA202.'))
    expect(result.current[0]).toBeNull()
    act(() => void vi.advanceTimersByTime(100))
    expect(result.current[0]).toBe('Cancelled Groom car GBA202.')
    act(() => result.current[1](null))
    expect(result.current[0]).toBeNull()
  })
})
