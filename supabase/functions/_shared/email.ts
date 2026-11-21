/**
 * Sends one email through the Resend REST API, with fetch and no SDK. Used by send-alerts (car-ready emails) and
 * forgot-pin (reset links).
 * Secrets (names only): RESEND_API_KEY, EMAIL_FROM (for example "Groomers Bay <alerts@groomersbay.com>"). Until both
 * are set it sends nothing, so the live site keeps working. Never logs the key, the address or the email.
 */

// Only the part of Deno this reads; declared here because the app's typecheck (tsc) also reads _shared.
declare const Deno: { env: { get(name: string): string | undefined } }

/** Both email secrets are set. Until then Forgot PIN says it isn't set up, and no email is sent. */
export const emailSetUp = (): boolean => Boolean(Deno.env.get('RESEND_API_KEY') && Deno.env.get('EMAIL_FROM'))

/** True when Resend took the email. Never throws. */
export async function sendEmail(to: string, email: { subject: string; text: string; html: string }): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('EMAIL_FROM')
  if (!key || !from) {
    console.warn('email: RESEND_API_KEY or EMAIL_FROM is not set, so nothing was sent.')
    return false
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], ...email }),
    })
    await res.body?.cancel()
    if (!res.ok) console.error(`email: Resend said ${res.status}.`)
    return res.ok
  } catch (e) {
    console.error(`email: could not reach Resend (${e instanceof Error ? e.name : 'error'}).`)
    return false
  }
}
