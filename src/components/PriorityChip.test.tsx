// @vitest-environment happy-dom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import PriorityChip from './PriorityChip.tsx'

afterEach(cleanup)

describe('PriorityChip', () => {
  it('says the word and takes its own tint: High red, Medium orange, Low yellow', () => {
    for (const [priority, word] of [['high', 'High'], ['medium', 'Medium'], ['low', 'Low']] as const) {
      render(<PriorityChip priority={priority} />)
      expect(screen.getByText(word).className).toContain(`bg-priority-${priority}`)
      cleanup()
    }
  })

  it('shows a blank priority as Medium', () => {
    render(<PriorityChip priority={null} />)
    expect(screen.getByText('Medium').className).toContain('bg-priority-medium')
  })
})
