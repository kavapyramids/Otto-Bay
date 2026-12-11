import type { Priority } from '../domain/types.ts'

/** Soft tinted chips (docs/brand/brand-guide.md "Priority chips"): the word is always there, so colour is never the only signal. Never green: green means free or ready. */
export const PRIORITY_TINT: Record<Priority, string> = {
  high: 'bg-priority-high',
  medium: 'bg-priority-medium',
  low: 'bg-priority-low',
}
