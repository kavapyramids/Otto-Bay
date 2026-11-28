import { alertFor, entryId, upNext } from '../../supabase/functions/_shared/alertRules.ts'
import type { AppState } from '../data/store.ts'
import type { Staff } from './types.ts'

/**
 * In-app alerts (Phase 5 handoff, task 1). Realtime only says "something changed" and the app reloads, so alerts
 * come from comparing the state before and after: every log entry that's new is one event. Who hears about what is
 * alertFor() in supabase/functions/_shared/alertRules.ts, the same rule the send-alerts Edge Function pushes with.
 */

export interface Alert {
  /** Stable for the same change, so a banner is never shown twice. Also the notification tag, same as the push's. */
  id: string
  text: string
  /** Only a groomer's alerts make a sound. */
  sound: boolean
}

/** More than this at once (a phone waking up after a while) becomes one summary instead of a pile of banners. */
export const MAX_ALERTS = 3

/** The alerts for `me` from one reload. `before` is null on the first load, which never alerts. */
export function alertsFor(me: Staff, before: AppState | null, after: AppState, now: Date): Alert[] {
  if (!before) return []
  const seen = new Set(before.log.map(entryId))
  const topBefore = upNext(before.tasks, before.staff, me.id, now)[0]?.id
  const alerts: Alert[] = []
  for (const e of after.log) {
    if (seen.has(entryId(e))) continue
    const alert = alertFor(me, e, { tasks: after.tasks, staff: after.staff, topBefore: e.taskId === topBefore, now })
    if (alert) alerts.push({ id: entryId(e), ...alert })
  }
  if (alerts.length <= MAX_ALERTS) return alerts
  return [{ id: alerts.map((a) => a.id).join(','), text: `${alerts.length} new updates. Check the board.`, sound: me.role === 'groomer' }]
}
