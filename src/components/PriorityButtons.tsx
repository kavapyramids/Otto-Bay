import type { Priority } from '../domain/types.ts'
import { PRIORITY_TINT } from '../lib/priorityTint.ts'
import { SEGMENT } from './buttons.ts'

const PRIORITIES: Priority[] = ['high', 'medium', 'low']
const PRIORITY_WORDS: Record<Priority, string> = { high: 'High', medium: 'Medium', low: 'Low' }

/**
 * Tracy and RJ's one-tap priority on a queued card. Each button wears its priority tint (the same as the chip), so the
 * three read at a glance; the picked one also gets a 2px ink line inside and bold words, so colour is never the only signal.
 * A blank priority shows as Medium, the same as the queue treats it.
 */
export default function PriorityButtons({ label, value, onPick }: { label: string; value: Priority; onPick: (p: Priority) => void }) {
  return (
    <div role="group" aria-label={label} className="flex overflow-hidden rounded-sm border border-line">
      {PRIORITIES.map((p) => (
        <button
          key={p}
          type="button"
          aria-pressed={p === value}
          // Not disabled: the focused button stays focusable after the tap re-sorts the board.
          onClick={() => p !== value && onPick(p)}
          className={`${SEGMENT} ${PRIORITY_TINT[p]} min-w-11 px-2 text-sm text-ink ${p === value ? 'font-bold ring-2 ring-ink ring-inset' : 'hover:brightness-95'}`}
        >
          {PRIORITY_WORDS[p]}
        </button>
      ))}
    </div>
  )
}
