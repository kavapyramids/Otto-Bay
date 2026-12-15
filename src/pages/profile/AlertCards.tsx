import { useState } from 'react'
import { alertRows, type AlertRow, type AlertSetting } from '../../../supabase/functions/_shared/alertRules.ts'
import { ALERT_SETTINGS_CHANGED, AlertsSetup } from '../../components/Alerts.tsx'
import { BTN } from '../../components/TaskCard.tsx'
import type { MyProfile } from '../../data/store.ts'
import { words } from '../../lib/words.ts'
import { useApp } from '../../state.tsx'
import Section from './Section.tsx'
import { useMyProfile } from './useMyProfile.ts'

/** A switch in the grid: one of the alert_settings columns, or the car-ready email (staff_emails). */
type Switch = AlertSetting | 'email_ready'

export const PHONE_NOTE =
  'Phone alerts come from the Ottobay app on your phone, not text messages. On an iPhone, add Ottobay to your Home Screen first (Share, then Add to Home Screen), open it from there, then turn Phone on here.'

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

/** An on/off switch in the grid: a checkbox with the switch role, 44px tall, with the word On or Off beside it. Its name ("New job for me, Email") is for screen readers; the row and column say it on screen. */
function Toggle({ id, label, on, disabled, busy, note, onFlip }: ToggleProps) {
  return (
    <label htmlFor={id} className={`flex min-h-11 items-center justify-end ${disabled ? 'text-ink-muted' : ''}`}>
      <span className="sr-only">{label}</span>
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
 * The alert grid (Phase 33): one row for each alert that can apply to the person's role (alertRows), each with an Email
 * and a Phone switch. Phone switches work once this device's alerts are on; Email switches need a work email. The admin
 * login has no work email, so its rows are Phone only. Each switch saves on tap and goes back if saving fails.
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
  const rows = alertRows(me.role)
  const hasEmail = rows.some((r) => r.email !== null)
  const workEmail = profile?.workEmail ?? null

  async function flip(row: AlertRow, s: Switch, on: boolean) {
    if (!me) return
    // Only this switch moves, so two quick taps on different switches don't undo each other.
    setProfile((p) => p && withValue(p, s, on))
    setSaving((old) => new Set(old).add(s))
    setProblem(null)
    setSaved(null)
    try {
      const next = s === 'email_ready' ? await store.setEmailReadyAlerts(me.id, on, me.role) : await store.setAlertSetting(me.id, s, on, me.role)
      setProfile((p) => p && withValue(p, s, valueOf(next, s)))
      setSaved(`${row.label}: ${s.startsWith('push_') ? 'Phone' : 'Email'} is ${valueOf(next, s) ? 'on' : 'off'}.`)
      window.dispatchEvent(new Event(ALERT_SETTINGS_CHANGED))
    } catch (e) {
      setProfile((p) => p && withValue(p, s, !on))
      setProblem(words(e))
    } finally {
      setSaving((old) => new Set([...old].filter((x) => x !== s)))
    }
  }

  const toggle = (row: AlertRow, s: Switch, channel: 'Email' | 'Phone', disabled: boolean, note: string) =>
    profile && (
      <Toggle id={`switch-${s}`} label={`${row.label}, ${channel}`} on={valueOf(profile, s)} disabled={disabled} busy={saving.has(s)} note={note} onFlip={(on) => void flip(row, s, on)} />
    )
  const cols = hasEmail ? 'grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto]'

  return (
    <>
      {/* id "alerts" keeps the old /profile#alerts links working. */}
      <Section id="alerts" title="Alerts">
        <p className="text-sm text-ink-muted">
          While the app is open, alerts always show on the board. Phone sets the sound and the notifications on this phone or
          computer; Email sends them to your work email.
        </p>
        <AlertsSetup onChange={setPhoneOn} />
        {!profile && !loadError && <p className="text-sm text-ink-muted">Getting your switches.</p>}
        {profile && (
          <div role="table" aria-label="Alerts" className={`grid ${cols} items-center gap-x-4 border-t border-line`}>
            <div role="row" className="contents text-sm font-semibold text-ink-muted">
              <span role="columnheader" className="py-2">Alert</span>
              {hasEmail && <span role="columnheader" className="py-2 text-right">Email</span>}
              <span role="columnheader" className="py-2 text-right">Phone</span>
            </div>
            {rows.map((row) => (
              <div role="row" key={row.kind} className="contents">
                <div role="rowheader" className="border-t border-line py-2">
                  <span className="font-semibold">{row.label}</span>
                  {row.help && <span className="block text-sm text-ink-muted">{row.help}</span>}
                </div>
                {hasEmail && (
                  <div role="cell" className="border-t border-line py-2">
                    {row.email && toggle(row, row.email, 'Email', !workEmail, 'email-alerts-note')}
                  </div>
                )}
                <div role="cell" className="border-t border-line py-2">
                  {toggle(row, row.push, 'Phone', phoneOn !== true, 'phone-off-note')}
                </div>
              </div>
            ))}
          </div>
        )}
        {profile && phoneOn === false && (
          <p id="phone-off-note" className="text-sm text-ink-muted">
            Turn on alerts for this device to choose which ones you get.
          </p>
        )}
        {profile && hasEmail && !workEmail && (
          <p id="email-alerts-note" className="text-sm text-ink-muted">
            Email needs a work email. {me.role === 'manager' ? 'Ask RJ to add yours.' : 'Ask Tracy or RJ to add yours.'}
          </p>
        )}
        <p className="text-sm text-ink-muted">{PHONE_NOTE}</p>
      </Section>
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
