import type { RefObject } from 'react'
import type { Car } from '../domain/types.ts'
import { dragEdit, type Edit, type Grab } from '../domain/yardEdit.ts'
import type { YardLayout } from '../domain/yards.ts'
import { useHoldDrag, type Grabbed, type HoldDrag } from './useHoldDrag.ts'

export type Drag = HoldDrag<Grab, Edit>

/** What is under the pointer: a size handle, a block, a section's outline or name chip, or one of its bays. */
function grabAt(target: Element, draft: YardLayout): Grabbed<Grab> | null {
  const handle = target.closest('[data-handle]')
  const id = handle?.getAttribute('data-for')
  if (handle && id) return { grab: { kind: 'resize', id, axis: handle.getAttribute('data-handle') === 'y' ? 'y' : 'x' }, lift: 'now', pans: false }
  const block = target.closest('[data-block]')?.getAttribute('data-block')
  if (block) return { grab: { kind: 'move', id: block }, lift: 'move', pans: true }
  const code = target.closest('[data-bay]')?.getAttribute('data-bay')
  const section = target.closest('[data-section]')?.getAttribute('data-section') ?? (code ? draft.slots.find((b) => b.code === code)?.sectionId : null)
  return section ? { grab: { kind: 'move', id: section }, lift: 'move', pans: true } : null
}

const where = (edit: Edit | null, id: string) => {
  const s = edit?.layout.sections.find((x) => x.id === id)
  if (s) return `${s.x},${s.y},${s.rows},${s.bays},${edit!.problem ?? ''}`
  const b = edit?.layout.blocks.find((x) => x.id === id)
  return b ? `${b.x},${b.y},${b.w},${b.h},${edit!.problem ?? ''}` : ''
}

/**
 * Dragging sections, blocks (Phase 37) and their size handles in the layout editor (Phase 28), on the shared press, hold and drag engine (useHoldDrag).
 * The drop calls `onDrop` once with the change (one undo step), or with null when it ends where it started.
 */
export function useSectionDrag(draft: YardLayout, cars: Car[], onDrop: (drag: Drag) => void, pan?: RefObject<((dfx: number, dfy: number) => void) | null>) {
  return useHoldDrag<Grab, Edit>(
    {
      grabAt: (target) => grabAt(target, draft),
      change: (grab, { dx, dy }) => dragEdit(draft, cars, grab, dx, dy),
      key: (edit, grab) => where(edit, grab.id),
      onDrop,
    },
    pan,
  )
}
