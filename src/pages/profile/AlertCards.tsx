import { useState } from 'react'
import { alertSwitches, type AlertSetting } from '../../../supabase/functions/_shared/alertRules.ts'
import { ALERT_SETTINGS_CHANGED, AlertsSetup } from '../../components/Alerts.tsx'
import { BTN } from '../../components/TaskCard.tsx'
import type { MyProfile } from '../../data/store.ts'
import { isAdmin } from '../../domain/permissions.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'
import Section from './Section.tsx'
import { useMyProfile } from './useMyProfile.ts'

/** A switch on the Settings page: one of the alert_settings columns, or the car-ready email (staff_emails). */
type Switch = AlertSetting | 'email_ready'

/** What each switch says, and what the saved message calls it ("New-job emails are on."). */
const SWITCHES: Record<Switch, { label: string; saved: string }> = {
  push_new_job: { label: 'New job for me', saved: 'Phone alerts for new jobs' },
  push_my_requests: { label: 'Car ready and updates on jobs I asked for', saved: 'Phone alerts for jobs you asked for' },
  push_flagged: { label: 'A job is flagged', saved: 'Phone alerts for flagged jobs' },
  push_reminders: { label: 'Reminder: jobs booked for tomorrow', saved: 'Phone reminders' },
  email_ready: { label: 'Car I asked for is ready', saved: 'Car-ready emails' },
  email_new_job: { label: 'New job for me', saved: 'New-job emails' },
  email_reminders: { label: 'Reminder: jobs booked for tomorrow', saved: 'Reminder emails' },
}

const valueOf = (p: MyProfile, s: Switch): boolean => (s === 'email_ready' ? p.emailReadyAlerts : p.alerts[s])
const withValue = (p: MyProfile, s: Switch, on: boolean): MyProfile =>
  s === 'email_ready' ? { ...p, emailReadyAlerts: on } : { ...p, alerts: { ...p.alerts, [s]: on } }

interface ToggleProps {
  id: string
  label: string
  on: boolean
  disabled: boolean
  /** Its save is in flight: taps are ignored until it lands. aria-disabled, not disabled, so keyboard focus stays on it. */
  busy: boolean
  note?: string
  onFlip: (on: boolean) => void
}

/** An on/off switch: a checkbox with the switch role, 44px tall, with the word On or Off beside it. */
function Toggle({ id, label, on, disabled, busy, note, onFlip }: ToggleProps) {
  return (
    <label htmlFor={id} className={`flex min-h-11 items-center justify-between gap-3 font-semibold ${disabled ? 'text-ink-muted' : ''}`}>
      <span>{label}</span>
      <span className="flex shrink-0 items-center gap-2">
        <span aria-hidden className="w-7 text-right text-sm text-ink-muted">
          {on ? 'On' : 'Off'}
        </span>
        <input
          id={id}
          type="checkbox"
          role="switch"
          checked={on}
          disabled={disabled}
          aria-disabled={busy || undefined}
          aria-busy={busy || undefined}
          aria-describedby={disabled ? note : undefined}
          onChange={(e) => !busy && onFlip(e.target.checked)}
          className="relative h-6 w-11 cursor-pointer appearance-none rounded-full border border-field bg-surface-alt transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-4.5 before:rounded-full before:bg-field before:transition-transform before:content-[''] checked:border-brand checked:bg-brand checked:before:translate-x-5 checked:before:bg-on-brand disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-wait aria-disabled:opacity-50"
        />
      </span>
    </label>
  )
}

/**
 * Settings' two alert cards (2 Dec 2026): Phone notifications (this device on or off, then a switch for each kind) and
 * Email notifications. Only the switches that can apply to the person's role show (alertSwitches). Phone switches
 * default on, email ones off. Each switch saves on tap and goes back if saving fails.
 */
export default function AlertCards() {
  const { me, store } = useApp()
  const { profile, setProfile, loadError, retry } = useMyProfile()
  // Null until AlertsSetup has said, so the "turn on alerts" note never flashes up on the way in.
  const [phoneOn, setPhoneOn] = useState<boolean | null>(null)
  const [saving, setSaving] = useState<ReadonlySet<Switch>>(new Set())
  const [problem, setProblem] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  if (!me) return null
  const switches = alertSwitches(me.role)
  const workEmail = profile?.workEmail ?? null

  async function flip(s: Switch, on: boolean) {
    if (!me) return
    // Only this switch moves, so two quick taps on different switches don't undo each other.
    setProfile((p) => p && withValue(p, s, on))
    setSaving((old) => new Set(old).add(s))
    setProblem(null)
    setSaved(null)
    try {
      const next = s === 'email_ready' ? await store.setEmailReadyAlerts(me.id, on) : await store.setAlertSetting(me.id, s, on)
      setProfile((p) => p && withValue(p, s, valueOf(next, s)))
      setSaved(`${SWITCHES[s].saved} are ${valueOf(next, s) ? 'on' : 'off'}.`)
      window.dispatchEvent(new Event(ALERT_SETTINGS_CHANGED))
    } catch (e) {
      setProfile((p) => p && withValue(p, s, !on))
      setProblem(words(e))
    } finally {
      setSaving((old) => new Set([...old].filter((x) => x !== s)))
    }
  }

  const toggle = (s: Switch, disabled: boolean, note: string) =>
    profile && (
      <Toggle key={s} id={`switch-${s}`} label={SWITCHES[s].label} on={valueOf(profile, s)} disabled={disabled} busy={saving.has(s)} note={note} onFlip={(on) => void flip(s, on)} />
    )
  const loading = !profile && !loadError && <p className="text-sm text-ink-muted">Getting your switches.</p>

  return (
    <>
      {/* id "alerts" keeps the old /profile#alerts links working. */}
      <Section id="alerts" title="Phone notifications">
        <p className="text-sm text-ink-muted">
          Set for each phone or computer you use. While the app is open, alerts always show on the board; these switches set the
          sound and the phone notifications.
        </p>
        <AlertsSetup onChange={setPhoneOn} />
        {loading}
        {profile && (
          <div className="divide-y divide-line border-t border-line">
            {switches.push.map((s) => toggle(s, phoneOn !== true, 'phone-off-note'))}
          </div>
        )}
        {profile && phoneOn === false && (
          <p id="phone-off-note" className="text-sm text-ink-muted">
            Turn on alerts for this device to choose which ones you get.
          </p>
        )}
      </Section>
      {!isAdmin(me) && (
        <Section id="email-alerts" title="Email notifications">
          {loading}
          {profile && (
            <div className="divide-y divide-line">{switches.email.map((s) => toggle(s, !workEmail, 'email-alerts-note'))}</div>
          )}
          {profile && !workEmail && (
            <p id="email-alerts-note" className="text-sm text-ink-muted">
              This needs a work email. {me.role === 'manager' ? 'Ask RJ to add yours.' : 'Ask Tracy or RJ to add yours.'}
            </p>
          )}
        </Section>
      )}
      {loadError && (
        <div className="space-y-1">
          <p role="alert" className="font-semibold text-alert">
            {loadError}
          </p>
          <button type="button" className={`${BTN} min-h-11`} onClick={retry}>
            Try again
          </button>
        </div>
      )}
      {problem && (
        <p role="alert" className="font-semibold text-alert">
          {problem}
        </p>
      )}
      <p role="status" className="text-sm text-ink-muted empty:hidden">
        {saved}
      </p>
    </>
  )
}
