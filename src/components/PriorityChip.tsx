import type { Priority } from '../domain/types.ts'
import { PRIORITY_TINT } from '../lib/priorityTint.ts'

/** The one place a job's priority is shown as a word and colour. A blank priority is Medium, the same as the queue treats it. */
export default function PriorityChip({ priority }: { priority: Priority | null }) {
  const p = priority ?? 'medium'
  return <span className={`rounded-full border border-ink/20 px-2 text-xs font-semibold text-ink ${PRIORITY_TINT[p]}`}>{p.charAt(0).toUpperCase() + p.slice(1)}</span>
}
