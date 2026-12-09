/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** supabase | demo. Unset: Supabase when the two settings below exist, else the offline demo store. */
  readonly VITE_DATA_SOURCE?: string
  /** The project address, or `same-origin` for the address the page was opened on (the live-like test copy). */
  readonly VITE_SUPABASE_URL?: string
  /** The publishable (public) key. Safe in the browser: the database's row-level security does the guarding. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** Cloudflare Turnstile site key (public). Unset: no robot check on sign-in (demo, local dev, e2e). */
  readonly VITE_TURNSTILE_SITE_KEY?: string
  /** Web Push VAPID public key. Unset: "Turn on alerts" only asks for notifications, no push when closed. */
  readonly VITE_VAPID_PUBLIC_KEY?: string
  /** 'yes' lets ?admin add the demo admin in a production build. Test builds only (npm run test:e2e); never set it in Vercel. */
  readonly VITE_DEMO_ADMIN?: string
}

/** "0.2": package.json's version, major.minor only (set in vite.config.ts). */
declare const __APP_VERSION__: string
