// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { BODY_TYPES } from '../domain/bodyType.ts'
import { paint, softIconPaint } from '../lib/paint.ts'
import { carIconName } from '../lib/carIcon.ts'
import CarIcon from './CarIcon.tsx'

afterEach(cleanup)

const car = (over: Partial<Parameters<typeof CarIcon>[0]['car']> = {}) => ({ make: 'Toyota Hilux', colour: 'White', bodyType: null, ...over })

describe('CarIcon', () => {
  it('draws each of the seven shapes, all different, with wheels', () => {
    const bodies = new Set<string>()
    for (const shape of [...BODY_TYPES, null]) {
      const { container, unmount } = render(<CarIcon car={car({ make: '', bodyType: shape })} />)
      expect(container.querySelector('svg')!.getAttribute('data-shape')).toBe(shape ?? 'unknown')
      expect(container.querySelectorAll('circle').length).toBeGreaterThanOrEqual(4)
      bodies.add(container.querySelector('path')!.getAttribute('d')!)
      unmount()
    }
    expect(bodies.size).toBe(7)
  })

  it('is named by colour and body type, from a stored correction or the guess', () => {
    render(<CarIcon car={car()} />)
    expect(screen.getByRole('img', { name: 'White ute' })).toBeTruthy()
    expect(carIconName(car({ colour: 'Silver', make: 'Toyota RAV4' }))).toBe('Silver SUV')
    expect(carIconName(car({ colour: 'Red', bodyType: 'people_mover' }))).toBe('Red people mover')
    expect(carIconName(car({ colour: 'Black', make: 'Something odd' }))).toBe('Black car')
  })

  it('is hidden from screen readers when decorative', () => {
    const { container } = render(<CarIcon car={car()} decorative />)
    expect(screen.queryByRole('img')).toBeNull()
    const svg = container.querySelector('svg')!
    expect(svg.getAttribute('aria-hidden')).toBe('true')
    expect(svg.hasAttribute('aria-label')).toBe(false)
  })

  it("fills the body with the car's paint softened toward the card, not the lot (no raw paint), and takes its size from the height", () => {
    const { container } = render(<CarIcon car={car({ colour: 'Red' })} size={30} />)
    const body = container.querySelector('path')!
    expect(body.style.fill).toBe(softIconPaint(paint('Red').fill))
    expect(body.hasAttribute('fill')).toBe(false)
    expect(container.querySelector('svg')!.getAttribute('height')).toBe('30')
  })
})
