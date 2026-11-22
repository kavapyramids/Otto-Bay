// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  cleanup()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('Captcha when the robot check cannot load', () => {
  it('says so in an alert and the Try again button loads it again', async () => {
    vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'test-key')
    vi.resetModules()
    const { Captcha } = await import('./Captcha.tsx')
    const scripts: HTMLScriptElement[] = []
    vi.spyOn(document.head, 'append').mockImplementation((...nodes) => void scripts.push(...(nodes as HTMLScriptElement[])))
    const onToken = vi.fn()
    render(<Captcha onToken={onToken} resetKey={0} />)
    expect(scripts).toHaveLength(1)
    await act(async () => scripts[0].onerror?.(new Event('error')))
    expect((await screen.findByRole('alert')).textContent).toContain("The robot check didn't load. Check your connection, then try again.")
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(scripts).toHaveLength(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
