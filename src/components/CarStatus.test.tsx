// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { STATUS_LABEL, STATUS_ORDER, type ShownStatus } from '../domain/cars.ts'
import { StatusMark, StatusTag } from './CarStatus.tsx'

afterEach(cleanup)

describe('StatusTag (Phase 36)', () => {
  it('shows every status as an icon and its words, never colour alone', () => {
    for (const status of STATUS_ORDER) {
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

  it('StatusMark is the icon alone, named and titled by the status word', () => {
    for (const status of STATUS_ORDER) {
      const { container, unmount } = render(<StatusMark status={status} />)
      const mark = screen.getByRole('img', { name: STATUS_LABEL[status] })
      expect(mark.getAttribute('title')).toBe(STATUS_LABEL[status])
      expect(container.querySelector('svg')).not.toBeNull()
      expect(container.textContent).toBe('')
      unmount()
    }
  })

  it('does not crash on a status it does not know', () => {
    render(<StatusTag status={'on_a_boat' as ShownStatus} label="On a boat" />)
    expect(screen.getByText('On a boat')).toBeTruthy()
  })
})
