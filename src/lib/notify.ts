/**
 * The browser side of alerts: a short chime, the system notification, and the "Turn on alerts" permission.
 * Browsers only allow sound after the person has tapped something, so the chime unlocks on the first tap.
 * ponytail: alerts only reach an open app or a background tab. When the app is closed it needs Web Push
 * (push subscriptions, VAPID keys and a Supabase Edge Function), a later phase.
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

/** Per-device "don't show this again" for the alerts prompt and the iPhone tip. Private mode just forgets. */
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
