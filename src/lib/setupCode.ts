import { SETUP_CODE_LENGTH } from '../../supabase/functions/_shared/guard.ts'

/** A setup code as it shows while it is typed: upper case, letters and numbers only, XXXX-XXXX. The server still checks it. */
export function formatSetupCode(typed: string): string {
  const symbols = typed.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, SETUP_CODE_LENGTH)
  return symbols.length > 4 ? `${symbols.slice(0, 4)}-${symbols.slice(4)}` : symbols
}
