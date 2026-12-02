import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { DEFAULT_ALERT_SETTINGS, type AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import type { AppState } from '../data/store.ts'
import { alertsFor, MAX_ALERTS, type Alert } from '../domain/alerts.ts'
import { canNotify, chime, forget, needsHomeScreen, remember, remembered, systemNotify, tryTurnOnPush, turnOffPush } from '../lib/notify.ts'
import { useApp } from '../state.tsx'

/** How long a banner stays before it tidies itself away. */
const BANNER_MS = 10_000
/** Set when someone turned alerts off on this device, so they aren't quietly turned back on. */
const PUSH_OFF_KEY = 'groomers-bay-push-off'

/**
 * Watches every reload (Realtime, another tab, or the person's own write) and turns what changed into banners,
 * a chime for groomers, and a system notification when the app is in the background. The rules are in domain/alerts.ts.
 */
/** Sent by the Settings page after a phone switch is saved, so the open app follows it straight away. */
export const ALERT_SETTINGS_CHANGED = 'ottobay-alert-settings-changed'

/** The signed-in person's phone switches. Until they load (or if they can't), the defaults: everything on, as before the switches. */
function useAlertSettings(): AlertSettings {
  const { me, store } = useApp()
  const meId = me?.id
  const [settings, setSettings] = useState<AlertSettings>(DEFAULT_ALERT_SETTINGS)
  useEffect(() => {
    if (!meId) return
    let live = true
    const load = () =>
      Promise.resolve()
        .then(() => store.myProfile(meId))
        .then(
        (p) => live && setSettings(p.alerts),
        // Deliberate: a failed load keeps the last switches; the banners still show either way.
        () => {},
      )
    void load()
    window.addEventListener(ALERT_SETTINGS_CHANGED, load)
    return () => {
      live = false
      window.removeEventListener(ALERT_SETTINGS_CHANGED, load)
    }
  }, [meId, store])
  return settings
}

export function AlertBanners() {
  const { state, me } = useApp()
  const settings = useAlertSettings()
  const last = useRef<{ meId: string; state: AppState } | null>(null)
  const [shown, setShown] = useState<Alert[]>([])

  useEffect(() => {
    if (!me) return
    // A different person signing in on this device starts fresh: no alerts about what happened before.
    const before = last.current?.meId === me.id ? last.current.state : null
    last.current = { meId: me.id, state }
    const fresh = alertsFor(me, before, state, new Date(), settings)
    if (!fresh.length) return
    setShown((old) => [...old.filter((a) => !fresh.some((f) => f.id === a.id)), ...fresh].slice(-MAX_ALERTS))
    if (fresh.some((a) => a.sound)) chime()
    for (const a of fresh) if (a.notify) void systemNotify(a.text, a.id)
    // Only a new state makes alerts; a change of switches applies from the next one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, me])

  const dismiss = (id: string) => setShown((old) => old.filter((a) => a.id !== id))

  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-2 z-50 mx-auto flex max-w-md flex-col gap-2 px-4">
      {shown.map((a) => (
        <Banner key={a.id} alert={a} onDismiss={() => dismiss(a.id)} />
      ))}
    </div>
  )
}

export function Banner({ alert, onDismiss }: { alert: Alert; onDismiss: () => void }) {
  // It stays while the pointer is over it or something in it has focus, and tidies itself away after BANNER_MS once they leave.
  const [held, setHeld] = useState(false)
  useEffect(() => {
    if (held) return
    const timer = setTimeout(onDismiss, BANNER_MS)
    return () => clearTimeout(timer)
    // A new onDismiss on re-render doesn't restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held])
  return (
    // No role here: the wrapper's aria-live reads it out, and the dashboards keep their one role="status" message.
    <div
      className="pointer-events-auto flex items-start gap-3 rounded-md bg-asphalt p-3 text-white shadow-lg"
      onMouseEnter={() => setHeld(true)}
      onMouseLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <Bell className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="flex-1 font-semibold">{alert.text}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss alert" className="grid min-h-11 min-w-11 shrink-0 place-items-center">
        <X className="size-5" aria-hidden />
      </button>
    </div>
  )
}

/**
 * The Alerts section of the Profile page. Never asks on page load: a "Turn on alerts" button the person taps (the browser
 * then remembers the answer per device), or on iPhone the tip to add the app to the Home Screen first.
 * With permission, this device also subscribes to Web Push (alerts when the app is closed). That happens quietly
 * whenever permission is already granted (after an update, or someone else signing in on this device), unless
 * someone turned alerts off here.
 */
export function AlertsSetup({ onChange }: { onChange?: (on: boolean) => void } = {}) {
  const { me, store } = useApp()
  const meId = me?.id
  const [permission, setPermission] = useState(() => (canNotify() ? Notification.permission : 'denied'))
  const [wantPush, setWantPush] = useState(() => !remembered(PUSH_OFF_KEY))
  const [pushOn, setPushOn] = useState(false)
  const [pushFailed, setPushFailed] = useState(false)
  const button = 'flex min-h-11 items-center gap-2 rounded-sm border border-line px-3 font-semibold hover:border-ink'
  // Alerts are on for this device: the Settings page's phone switches only work while they are.
  const on = !needsHomeScreen() && permission === 'granted' && wantPush
  useEffect(() => onChange?.(on), [on, onChange])

  useEffect(() => {
    if (!meId || permission !== 'granted' || !wantPush) return
    let live = true
    void tryTurnOnPush(store, meId).then((result) => {
      if (!live) return
      setPushOn(result === 'on')
      setPushFailed(result === 'failed')
    })
    return () => {
      live = false
    }
  }, [meId, permission, wantPush, store])

  if (needsHomeScreen()) {
    return <p className="text-ink-muted">For alerts on iPhone, tap Share, then Add to Home Screen.</p>
  }

  async function turnOn() {
    forget(PUSH_OFF_KEY)
    setWantPush(true)
    setPermission(await Notification.requestPermission())
  }

  async function turnOff() {
    remember(PUSH_OFF_KEY)
    setWantPush(false)
    setPushOn(false)
    setPushFailed(false)
    if (meId) await turnOffPush(store, meId)
  }

  if (permission === 'denied') {
    return <p className="text-ink-muted">Alerts are blocked, or this browser can't show them. Allow notifications for this site in your browser settings.</p>
  }
  // The text is in a live region, so turning alerts on or off is announced.
  return (
    <div className="flex flex-wrap items-center gap-3">
      <p role="status">
        {!on
          ? 'Alerts are off on this device.'
          : pushOn
            ? 'Alerts are on for this device.'
            : pushFailed
              ? "Phone alerts couldn't be turned on here. Alerts still show while the app is open."
              : 'Alerts are on in this browser.'}
      </p>
      <button type="button" onClick={() => void (on ? turnOff() : turnOn())} className={button}>
        <Bell className="size-4" aria-hidden />
        {on ? 'Turn off alerts' : 'Turn on alerts'}
      </button>
    </div>
  )
}
