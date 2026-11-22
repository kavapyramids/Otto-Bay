/** What people see for any error that isn't one of the deliberate ones. The detail stays out of the screen. */
export const SOMETHING_WENT_WRONG = 'Something went wrong. Try again.'

/**
 * The words to show for a database error. Our functions raise deliberate refusals with a written message under
 * SQLSTATE P0001 (plain `raise exception`), 22023 or 42501 ("You are not allowed to do that."). Anything else (a
 * constraint, a missing table, "permission denied for function x", a storage or network error) is not shown.
 */
export function dbErrorWords(error: { code?: string; message: string }): string {
  const { code, message } = error
  if (code === 'P0001' || code === '22023') return message
  if (code === '42501' && !message.startsWith('permission denied')) return message
  return SOMETHING_WENT_WRONG
}

/** The words of whatever was thrown, for showing to people. Errors we make ourselves carry their own words. */
export const words = (e: unknown): string => (e instanceof Error && !(e instanceof TypeError) ? e.message : SOMETHING_WENT_WRONG)
