import { Bell, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { AppState } from '../data/store.ts'
import { alertsFor, MAX_ALERTS, type Alert } from '../domain/alerts.ts'
import { canNotify, chime, forget, needsHomeScreen, remember, remembered, systemNotify, turnOffPush, turnOnPush } from '../lib/notify.ts'
import { useApp } from '../state.tsx'

/** How long a banner stays before it tidies itself away. */
const BANNER_MS = 10_000
const ASKED_KEY = 'groomers-bay-alerts-asked'
const IOS_TIP_KEY = 'groomers-bay-ios-tip'
/** Set when someone turned alerts off on this device, so they aren't quietly turned back on. */
const PUSH_OFF_KEY = 'groomers-bay-push-off'

/**
 * Watches every reload (Realtime, another tab, or the person's own write) and turns what changed into banners,
 * a chime for groomers, and a system notification when the app is in the background. The rules are in domain/alerts.ts.
 */
export function AlertBanners() {
  const { state, me } = useApp()
  const last = useRef<{ meId: string; state: AppState } | null>(null)
  const [shown, setShown] = useState<Alert[]>([])

  useEffect(() => {
    if (!me) return
    // A different person signing in on this device starts fresh: no alerts about what happened before.
    const before = last.current?.meId === me.id ? last.current.state : null
    last.current = { meId: me.id, state }
    const fresh = alertsFor(me, before, state, new Date())
    if (!fresh.length) return
    setShown((old) => [...old.filter((a) => !fresh.some((f) => f.id === a.id)), ...fresh].slice(-MAX_ALERTS))
    if (fresh.some((a) => a.sound)) chime()
    for (const a of fresh) void systemNotify(a.text, a.id)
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

function Banner({ alert, onDismiss }: { alert: Alert; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, BANNER_MS)
    return () => clearTimeout(timer)
    // The timer starts once per banner; a new onDismiss on re-render doesn't restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return (
    // No role here: the wrapper's aria-live reads it out, and the dashboards keep their one role="status" message.
    <div className="pointer-events-auto flex items-start gap-3 rounded-md bg-asphalt p-3 text-white shadow-lg">
      <Bell className="mt-0.5 size-5 shrink-0" aria-hidden />
      <p className="flex-1 font-semibold">{alert.text}</p>
      <button type="button" onClick={onDismiss} aria-label="Dismiss alert" className="shrink-0">
        <X className="size-5" aria-hidden />
      </button>
    </div>
  )
}

/**
 * The header's alerts setup. Never asks on page load: a "Turn on alerts" button the person taps (the browser then
 * remembers the answer per device), or on iPhone the tip to add the app to the Home Screen first.
 * With permission, this device also subscribes to Web Push (alerts when the app is closed). That happens quietly
 * whenever permission is already granted (after an update, or someone else signing in on this device), unless
 * someone turned alerts off here.
 */
export function AlertsSetup() {
  const { me, store } = useApp()
  const meId = me?.id
  const [permission, setPermission] = useState(() => (canNotify() ? Notification.permission : 'denied'))
  const [hidden, setHidden] = useState(() => remembered(ASKED_KEY))
  const [tipHidden, setTipHidden] = useState(() => remembered(IOS_TIP_KEY))
  const [wantPush, setWantPush] = useState(() => !remembered(PUSH_OFF_KEY))
  const [pushOn, setPushOn] = useState(false)
  const link = 'text-sm underline hover:text-ink'
  const button = 'flex items-center gap-1 rounded-sm border border-line px-2 py-1 font-semibold hover:border-ink'

  useEffect(() => {
    if (!meId || permission !== 'granted' || !wantPush) return
    let live = true
    void turnOnPush(store, meId).then((on) => {
      if (live) setPushOn(on)
    })
    return () => {
      live = false
    }
  }, [meId, permission, wantPush, store])

  if (needsHomeScreen()) {
    if (tipHidden) return null
    return (
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <Bell className="size-4 shrink-0" aria-hidden />
        For alerts on iPhone, tap Share, then Add to Home Screen.
        <button
          type="button"
          className={link}
          onClick={() => {
            remember(IOS_TIP_KEY)
            setTipHidden(true)
          }}
        >
          Got it
        </button>
      </p>
    )
  }

  async function turnOn() {
    remember(ASKED_KEY)
    forget(PUSH_OFF_KEY)
    setWantPush(true)
    setPermission(await Notification.requestPermission())
  }

  async function turnOff() {
    remember(PUSH_OFF_KEY)
    setWantPush(false)
    setPushOn(false)
    if (meId) await turnOffPush(store, meId)
  }

  if (permission === 'granted' && pushOn) {
    return (
      <button type="button" className={`${link} text-ink-muted`} onClick={() => void turnOff()}>
        Turn off alerts on this device
      </button>
    )
  }
  // Turned off here earlier: offer it again (permission is still granted, so no browser prompt).
  const offHere = permission === 'granted' && !wantPush
  if (!offHere && (permission !== 'default' || hidden)) return null

  return (
    <p className="flex items-center gap-3 text-sm">
      <button type="button" onClick={() => void turnOn()} className={button}>
        <Bell className="size-4" aria-hidden />
        Turn on alerts
      </button>
      {!offHere && (
        <button
          type="button"
          className={`${link} text-ink-muted`}
          onClick={() => {
            remember(ASKED_KEY)
            setHidden(true)
          }}
        >
          Not now
        </button>
      )}
    </p>
  )
}
