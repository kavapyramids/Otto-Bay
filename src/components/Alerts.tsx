import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { alertSettings, type AlertSettings } from '../../supabase/functions/_shared/alertRules.ts'
import type { AppState } from '../data/store.ts'
import { alertsFor, MAX_ALERTS, type Alert } from '../domain/alerts.ts'
import { canNotify, chime, forget, needsHomeScreen, remember, remembered, systemNotify, tryTurnOnPush, turnOffPush } from '../lib/notify.ts'
import { useApp } from '../state.tsx'
import { BTN } from './buttons.ts'

/** How long an alert stays before it tidies itself away (the bar's 5s in index.css matches). */
export const BANNER_MS = 5_000
/** Set when someone turned alerts off on this device, so they aren't quietly turned back on. */
const PUSH_OFF_KEY = 'groomers-bay-push-off'

/** Sent by the Settings page after a phone switch is saved, so the open app follows it straight away. */
export const ALERT_SETTINGS_CHANGED = 'ottobay-alert-settings-changed'

/**
 * The signed-in person's phone switches, or null until they have loaded (the app stays quiet till then rather than guess).
 * If they can't be read, the defaults (everything on, as before the switches), the same as send-alerts.
 */
function useAlertSettings(): AlertSettings | null {
  const { me, store } = useApp()
  const meId = me?.id
  const role = me?.role
  // Kept with whose they are, so a different person signing in on this device starts quiet again.
  const [loaded, setLoaded] = useState<{ meId: string; settings: AlertSettings } | null>(null)
  useEffect(() => {
    if (!meId) return
    let live = true
    const load = () =>
      Promise.resolve()
        .then(() => store.myProfile(meId, role ?? ''))
        .then(
          (p) => live && setLoaded({ meId, settings: p.alerts }),
          () => live && setLoaded((old) => (old?.meId === meId ? old : { meId, settings: alertSettings(null, role ?? '') })),
        )
    void load()
    window.addEventListener(ALERT_SETTINGS_CHANGED, load)
    return () => {
      live = false
      window.removeEventListener(ALERT_SETTINGS_CHANGED, load)
    }
  }, [meId, role, store])
  return loaded && loaded.meId === meId ? loaded.settings : null
}

/**
 * Watches every reload (Realtime, another tab, or the person's own write) and turns what changed into banners,
 * a chime for groomers, and a system notification when the app is in the background. The rules are in domain/alerts.ts;
 * the person's phone switches decide the chime and the system notification, never the banner.
 */
export function AlertBanners() {
  const { state, me } = useApp()
  const settings = useAlertSettings()
  const last = useRef<{ meId: string; state: AppState } | null>(null)
  const [shown, setShown] = useState<Alert[]>([])

  useEffect(() => {
    if (!me) return
    // A different person signing in on this device starts fresh: no alerts about what happened before. A run for new
    // switches only (same state) finds nothing new, so switches apply from the next change.
    const before = last.current?.meId === me.id ? last.current.state : null
    last.current = { meId: me.id, state }
    const fresh = alertsFor(me, before, state, new Date(), settings)
    if (!fresh.length) return
    setShown((old) => [...old.filter((a) => !fresh.some((f) => f.id === a.id)), ...fresh].slice(-MAX_ALERTS))
    if (fresh.some((a) => a.sound)) chime()
    for (const a of fresh) if (a.notify) void systemNotify(a.text, a.id)
  }, [state, me, settings])

  const dismiss = (id: string) => setShown((old) => old.filter((a) => a.id !== id))
  return <AlertQueue alerts={shown} onDismiss={dismiss} />
}

/**
 * One alert at a time, in the top left corner over the logo: the newest shows, any others wait behind it (a card edge),
 * and each gets its own 5 seconds when it comes up. Small enough on a phone to stay inside the header.
 * The live region is always there, so each alert is read out when it shows, the ones that waited included.
 */
export function AlertQueue({ alerts, onDismiss }: { alerts: Alert[]; onDismiss: (id: string) => void }) {
  const top = alerts.at(-1)
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 top-[max(0.5rem,env(safe-area-inset-top))] z-50 px-2 sm:px-4 md:px-8">
      <div className="mx-auto max-w-6xl">
        {top && (
          <div className="relative w-fit">
            {/* The edge of the next card shows when others are waiting; they are read out when they show, so it is for the eye only. */}
            {alerts.length > 1 && <div aria-hidden data-waiting={alerts.length - 1} className="absolute inset-x-2 -bottom-1 h-4 rounded-b-md bg-asphalt opacity-60" />}
            <Banner key={top.id} alert={top} onDismiss={() => onDismiss(top.id)} />
          </div>
        )}
      </div>
    </div>
  )
}

export function Banner({ alert, onDismiss }: { alert: Alert; onDismiss: () => void }) {
  // The countdown pauses while the pointer is over it, something in it has focus, or a finger is on it, and carries on
  // from where it was once they leave.
  const [held, setHeld] = useState(false)
  const left = useRef(BANNER_MS)
  useEffect(() => {
    if (held) return
    const start = Date.now()
    const timer = setTimeout(onDismiss, left.current)
    return () => {
      clearTimeout(timer)
      left.current -= Date.now() - start
    }
    // A new onDismiss on re-render doesn't restart the timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held])
  const hold = () => setHeld(true)
  const go = () => setHeld(false)
  return (
    // No role here: the wrapper's aria-live reads it out, and the dashboards keep their one role="status" message.
    <div
      className="pointer-events-auto relative flex w-[12.5rem] items-center gap-2 overflow-hidden rounded-md bg-asphalt py-0.5 pr-0.5 pl-3 text-white shadow-lg sm:w-80"
      title={alert.text}
      onMouseEnter={hold}
      onMouseLeave={go}
      onFocus={hold}
      onBlur={go}
      onTouchStart={hold}
      onTouchEnd={go}
      onTouchCancel={go}
    >
      <Bell className="size-4 shrink-0 max-sm:hidden" aria-hidden />
      <p className="line-clamp-2 min-w-0 flex-1 text-xs leading-tight font-semibold break-words sm:text-sm">{alert.text}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss alert" className="grid min-h-11 min-w-11 shrink-0 place-items-center">
        <X className="size-5" aria-hidden />
      </button>
      <div aria-hidden className="alert-bar absolute inset-x-0 bottom-0 h-[3px] bg-white/70" style={{ animationPlayState: held ? 'paused' : 'running' }} />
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
  const button = `${BTN.replace('px-4', 'px-3')} flex items-center gap-2`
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
