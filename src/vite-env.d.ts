/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** supabase | demo. Unset: Supabase when the two settings below exist, else the offline demo store. */
  readonly VITE_DATA_SOURCE?: string
  readonly VITE_SUPABASE_URL?: string
  /** The publishable (public) key. Safe in the browser: the database's row-level security does the guarding. */
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
}
