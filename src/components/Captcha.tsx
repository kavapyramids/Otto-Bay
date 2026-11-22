import { useEffect, useRef, useState } from 'react'
import { TURNSTILE_SITE_KEY as SITE_KEY } from '../lib/captcha.ts'

/**
 * Cloudflare Turnstile, the robot check on sign-in and Change PIN (Phase 7). The token goes to Supabase Auth,
 * which checks it with the secret set in the Supabase dashboard. Shows nothing without VITE_TURNSTILE_SITE_KEY
 * (the demo, local dev and the e2e tests), and then forms don't wait for a token.
 */

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'

interface Turnstile {
  render(el: HTMLElement, options: Record<string, unknown>): string
  reset(id: string): void
  remove(id: string): void
}

let loading: Promise<Turnstile> | undefined

function loadTurnstile(): Promise<Turnstile> {
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT
    script.async = true
    script.onload = () => {
      const t = (window as { turnstile?: Turnstile }).turnstile
      if (t) resolve(t)
      else {
        loading = undefined
        reject(new Error('The robot check did not load.'))
      }
    }
    script.onerror = () => {
      loading = undefined
      reject(new Error('The robot check did not load. Check the connection and try again.'))
    }
    document.head.append(script)
  })
  return loading
}

/**
 * The check itself. onToken gets a token when it passes and null when it expires or fails.
 * Change `resetKey` after each try: a token works once, so the check runs again.
 */
export function Captcha({ onToken, resetKey }: { onToken: (token: string | null) => void; resetKey: number }) {
  const box = useRef<HTMLDivElement>(null)
  const widget = useRef<{ t: Turnstile; id: string } | null>(null)
  const latest = useRef(onToken)
  // The script or the widget failed: say so, and let the person load it again.
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    latest.current = onToken
  }, [onToken])

  useEffect(() => {
    if (!SITE_KEY) return
    let gone = false
    loadTurnstile().then(
      (t) => {
        if (gone || !box.current) return
        const id = t.render(box.current, {
          sitekey: SITE_KEY,
          size: 'flexible',
          callback: (token: string) => latest.current(token),
          'expired-callback': () => latest.current(null),
          'error-callback': () => {
            latest.current(null)
            setFailed(true)
          },
        })
        widget.current = { t, id }
      },
      () => {
        latest.current(null)
        if (!gone) setFailed(true)
      },
    )
    return () => {
      gone = true
      if (widget.current) widget.current.t.remove(widget.current.id)
      widget.current = null
    }
  }, [attempt])

  useEffect(() => {
    if (resetKey === 0 || !widget.current) return
    latest.current(null)
    widget.current.t.reset(widget.current.id)
  }, [resetKey])

  if (!SITE_KEY) return null
  if (failed) {
    return (
      <div role="alert" className="space-y-2">
        <p className="font-semibold text-red-text">The robot check didn't load. Check your connection, then try again.</p>
        <button
          type="button"
          onClick={() => {
            setFailed(false)
            setAttempt((n) => n + 1)
          }}
          className="min-h-11 rounded-sm border border-line bg-surface px-4 py-2 font-semibold text-ink hover:border-ink"
        >
          Try again
        </button>
      </div>
    )
  }
  return <div ref={box} className="min-h-[65px]" />
}
