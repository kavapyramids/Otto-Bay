import { alertFor, DEFAULT_ALERT_SETTINGS, entryId, pushWanted, teamOfWorker, topOfQueue, upNext, withCarWords, type AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import type { AppState, LogEntry } from '../data/store.ts'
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
  /** Only a groomer's alerts make a sound, and only when their phone switch for that kind is on. */
  sound: boolean
  /** A system notification too (the app in the background), as a push would: only when the phone switch is on. */
  notify: boolean
}

/** More than this at once (a phone waking up after a while) becomes one summary instead of a pile of banners. */
export const MAX_ALERTS = 3

/** A finished groom that turned its car Ready: finish_task logs car_status at the same moment, by the same person (as send-alerts reads it). */
function turnedReady(e: LogEntry, state: AppState): boolean {
  if (e.action !== 'finished') return false
  const rego = state.tasks.find((t) => t.id === e.taskId)?.rego
  return !!rego && state.log.some((c) => c.action === 'car_status' && c.at === e.at && c.staffId === e.staffId && c.rego === rego)
}

/**
 * The alerts for `me` from one reload. `before` is null on the first load, which never alerts. The banner always shows
 * (it's the board); the phone switches in `settings` decide the sound and the system notification. Null (not loaded
 * yet): quiet.
 */
export function alertsFor(me: Staff, before: AppState | null, after: AppState, now: Date, settings: AlertSettings | null = DEFAULT_ALERT_SETTINGS): Alert[] {
  if (!before) return []
  const seen = new Set(before.log.map(entryId))
  const topBefore = topOfQueue(upNext(before.tasks, before.staff, me.id, now, teamOfWorker(me.role)))?.id
  const alerts: Alert[] = []
  const tasks = withCarWords(after.tasks, after.cars, after.yards)
  for (const e of after.log) {
    if (seen.has(entryId(e))) continue
    // Your own car move is a push only (to your other devices); this device just did it, so no banner (Phase 33).
    if (e.action === 'car_moved' && e.staffId === me.id) continue
    const alert = alertFor(me, e, { tasks, staff: after.staff, topBefore: e.taskId === topBefore, now, carTurnedReady: turnedReady(e, after) })
    if (!alert) continue
    const notify = settings !== null && pushWanted(settings, alert.kind)
    alerts.push({ id: entryId(e), text: alert.text, sound: alert.sound && notify, notify })
  }
  if (alerts.length <= MAX_ALERTS) return alerts
  return [
    {
      id: alerts.map((a) => a.id).join(','),
      text: `${alerts.length} new updates. Check the board.`,
      sound: alerts.some((a) => a.sound),
      notify: alerts.some((a) => a.notify),
    },
  ]
}
