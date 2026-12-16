// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { SHOWN_STATUSES, STATUS_LABEL, type ShownStatus } from '../domain/cars.ts'
import { StatusTag } from './CarStatus.tsx'

afterEach(cleanup)

describe('StatusTag (Phase 36)', () => {
  it('shows every status as an icon and its words, never colour alone', () => {
    for (const status of SHOWN_STATUSES) {
      const { container, unmount } = render(<StatusTag status={status} />)
      expect(screen.getByText(STATUS_LABEL[status])).toBeTruthy()
      expect(container.querySelector('svg')).not.toBeNull()
      unmount()
    }
  })

  it('draws Needs service as the latte chip, and the new jobs under way in amber', () => {
    const { container } = render(<StatusTag status="needs_service" />)
    expect(container.firstElementChild?.className).toContain('bg-service-tint')
    cleanup()
    const doing = render(<StatusTag status="being_serviced" />)
    expect(doing.container.firstElementChild?.className).toContain('text-soon')
  })

  it('does not crash on a status it does not know', () => {
    render(<StatusTag status={'on_a_boat' as ShownStatus} label="On a boat" />)
    expect(screen.getByText('On a boat')).toBeTruthy()
  })
})
