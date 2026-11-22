import type { DataStore, PushDevice } from '../data/store.ts'

/**
 * The browser side of alerts: a short chime, the system notification, the "Turn on alerts" permission, and this
 * device's Web Push subscription (alerts when the app is closed, sent by the send-alerts Edge Function).
 * Browsers only allow sound after the person has tapped something, so the chime unlocks on the first tap.
 */

let audio: AudioContext | null = null

/** Call once: the first tap or key press anywhere creates the audio context the chime needs. */
export function unlockSoundOnFirstTap(): void {
  const unlock = () => {
    try {
      audio ??= new AudioContext()
      void audio.resume()
    } catch {
      // No Web Audio (very old browser): alerts still show, just silently.
    }
  }
  window.addEventListener('pointerdown', unlock, { once: true })
  window.addEventListener('keydown', unlock, { once: true })
}

/** Two short rising notes, made in the browser (no sound file to download). Silent until the first tap. */
export function chime(): void {
  if (!audio || audio.state !== 'running') return
  const start = audio.currentTime
  for (const [i, freq] of [660, 880].entries()) {
    const osc = audio.createOscillator()
    const gain = audio.createGain()
    osc.frequency.value = freq
    const t = start + i * 0.15
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14)
    osc.connect(gain).connect(audio.destination)
    osc.start(t)
    osc.stop(t + 0.15)
  }
}

export const canNotify = (): boolean => typeof Notification !== 'undefined'

/**
 * A system notification, only when the app isn't on screen (the banner covers that case) and the person allowed it.
 * Android Chrome only shows them through a service worker (public/sw.js); desktop browsers also take the plain constructor.
 * `tag` is the alert id, the same tag a push for the same change carries, so the two never show twice.
 */
export async function systemNotify(text: string, tag: string): Promise<void> {
  if (!canNotify() || Notification.permission !== 'granted' || document.visibilityState === 'visible') return
  const options: NotificationOptions = { body: text, tag, icon: '/brand/icon-192.png', badge: '/brand/icon-192.png' }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) return await reg.showNotification('Groomers Bay', options)
    new Notification('Groomers Bay', options)
  } catch {
    // The browser refused (e.g. permission revoked meanwhile): the banner still shows when they come back.
  }
}

/** iPhone and iPad only show web notifications for an app added to the Home Screen (iOS 16.4+). */
export function needsHomeScreen(): boolean {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
  return ios && !standalone
}

/** Per-device flags (the alerts-turned-off-here choice). Private mode just forgets. */
export function remembered(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export function remember(key: string): void {
  try {
    localStorage.setItem(key, '1')
  } catch {
    // Private mode: it shows again next time.
  }
}

export function forget(key: string): void {
  try {
    localStorage.removeItem(key)
  } catch {
    // Private mode: nothing was remembered.
  }
}

/** A base64url key (VITE_VAPID_PUBLIC_KEY) as the bytes PushManager.subscribe takes. */
export function base64UrlToBytes(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(text.length / 4) * 4, '=')
  return Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
}

/** A plain label for this device, shown to the person only ("Android phone"). */
export function deviceLabel(userAgent: string): string {
  if (/iPhone|iPod/.test(userAgent)) return 'iPhone'
  if (/iPad/.test(userAgent)) return 'iPad'
  if (/Android/.test(userAgent)) return /Mobile/.test(userAgent) ? 'Android phone' : 'Android tablet'
  return 'Computer'
}

const VAPID_PUBLIC_KEY: string | undefined = import.meta.env.VITE_VAPID_PUBLIC_KEY

/** This device's PushManager, or null: no VAPID key set, no service worker (dev builds), or no Web Push here. */
async function pushManager(): Promise<PushManager | null> {
  if (!VAPID_PUBLIC_KEY || typeof PushManager === 'undefined') return null
  const reg = await navigator.serviceWorker?.getRegistration()
  return reg?.pushManager ?? null
}

/** This device's push subscription, if it has one. */
export async function currentPush(): Promise<PushSubscription | null> {
  return (await (await pushManager())?.getSubscription()) ?? null
}

export type PushResult = 'on' | 'unavailable' | 'failed'

/**
 * Subscribes this device (or reuses its subscription) and saves it for this person. Needs notification permission
 * first. 'unavailable' when push isn't possible here (nothing for the person to fix), 'failed' when it should have
 * worked and didn't: say so, don't claim alerts are on. The in-app alerts work either way.
 */
export async function tryTurnOnPush(store: Pick<DataStore, 'savePushDevice'>, staffId: string): Promise<PushResult> {
  try {
    const pm = await pushManager()
    if (!pm) return 'unavailable'
    const sub = (await pm.getSubscription()) ?? (await pm.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(VAPID_PUBLIC_KEY!) }))
    const { endpoint, keys } = sub.toJSON()
    if (!endpoint || !keys?.p256dh || !keys.auth) return 'failed'
    const device: PushDevice = { endpoint, p256dh: keys.p256dh, auth: keys.auth, device: deviceLabel(navigator.userAgent) }
    await store.savePushDevice(staffId, device)
    return 'on'
  } catch {
    return 'failed'
  }
}

/** True only when this device is subscribed and saved. For callers that don't tell failures apart. */
export async function turnOnPush(store: Pick<DataStore, 'savePushDevice'>, staffId: string): Promise<boolean> {
  return (await tryTurnOnPush(store, staffId)) === 'on'
}

/**
 * Stops pushes to this device: unsubscribes it here (always, even if the server never answers), and removes it for
 * this person. Best effort.
 */
export async function turnOffPush(store: Pick<DataStore, 'removePushDevice'>, staffId: string): Promise<void> {
  const sub = await currentPush().catch(() => null)
  if (!sub) return
  const local = sub.unsubscribe().catch(() => false)
  await store.removePushDevice(staffId, sub.endpoint).catch(() => undefined)
  await local
}
