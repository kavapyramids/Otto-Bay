// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import Logo from './Logo.tsx'

afterEach(cleanup)

describe('Logo', () => {
  it('is one inline picture named Ottobay, with no image file to download', () => {
    const { container } = render(<Logo width={110} />)
    expect(screen.getAllByRole('img', { name: 'Ottobay' })).toHaveLength(1)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('svg')!.getAttribute('width')).toBe('110')
  })

  it('takes its colours from the theme, so no colour is written into the drawing', () => {
    const { container } = render(<Logo width={140} />)
    const drawn = [...container.querySelectorAll('circle, path')]
    expect(drawn.length).toBeGreaterThan(0)
    for (const el of drawn) {
      expect(el.getAttribute('stroke') ?? '').not.toMatch(/#/)
      expect(el.getAttribute('fill') ?? '').not.toMatch(/#/)
    }
  })
})
