/** Cloudflare Turnstile site key (public). Unset in the demo, local dev and e2e: no robot check, forms don't wait. */
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY

export const captchaOn = Boolean(TURNSTILE_SITE_KEY)
